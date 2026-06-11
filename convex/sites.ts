import { ConvexError, v } from "convex/values"
import { getAuthUserId } from "@convex-dev/auth/server"
import {
  action,
  internalAction,
  internalMutation,
  internalQuery,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server"
import { internal } from "./_generated/api"
import type { Doc } from "./_generated/dataModel"
import { contentTypeFor, validateSlug } from "../lib/site-shared"
import { deleteR2Object } from "./r2"

export async function requireOwner(ctx: QueryCtx | MutationCtx) {
  const userId = await getAuthUserId(ctx)
  if (userId === null) {
    throw new ConvexError("Not authenticated")
  }
  return userId
}

const visibilityValidator = v.union(
  v.literal("public"),
  v.literal("password"),
  v.literal("private")
)

function publicShape(site: Doc<"sites">) {
  return {
    _id: site._id,
    slug: site.slug,
    name: site.name,
    visibility: site.visibility,
    customDomain: site.customDomain,
    hasPassword: site.passwordHash !== undefined,
    createdAt: site.createdAt,
    updatedAt: site.updatedAt,
  }
}

// Index directory: anonymous visitors see public sites only,
// the owner sees everything.
export const list = query({
  args: {},
  handler: async (ctx) => {
    const isOwner = (await getAuthUserId(ctx)) !== null
    const sites = await ctx.db.query("sites").collect()
    return sites
      .filter((site) => isOwner || site.visibility === "public")
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map(publicShape)
  },
})

export const get = query({
  args: { siteId: v.id("sites") },
  handler: async (ctx, { siteId }) => {
    await requireOwner(ctx)
    const site = await ctx.db.get(siteId)
    return site === null ? null : publicShape(site)
  },
})

const STARTER_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>__NAME__</title>
    <link rel="stylesheet" href="style.css" />
  </head>
  <body>
    <main>
      <h1>__NAME__</h1>
      <p>This site is live. Edit <code>index.html</code> to get started.</p>
    </main>
  </body>
</html>
`

const STARTER_CSS = `body {
  font-family: system-ui, sans-serif;
  margin: 0;
  display: grid;
  min-height: 100vh;
  place-items: center;
}

main {
  text-align: center;
}
`

export const create = mutation({
  args: { name: v.string(), slug: v.string() },
  handler: async (ctx, { name, slug }) => {
    await requireOwner(ctx)
    const slugError = validateSlug(slug)
    if (slugError) {
      throw new ConvexError(slugError)
    }
    if (name.trim().length === 0) {
      throw new ConvexError("Name is required")
    }
    const existing = await ctx.db
      .query("sites")
      .withIndex("by_slug", (q) => q.eq("slug", slug))
      .unique()
    if (existing) {
      throw new ConvexError("That slug is already taken")
    }
    const now = Date.now()
    const siteId = await ctx.db.insert("sites", {
      slug,
      name: name.trim(),
      visibility: "private",
      createdAt: now,
      updatedAt: now,
    })
    const starters: Array<[string, string]> = [
      ["index.html", STARTER_HTML.replaceAll("__NAME__", name.trim())],
      ["style.css", STARTER_CSS],
    ]
    for (const [path, content] of starters) {
      const fileId = await ctx.db.insert("files", {
        siteId,
        path,
        contentType: contentTypeFor(path),
        content,
        r2Key: `${siteId}/${path}`,
        size: content.length,
        updatedAt: now,
      })
      await ctx.scheduler.runAfter(0, internal.files.publishToR2, { fileId })
    }
    return siteId
  },
})

export const update = mutation({
  args: {
    siteId: v.id("sites"),
    name: v.optional(v.string()),
    slug: v.optional(v.string()),
    visibility: v.optional(visibilityValidator),
    customDomain: v.optional(v.string()),
  },
  handler: async (ctx, { siteId, name, slug, visibility, customDomain }) => {
    await requireOwner(ctx)
    const site = await ctx.db.get(siteId)
    if (!site) {
      throw new ConvexError("Site not found")
    }
    const patch: Partial<Doc<"sites">> = { updatedAt: Date.now() }
    if (name !== undefined) {
      if (name.trim().length === 0) {
        throw new ConvexError("Name is required")
      }
      patch.name = name.trim()
    }
    if (slug !== undefined && slug !== site.slug) {
      const slugError = validateSlug(slug)
      if (slugError) {
        throw new ConvexError(slugError)
      }
      const existing = await ctx.db
        .query("sites")
        .withIndex("by_slug", (q) => q.eq("slug", slug))
        .unique()
      if (existing) {
        throw new ConvexError("That slug is already taken")
      }
      patch.slug = slug
    }
    if (visibility !== undefined) {
      if (visibility === "password" && site.passwordHash === undefined) {
        throw new ConvexError("Set a site password first")
      }
      patch.visibility = visibility
    }
    if (customDomain !== undefined) {
      patch.customDomain = customDomain.trim() === "" ? undefined : customDomain.trim().toLowerCase()
    }
    await ctx.db.patch(siteId, patch)
  },
})

export const remove = mutation({
  args: { siteId: v.id("sites") },
  handler: async (ctx, { siteId }) => {
    await requireOwner(ctx)
    const files = await ctx.db
      .query("files")
      .withIndex("by_site_path", (q) => q.eq("siteId", siteId))
      .collect()
    for (const file of files) {
      await ctx.db.delete(file._id)
    }
    const attempts = await ctx.db
      .query("loginAttempts")
      .withIndex("by_site", (q) => q.eq("siteId", siteId))
      .collect()
    for (const attempt of attempts) {
      await ctx.db.delete(attempt._id)
    }
    await ctx.db.delete(siteId)
    await ctx.scheduler.runAfter(0, internal.sites.deleteR2Objects, {
      keys: files.map((f) => f.r2Key),
    })
  },
})

export const deleteR2Objects = internalAction({
  args: { keys: v.array(v.string()) },
  handler: async (ctx, { keys }) => {
    for (const key of keys) {
      await deleteR2Object(ctx, key)
    }
  },
})

// --- Site password management (hashing needs crypto.subtle => action) ---

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")
}

function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2)
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  }
  return bytes
}

const PBKDF2_ITERATIONS = 120000

export async function derivePasswordHash(
  password: string,
  salt: Uint8Array
): Promise<string> {
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  )
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations: PBKDF2_ITERATIONS },
    keyMaterial,
    256
  )
  return `${bytesToHex(salt)}:${bytesToHex(new Uint8Array(bits))}`
}

export async function verifyPasswordHash(
  password: string,
  stored: string
): Promise<boolean> {
  const [saltHex, hashHex] = stored.split(":")
  if (!saltHex || !hashHex) return false
  const recomputed = await derivePasswordHash(password, hexToBytes(saltHex))
  const a = new TextEncoder().encode(recomputed)
  const b = new TextEncoder().encode(`${saltHex}:${hashHex}`)
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i]
  return diff === 0
}

export const setSitePassword = action({
  args: { siteId: v.id("sites"), password: v.string() },
  handler: async (ctx, { siteId, password }) => {
    const userId = await getAuthUserId(ctx)
    if (userId === null) {
      throw new ConvexError("Not authenticated")
    }
    if (password.length < 4) {
      throw new ConvexError("Password must be at least 4 characters")
    }
    const salt = crypto.getRandomValues(new Uint8Array(16))
    const passwordHash = await derivePasswordHash(password, salt)
    await ctx.runMutation(internal.sites.setPassword, { siteId, passwordHash })
  },
})

export const setPassword = internalMutation({
  args: { siteId: v.id("sites"), passwordHash: v.string() },
  handler: async (ctx, { siteId, passwordHash }) => {
    await ctx.db.patch(siteId, { passwordHash, updatedAt: Date.now() })
  },
})

export const getForAuthCheck = internalQuery({
  args: { siteId: v.id("sites") },
  handler: async (ctx, { siteId }) => {
    return await ctx.db.get(siteId)
  },
})
