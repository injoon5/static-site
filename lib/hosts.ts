// Host resolution for the two surfaces:
//  - the bare app host (sites.yourdomain.com) serves the app
//  - <slug>.<app host> (or a mapped custom domain) serves a site
//
// NEXT_PUBLIC_APP_HOST examples: "sites.example.com" (prod),
// "sites.localhost:3000" (dev — *.localhost resolves to 127.0.0.1).

export function getAppHost(): string {
  return process.env.NEXT_PUBLIC_APP_HOST ?? "sites.localhost:3000"
}

export type ResolvedHost =
  | { kind: "app" }
  | { kind: "site"; host: string } // slug label or full custom domain

export function resolveHost(rawHost: string): ResolvedHost {
  const host = rawHost.toLowerCase()
  const appHost = getAppHost().toLowerCase()

  if (host === appHost) return { kind: "app" }

  // Convenience hosts that should reach the app: plain localhost in dev,
  // and Vercel preview/production deployment URLs.
  const bare = host.split(":")[0]
  if (bare === "localhost" || bare === "127.0.0.1") return { kind: "app" }
  if (bare.endsWith(".vercel.app")) return { kind: "app" }

  if (host.endsWith(`.${appHost}`)) {
    const label = host.slice(0, -(appHost.length + 1))
    // Only single labels are sites; deeper nesting is invalid.
    if (label.length > 0 && !label.includes(".")) {
      return { kind: "site", host: label }
    }
    return { kind: "app" }
  }

  // Unknown host: treat as a potential custom domain.
  return { kind: "site", host }
}

// Public URL for a site, usable on client and server.
export function siteUrl(slug: string, customDomain?: string): string {
  const appHost = getAppHost()
  const insecure = appHost.includes("localhost") || appHost.startsWith("127.")
  const proto = insecure ? "http" : "https"
  if (customDomain) return `${proto}://${customDomain}`
  return `${proto}://${slug}.${appHost}`
}

export function appUrl(path = ""): string {
  const appHost = getAppHost()
  const insecure = appHost.includes("localhost") || appHost.startsWith("127.")
  const proto = insecure ? "http" : "https"
  return `${proto}://${appHost}${path}`
}
