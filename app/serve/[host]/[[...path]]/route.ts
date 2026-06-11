import { fetchAction, fetchQuery } from "convex/nextjs"
import { NextResponse, type NextRequest } from "next/server"
import { api } from "@/convex/_generated/api"
import { appUrl } from "@/lib/hosts"
import {
  createSiteToken,
  OWNER_COOKIE_TTL_MS,
  PASSWORD_COOKIE_TTL_MS,
  SITE_COOKIE_NAME,
  verifySiteToken,
} from "@/lib/site-auth"

export const runtime = "nodejs"

type Params = { params: Promise<{ host: string; path?: string[] }> }

function serveKey(): string {
  const key = process.env.SERVE_SECRET
  if (!key) throw new Error("SERVE_SECRET is not set")
  return key
}

function isSecure(request: NextRequest): boolean {
  const proto =
    request.headers.get("x-forwarded-proto") ?? request.nextUrl.protocol
  return proto.replace(":", "") === "https"
}

function cookieOptions(request: NextRequest, maxAgeMs: number) {
  return {
    httpOnly: true,
    secure: isSecure(request),
    sameSite: "lax" as const,
    path: "/",
    // No Domain attribute: host-only, so the cookie stays on this
    // sub-subdomain and can't leak to the app or to other sites.
    maxAge: Math.floor(maxAgeMs / 1000),
  }
}

function page(title: string, body: string, status: number, extraHead = "") {
  return new NextResponse(
    `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${title}</title>
${extraHead}
<style>
  :root { color-scheme: light dark; }
  body {
    font-family: ui-sans-serif, system-ui, -apple-system, sans-serif;
    font-size: 14px;
    margin: 0;
    min-height: 100vh;
    display: grid;
    place-items: center;
    background: #fff;
    color: #171717;
  }
  main { max-width: 320px; width: 100%; padding: 0 16px; }
  h1 { font-size: 14px; font-weight: 500; margin: 0 0 4px; }
  p { color: #737373; margin: 0 0 16px; }
  input {
    width: 100%; box-sizing: border-box; font: inherit;
    padding: 8px 10px; border: 1px solid #e5e5e5; border-radius: 6px;
    background: transparent; color: inherit; outline: none;
  }
  input:focus-visible { border-color: #a3a3a3; }
  button {
    width: 100%; font: inherit; font-weight: 500; margin-top: 8px;
    padding: 8px 10px; border: 0; border-radius: 6px;
    background: #171717; color: #fafafa; cursor: pointer;
  }
  .error { color: #dc2626; margin: 8px 0 0; }
  @media (prefers-color-scheme: dark) {
    body { background: #0a0a0a; color: #fafafa; }
    input { border-color: #262626; }
    input:focus-visible { border-color: #525252; }
    button { background: #fafafa; color: #171717; }
  }
</style>
</head>
<body><main>${body}</main></body>
</html>`,
    {
      status,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    }
  )
}

function notFoundPage() {
  return page(
    "Not found",
    `<h1>404</h1><p>This page could not be found.</p>`,
    404
  )
}

function errorPage() {
  return page(
    "Error",
    `<h1>502</h1><p>The site could not be reached. Try again shortly.</p>`,
    502
  )
}

function passwordPrompt(siteName: string, error?: string) {
  return page(
    siteName,
    `<h1>${escapeHtml(siteName)}</h1>
<p>This site is password protected.</p>
<form method="post">
  <input type="password" name="_site_password" placeholder="Password"
         autofocus autocomplete="current-password" />
  <button type="submit">Continue</button>
  ${error ? `<p class="error">${escapeHtml(error)}</p>` : ""}
</form>`,
    401,
    `<meta name="robots" content="noindex" />`
  )
}

function escapeHtml(s: string) {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
}

function hasValidCookie(
  request: NextRequest,
  host: string,
  modes: ("password" | "owner")[]
) {
  const cookie = request.cookies.get(SITE_COOKIE_NAME)?.value
  return cookie !== undefined && verifySiteToken(cookie, host, modes)
}

export async function GET(request: NextRequest, { params }: Params) {
  try {
    return await handleGet(request, params)
  } catch (err) {
    console.error("serve GET failed", err)
    return errorPage()
  }
}

async function handleGet(request: NextRequest, params: Params["params"]) {
  const { host: rawHost, path: rawPath } = await params
  const host = decodeURIComponent(rawHost).toLowerCase()
  const segments = (rawPath ?? []).map(decodeURIComponent)

  // Owner grant exchange: the app origin minted a short-lived token proving
  // an owner session; trade it for a host-only cookie on this site origin.
  if (segments[0] === "_grant") {
    const token = request.nextUrl.searchParams.get("token") ?? ""
    const to = request.nextUrl.searchParams.get("to") ?? "/"
    if (!verifySiteToken(token, host, ["grant"])) {
      return notFoundPage()
    }
    const dest = to.startsWith("/") && !to.startsWith("//") ? to : "/"
    const response = NextResponse.redirect(new URL(dest, request.url), 303)
    response.cookies.set(
      SITE_COOKIE_NAME,
      createSiteToken({ host, mode: "owner", exp: Date.now() + OWNER_COOKIE_TTL_MS }),
      cookieOptions(request, OWNER_COOKIE_TTL_MS)
    )
    return response
  }

  const meta = await fetchQuery(api.serve.siteMeta, {
    host,
    serveKey: serveKey(),
  })
  if (!meta) {
    return notFoundPage()
  }

  if (meta.visibility === "password") {
    if (!hasValidCookie(request, host, ["password", "owner"])) {
      return passwordPrompt(meta.name)
    }
  } else if (meta.visibility === "private") {
    if (!hasValidCookie(request, host, ["owner"])) {
      // Bounce through the app origin, where the owner session cookie
      // lives. Non-owners come back without a grant and see a 404 there.
      const pathname = "/" + segments.join("/")
      return NextResponse.redirect(
        appUrl(
          `/grant?host=${encodeURIComponent(host)}&to=${encodeURIComponent(pathname)}`
        ),
        307
      )
    }
  }

  const path = segments.join("/")
  const file = await fetchQuery(api.serve.fileForPath, {
    host,
    path,
    serveKey: serveKey(),
  })
  if (!file) return notFoundPage()
  if (file.notFound && !file.url && file.inlineContent === undefined) {
    return notFoundPage()
  }

  const headers = new Headers({
    "Content-Type": file.contentType ?? "application/octet-stream",
    "X-Content-Type-Options": "nosniff",
    // Different origin from the app, and CSP keeps the blast radius of
    // hosted user content small.
    "Content-Security-Policy":
      "default-src 'self' https: data: blob: 'unsafe-inline' 'unsafe-eval'",
    "Cache-Control":
      meta.visibility === "public"
        ? "public, max-age=0, s-maxage=60, stale-while-revalidate=300"
        : "private, no-store",
  })

  if (file.url) {
    const upstream = await fetch(file.url)
    if (upstream.ok) {
      const length = upstream.headers.get("content-length")
      if (length) headers.set("Content-Length", length)
      return new NextResponse(upstream.body, {
        status: file.notFound ? 404 : 200,
        headers,
      })
    }
  }

  // Text files keep a Convex copy for editing; fall back when R2 is stale.
  if (file.inlineContent !== undefined) {
    return new NextResponse(file.inlineContent, {
      status: file.notFound ? 404 : 200,
      headers,
    })
  }

  return notFoundPage()
}

// Site password submission.
export async function POST(request: NextRequest, { params }: Params) {
  try {
    return await handlePost(request, params)
  } catch (err) {
    console.error("serve POST failed", err)
    return errorPage()
  }
}

async function handlePost(request: NextRequest, params: Params["params"]) {
  const { host: rawHost, path: rawPath } = await params
  const host = decodeURIComponent(rawHost).toLowerCase()
  const segments = (rawPath ?? []).map(decodeURIComponent)

  const meta = await fetchQuery(api.serve.siteMeta, {
    host,
    serveKey: serveKey(),
  })
  if (!meta || meta.visibility !== "password") {
    return notFoundPage()
  }

  let password = ""
  try {
    const form = await request.formData()
    password = String(form.get("_site_password") ?? "")
  } catch {
    return passwordPrompt(meta.name, "Something went wrong. Try again.")
  }

  const result = await fetchAction(api.serve.verifyPassword, {
    host,
    password,
    serveKey: serveKey(),
  })

  if (!result.ok) {
    return passwordPrompt(
      meta.name,
      result.reason === "rate_limited"
        ? "Too many attempts. Try again in a few minutes."
        : "Wrong password."
    )
  }

  const pathname = "/" + segments.join("/")
  const response = NextResponse.redirect(new URL(pathname, request.url), 303)
  response.cookies.set(
    SITE_COOKIE_NAME,
    createSiteToken({
      host,
      mode: "password",
      exp: Date.now() + PASSWORD_COOKIE_TTL_MS,
    }),
    cookieOptions(request, PASSWORD_COOKIE_TTL_MS)
  )
  return response
}
