import { R2 } from "@convex-dev/r2"
import { components } from "./_generated/api"
import type { DataModel } from "./_generated/dataModel"

export const r2 = new R2(components.r2)

// Client API for direct browser uploads (binary assets) via `useUploadFile`.
// Only the owner may upload.
export const { generateUploadUrl, syncMetadata } = r2.clientApi<DataModel>({
  checkUpload: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity()
    if (identity === null) {
      throw new Error("Unauthorized")
    }
  },
})
