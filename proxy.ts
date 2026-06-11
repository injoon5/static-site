import {
  convexAuthNextjsMiddleware,
  nextjsMiddlewareRedirect,
} from "@convex-dev/auth/nextjs/server"
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server"
import { resolveHost } from "./lib/hosts"

// App-host requests go through Convex Auth middleware, which also protects
// the dashboard.
const appMiddleware = convexAuthNextjsMiddleware(
  async (request, { convexAuth }) => {
    const { pathname } = request.nextUrl
    if (
      pathname.startsWith("/dashboard") &&
      !(await convexAuth.isAuthenticated())
    ) {
      return nextjsMiddlewareRedirect(request, "/login")
    }
  }
)

export default async function proxy(
  request: NextRequest,
  event: NextFetchEvent
) {
  const host = request.headers.get("host") ?? ""
  const resolved = resolveHost(host)

  if (resolved.kind === "app") {
    // The serving route must never be reachable on the app origin —
    // user content on the app origin would defeat the cookie isolation.
    if (request.nextUrl.pathname.startsWith("/serve")) {
      return new NextResponse(null, { status: 404 })
    }
    return appMiddleware(request, event)
  }

  // Site host: rewrite every path to the catch-all serving route.
  const url = request.nextUrl.clone()
  url.pathname = `/serve/${encodeURIComponent(resolved.host)}${url.pathname}`
  return NextResponse.rewrite(url)
}

export const config = {
  matcher: [
    // Run on everything except Next.js internals and static assets.
    "/((?!_next/static|_next/image|favicon.ico).*)",
  ],
}
