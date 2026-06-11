import { defineSchema, defineTable } from "convex/server"
import { v } from "convex/values"
import { authTables } from "@convex-dev/auth/server"

export default defineSchema({
  ...authTables,

  sites: defineTable({
    slug: v.string(),
    name: v.string(),
    visibility: v.union(
      v.literal("public"),
      v.literal("password"),
      v.literal("private")
    ),
    passwordHash: v.optional(v.string()),
    customDomain: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_slug", ["slug"])
    .index("by_customDomain", ["customDomain"]),

  files: defineTable({
    siteId: v.id("sites"),
    path: v.string(),
    contentType: v.string(),
    // Text source for code files; binary assets live only in R2.
    content: v.optional(v.string()),
    r2Key: v.string(),
    size: v.number(),
    updatedAt: v.number(),
  }).index("by_site_path", ["siteId", "path"]),

  // Sliding-window counters for site password attempts.
  loginAttempts: defineTable({
    siteId: v.id("sites"),
    windowStart: v.number(),
    count: v.number(),
  }).index("by_site", ["siteId"]),
})
