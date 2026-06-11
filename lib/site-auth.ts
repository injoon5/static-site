import { createHmac, timingSafeEqual } from "node:crypto"

// HMAC-signed tokens for visitor access to protected sites. Used for:
//  - "site_access" cookies (host-only, set on the site's own subdomain)
//  - short-lived grant tokens minted on the app origin for the owner
//    (the owner's __Host- session cookie never reaches site subdomains).

export type SiteTokenPayload = {
  // Slug or custom domain the token is valid for.
  host: string
  mode: "password" | "owner" | "grant"
  exp: number // unix ms
}

export const SITE_COOKIE_NAME = "site_access"
export const PASSWORD_COOKIE_TTL_MS = 7 * 24 * 60 * 60 * 1000
export const OWNER_COOKIE_TTL_MS = 12 * 60 * 60 * 1000
export const GRANT_TOKEN_TTL_MS = 60 * 1000

function getSecret(): string {
  const secret = process.env.SITE_COOKIE_SECRET
  if (!secret) {
    throw new Error("SITE_COOKIE_SECRET is not set")
  }
  return secret
}

function b64url(data: string | Buffer): string {
  return Buffer.from(data).toString("base64url")
}

function sign(payload: string): string {
  return createHmac("sha256", getSecret()).update(payload).digest("base64url")
}

export function createSiteToken(payload: SiteTokenPayload): string {
  const body = b64url(JSON.stringify(payload))
  return `${body}.${sign(body)}`
}

export function verifySiteToken(
  token: string,
  expectedHost: string,
  modes: SiteTokenPayload["mode"][]
): boolean {
  const dot = token.lastIndexOf(".")
  if (dot === -1) return false
  const body = token.slice(0, dot)
  const mac = token.slice(dot + 1)
  const expectedMac = sign(body)
  const a = Buffer.from(mac)
  const b = Buffer.from(expectedMac)
  if (a.length !== b.length || !timingSafeEqual(a, b)) return false
  try {
    const payload = JSON.parse(
      Buffer.from(body, "base64url").toString()
    ) as SiteTokenPayload
    return (
      payload.host === expectedHost &&
      modes.includes(payload.mode) &&
      payload.exp > Date.now()
    )
  } catch {
    return false
  }
}
