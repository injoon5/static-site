import { Password } from "@convex-dev/auth/providers/Password"
import { convexAuth } from "@convex-dev/auth/server"
import { ConvexError } from "convex/values"
import { query } from "./_generated/server"

export const { auth, signIn, signOut, store, isAuthenticated } = convexAuth({
  providers: [Password],
  callbacks: {
    // Single-user app: the first sign-up creates the owner account and
    // every subsequent sign-up attempt is rejected.
    async createOrUpdateUser(ctx, args) {
      if (args.existingUserId) {
        return args.existingUserId
      }
      const existing = await ctx.db.query("users").first()
      if (existing) {
        throw new ConvexError("Sign-up is disabled")
      }
      return await ctx.db.insert("users", {
        email: args.profile.email,
      })
    },
  },
})

// Lets the login page decide between "create owner account" (first run)
// and "log in". Reveals nothing beyond whether setup has happened.
export const ownerExists = query({
  args: {},
  handler: async (ctx) => {
    return (await ctx.db.query("users").first()) !== null
  },
})
