import { R2 } from "@convex-dev/r2"
import { components } from "./_generated/api"
import type { DataModel } from "./_generated/dataModel"
import type { ActionCtx } from "./_generated/server"

export const r2 = new R2(components.r2)

// @convex-dev/r2 0.10.1 types lag Convex 1.41's runQuery/runMutation options.
type R2StoreCtx = Parameters<(typeof r2)["store"]>[0]
type R2DeleteCtx = Parameters<(typeof r2)["deleteObject"]>[0]

export async function storeInR2(
  ctx: ActionCtx,
  data: Uint8Array | Buffer | Blob,
  opts?: Parameters<(typeof r2)["store"]>[2],
) {
  return r2.store(ctx as unknown as R2StoreCtx, data, opts)
}

export async function deleteR2Object(ctx: ActionCtx, key: string) {
  return r2.deleteObject(ctx as unknown as R2DeleteCtx, key)
}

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
