import { ConvexError, v } from "convex/values"
import {
  internalAction,
  internalQuery,
  mutation,
  query,
} from "./_generated/server"
import { internal } from "./_generated/api"
import { contentTypeFor, isTextPath, validateFilePath } from "../lib/site-shared"
import { storeInR2 } from "./r2"
import { requireOwner } from "./sites"

export const list = query({
  args: { siteId: v.id("sites") },
  handler: async (ctx, { siteId }) => {
    await requireOwner(ctx)
    const files = await ctx.db
      .query("files")
      .withIndex("by_site_path", (q) => q.eq("siteId", siteId))
      .collect()
    return files
      .sort((a, b) => a.path.localeCompare(b.path))
      .map((f) => ({
        _id: f._id,
        path: f.path,
        contentType: f.contentType,
        isText: f.content !== undefined,
        content: f.content,
        size: f.size,
        updatedAt: f.updatedAt,
      }))
  },
})

export const get = query({
  args: { fileId: v.id("files") },
  handler: async (ctx, { fileId }) => {
    await requireOwner(ctx)
    return await ctx.db.get(fileId)
  },
})

export const create = mutation({
  args: { siteId: v.id("sites"), path: v.string() },
  handler: async (ctx, { siteId, path }) => {
    await requireOwner(ctx)
    const site = await ctx.db.get(siteId)
    if (!site) {
      throw new ConvexError("Site not found")
    }
    const pathError = validateFilePath(path)
    if (pathError) {
      throw new ConvexError(pathError)
    }
    if (!isTextPath(path)) {
      throw new ConvexError(
        "Only text files can be created in the editor. Upload binary assets instead."
      )
    }
    const existing = await ctx.db
      .query("files")
      .withIndex("by_site_path", (q) => q.eq("siteId", siteId).eq("path", path))
      .unique()
    if (existing) {
      throw new ConvexError("A file with that path already exists")
    }
    const now = Date.now()
    const fileId = await ctx.db.insert("files", {
      siteId,
      path,
      contentType: contentTypeFor(path),
      content: "",
      r2Key: `${siteId}/${path}`,
      size: 0,
      updatedAt: now,
    })
    await ctx.db.patch(siteId, { updatedAt: now })
    await ctx.scheduler.runAfter(0, internal.files.publishToR2, { fileId })
    return fileId
  },
})

// Monaco autosave target. Persists the text source instantly (reactive),
// then schedules the R2 publish slightly behind the text save.
export const updateContent = mutation({
  args: { fileId: v.id("files"), content: v.string() },
  handler: async (ctx, { fileId, content }) => {
    await requireOwner(ctx)
    const file = await ctx.db.get(fileId)
    if (!file) {
      throw new ConvexError("File not found")
    }
    if (file.content === undefined) {
      throw new ConvexError("Binary files cannot be edited as text")
    }
    const now = Date.now()
    await ctx.db.patch(fileId, {
      content,
      size: new TextEncoder().encode(content).length,
      updatedAt: now,
    })
    await ctx.db.patch(file.siteId, { updatedAt: now })
    await ctx.scheduler.runAfter(1500, internal.files.publishToR2, { fileId })
  },
})

// Registers a browser-uploaded binary asset (R2 key from `useUploadFile`).
export const registerUpload = mutation({
  args: {
    siteId: v.id("sites"),
    path: v.string(),
    key: v.string(),
    size: v.number(),
  },
  handler: async (ctx, { siteId, path, key, size }) => {
    await requireOwner(ctx)
    const site = await ctx.db.get(siteId)
    if (!site) {
      throw new ConvexError("Site not found")
    }
    const pathError = validateFilePath(path)
    if (pathError) {
      throw new ConvexError(pathError)
    }
    const now = Date.now()
    const existing = await ctx.db
      .query("files")
      .withIndex("by_site_path", (q) => q.eq("siteId", siteId).eq("path", path))
      .unique()
    if (existing) {
      const oldKey = existing.r2Key
      await ctx.db.patch(existing._id, {
        contentType: contentTypeFor(path),
        content: undefined,
        r2Key: key,
        size,
        updatedAt: now,
      })
      if (oldKey !== key) {
        await ctx.scheduler.runAfter(0, internal.sites.deleteR2Objects, {
          keys: [oldKey],
        })
      }
    } else {
      await ctx.db.insert("files", {
        siteId,
        path,
        contentType: contentTypeFor(path),
        r2Key: key,
        size,
        updatedAt: now,
      })
    }
    await ctx.db.patch(siteId, { updatedAt: now })
  },
})

export const rename = mutation({
  args: { fileId: v.id("files"), path: v.string() },
  handler: async (ctx, { fileId, path }) => {
    await requireOwner(ctx)
    const file = await ctx.db.get(fileId)
    if (!file) {
      throw new ConvexError("File not found")
    }
    const pathError = validateFilePath(path)
    if (pathError) {
      throw new ConvexError(pathError)
    }
    if (file.content !== undefined && !isTextPath(path)) {
      throw new ConvexError("Text files must keep a text extension")
    }
    const existing = await ctx.db
      .query("files")
      .withIndex("by_site_path", (q) =>
        q.eq("siteId", file.siteId).eq("path", path)
      )
      .unique()
    if (existing && existing._id !== fileId) {
      throw new ConvexError("A file with that path already exists")
    }
    const now = Date.now()
    if (file.content !== undefined) {
      // Text file: key follows the path; republish at the new key.
      const oldKey = file.r2Key
      await ctx.db.patch(fileId, {
        path,
        contentType: contentTypeFor(path),
        r2Key: `${file.siteId}/${path}`,
        updatedAt: now,
      })
      await ctx.scheduler.runAfter(0, internal.sites.deleteR2Objects, {
        keys: [oldKey],
      })
      await ctx.scheduler.runAfter(0, internal.files.publishToR2, { fileId })
    } else {
      // Binary asset: bytes stay at the same uploaded key.
      await ctx.db.patch(fileId, {
        path,
        contentType: contentTypeFor(path),
        updatedAt: now,
      })
    }
    await ctx.db.patch(file.siteId, { updatedAt: now })
  },
})

export const remove = mutation({
  args: { fileId: v.id("files") },
  handler: async (ctx, { fileId }) => {
    await requireOwner(ctx)
    const file = await ctx.db.get(fileId)
    if (!file) {
      return
    }
    await ctx.db.delete(fileId)
    await ctx.db.patch(file.siteId, { updatedAt: Date.now() })
    await ctx.scheduler.runAfter(0, internal.sites.deleteR2Objects, {
      keys: [file.r2Key],
    })
  },
})

export const getInternal = internalQuery({
  args: { fileId: v.id("files") },
  handler: async (ctx, { fileId }) => {
    return await ctx.db.get(fileId)
  },
})

// Pushes the current text source to R2 so the served site reflects the edit.
export const publishToR2 = internalAction({
  args: { fileId: v.id("files") },
  handler: async (ctx, { fileId }) => {
    const file = await ctx.runQuery(internal.files.getInternal, { fileId })
    if (!file || file.content === undefined) {
      return
    }
    await storeInR2(ctx, new TextEncoder().encode(file.content), {
      key: file.r2Key,
      type: file.contentType,
    })
  },
})

export const listTextFileIds = internalQuery({
  args: { siteId: v.id("sites") },
  handler: async (ctx, { siteId }) => {
    const files = await ctx.db
      .query("files")
      .withIndex("by_site_path", (q) => q.eq("siteId", siteId))
      .collect()
    return files
      .filter((file) => file.content !== undefined)
      .map((file) => file._id)
  },
})

export const republishSite = internalAction({
  args: { siteId: v.id("sites") },
  handler: async (ctx, { siteId }) => {
    const fileIds = await ctx.runQuery(internal.files.listTextFileIds, { siteId })
    for (const fileId of fileIds) {
      await ctx.runAction(internal.files.publishToR2, { fileId })
    }
  },
})
