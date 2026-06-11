"use client"

import { useAuthActions } from "@convex-dev/auth/react"
import { useQuery } from "convex/react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { Suspense, useState } from "react"
import { api } from "@/convex/_generated/api"

const OWNER_EMAIL = process.env.NEXT_PUBLIC_OWNER_EMAIL ?? "owner@site.local"

function LoginForm() {
  const { signIn } = useAuthActions()
  const ownerExists = useQuery(api.auth.ownerExists)
  const router = useRouter()
  const searchParams = useSearchParams()
  const [password, setPassword] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const firstRun = ownerExists === false

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      await signIn("password", {
        email: OWNER_EMAIL,
        password,
        flow: firstRun ? "signUp" : "signIn",
      })
      const next = searchParams.get("next")
      router.push(next && next.startsWith("/") ? next : "/dashboard")
    } catch {
      setError(
        firstRun
          ? "Could not create the account. Use at least 8 characters."
          : "Wrong password."
      )
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto flex min-h-svh max-w-[640px] flex-col justify-center px-6">
      <div className="mx-auto w-full max-w-[320px]">
        <h1 className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
          {firstRun ? "Create owner account" : "Log in"}
        </h1>
        <p className="mt-0.5 text-sm text-neutral-500">
          {firstRun
            ? "First run — choose the owner password."
            : "Owner access only."}
        </p>
        <form onSubmit={handleSubmit} className="mt-6">
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            autoFocus
            autoComplete={firstRun ? "new-password" : "current-password"}
            className="w-full rounded-md border border-neutral-200 bg-transparent px-3 py-2 text-sm text-neutral-900 outline-none transition-colors duration-100 placeholder:text-neutral-500 focus-visible:border-neutral-400 dark:border-neutral-800 dark:text-neutral-100 dark:focus-visible:border-neutral-600"
          />
          <button
            type="submit"
            disabled={busy || password.length === 0 || ownerExists === undefined}
            className="mt-2 w-full rounded-md bg-neutral-900 px-3 py-2 text-sm font-medium text-neutral-50 transition-opacity duration-100 hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-900"
          >
            {busy ? "…" : firstRun ? "Create account" : "Log in"}
          </button>
          {error && (
            <p className="mt-2 text-sm text-red-600 dark:text-red-500">{error}</p>
          )}
        </form>
        <Link
          href="/"
          className="mt-6 inline-block text-sm text-neutral-500 transition-colors duration-100 hover:text-neutral-900 dark:hover:text-neutral-100"
        >
          ← Back
        </Link>
      </div>
    </div>
  )
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  )
}
