import { ConvexError, v } from "convex/values"
import {
  action,
  internalMutation,
  internalQuery,
  query,
} from "./_generated/server"
import { internal } from "./_generated/api"
import type { QueryCtx } from "./_generated/server"
import type { Doc } from "./_generated/dataModel"
import { r2 } from "./r2"
import { verifyPasswordHash } from "./sites"

// The serving layer (Next.js route handler) authenticates itself with a
// shared secret so signed R2 URLs for protected sites can never be fetched
// by calling the public Convex API directly.
function checkServeKey(serveKey: string) {
  const expected = process.env.SERVE_SECRET
  if (!expected || serveKey !== expected) {
    throw new ConvexError("Invalid serve key")
  }
}

async function findSite(ctx: QueryCtx, host: string) {
  if (host.includes(".")) {
    return await ctx.db
      .query("sites")
      .withIndex("by_customDomain", (q) => q.eq("customDomain", host))
      .unique()
  }
  return await ctx.db
    .query("sites")
    .withIndex("by_slug", (q) => q.eq("slug", host))
    .unique()
}

// Site metadata for the serving gate. `host` is either a slug (subdomain
// label) or a full custom domain.
export const siteMeta = query({
  args: { host: v.string(), serveKey: v.string() },
  handler: async (ctx, { host, serveKey }) => {
    checkServeKey(serveKey)
    const site = await findSite(ctx, host)
    if (!site) return null
    return {
      slug: site.slug,
      name: site.name,
      visibility: site.visibility,
    }
  },
})

// Resolves a request path to a signed R2 URL. The route handler has already
// enforced visibility; the serve key keeps this internal to the server.
export const fileForPath = query({
  args: { host: v.string(), path: v.string(), serveKey: v.string() },
  handler: async (ctx, { host, path, serveKey }) => {
    checkServeKey(serveKey)
    const site = await findSite(ctx, host)
    if (!site) return null

    const candidates =
      path === "" ? ["index.html"] : [path, `${path}/index.html`]
    let file = null
    for (const candidate of candidates) {
      file = await ctx.db
        .query("files")
        .withIndex("by_site_path", (q) =>
          q.eq("siteId", site._id).eq("path", candidate)
        )
        .unique()
      if (file) break
    }
    if (!file) {
      // Custom 404 page if the site ships one.
      file = await ctx.db
        .query("files")
        .withIndex("by_site_path", (q) =>
          q.eq("siteId", site._id).eq("path", "404.html")
        )
        .unique()
      if (!file) return { notFound: true as const }
      return {
        notFound: true as const,
        url: await r2.getUrl(file.r2Key, { expiresIn: 300 }),
        contentType: file.contentType,
        inlineContent: file.content,
      }
    }
    return {
      notFound: false as const,
      url: await r2.getUrl(file.r2Key, { expiresIn: 300 }),
      contentType: file.contentType,
      inlineContent: file.content,
    }
  },
})

// --- Visitor password verification, rate limited per site ---

const WINDOW_MS = 10 * 60 * 1000
const MAX_ATTEMPTS_PER_WINDOW = 10

export const checkAndRecordAttempt = internalMutation({
  args: { siteId: v.id("sites") },
  handler: async (ctx, { siteId }) => {
    const now = Date.now()
    const row = await ctx.db
      .query("loginAttempts")
      .withIndex("by_site", (q) => q.eq("siteId", siteId))
      .unique()
    if (!row || now - row.windowStart > WINDOW_MS) {
      if (row) {
        await ctx.db.patch(row._id, { windowStart: now, count: 1 })
      } else {
        await ctx.db.insert("loginAttempts", { siteId, windowStart: now, count: 1 })
      }
      return { allowed: true }
    }
    if (row.count >= MAX_ATTEMPTS_PER_WINDOW) {
      return { allowed: false }
    }
    await ctx.db.patch(row._id, { count: row.count + 1 })
    return { allowed: true }
  },
})

export const siteForPasswordCheck = internalQuery({
  args: { host: v.string() },
  handler: async (ctx, { host }) => {
    return await findSite(ctx, host)
  },
})

export const verifyPassword = action({
  args: { host: v.string(), password: v.string(), serveKey: v.string() },
  handler: async (
    ctx,
    { host, password, serveKey }
  ): Promise<{ ok: boolean; reason?: "rate_limited" | "wrong_password" }> => {
    checkServeKey(serveKey)
    const site: Doc<"sites"> | null = await ctx.runQuery(
      internal.serve.siteForPasswordCheck,
      { host }
    )
    if (!site || site.visibility !== "password" || !site.passwordHash) {
      return { ok: false, reason: "wrong_password" }
    }
    const { allowed } = await ctx.runMutation(
      internal.serve.checkAndRecordAttempt,
      { siteId: site._id }
    )
    if (!allowed) {
      return { ok: false, reason: "rate_limited" }
    }
    const ok = await verifyPasswordHash(password, site.passwordHash)
    return ok ? { ok: true } : { ok: false, reason: "wrong_password" }
  },
})
