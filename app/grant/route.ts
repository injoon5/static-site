import { convexAuthNextjsToken } from "@convex-dev/auth/nextjs/server"
import { NextResponse, type NextRequest } from "next/server"
import { getAppHost } from "@/lib/hosts"
import { createSiteToken, GRANT_TOKEN_TTL_MS } from "@/lib/site-auth"

export const runtime = "nodejs"

// Runs on the app origin, where the owner's __Host- session cookie lives.
// Mints a short-lived grant token and bounces back to the site origin,
// which exchanges it for a host-only site cookie. Private sites stay a 404
// for everyone else.
export async function GET(request: NextRequest) {
  const host = (request.nextUrl.searchParams.get("host") ?? "").toLowerCase()
  const to = request.nextUrl.searchParams.get("to") ?? "/"

  if (!host || /[/\\@:]/.test(host)) {
    return new NextResponse(null, { status: 400 })
  }

  const token = await convexAuthNextjsToken()
  if (!token) {
    // Not the owner (or not logged in): send through login and back.
    const next = `/grant?host=${encodeURIComponent(host)}&to=${encodeURIComponent(to)}`
    return NextResponse.redirect(
      new URL(`/login?next=${encodeURIComponent(next)}`, request.url),
      307
    )
  }

  const appHost = getAppHost()
  const insecure = appHost.includes("localhost") || appHost.startsWith("127.")
  const proto = insecure ? "http" : "https"
  // `host` is a slug label or a full custom domain.
  const siteOrigin = host.includes(".")
    ? `${proto}://${host}`
    : `${proto}://${host}.${appHost}`

  const grant = createSiteToken({
    host,
    mode: "grant",
    exp: Date.now() + GRANT_TOKEN_TTL_MS,
  })
  const dest = to.startsWith("/") && !to.startsWith("//") ? to : "/"
  return NextResponse.redirect(
    `${siteOrigin}/_grant?token=${encodeURIComponent(grant)}&to=${encodeURIComponent(dest)}`,
    307
  )
}
