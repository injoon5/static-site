"use client"

import { useConvexAuth, useQuery } from "convex/react"
import Link from "next/link"
import { api } from "@/convex/_generated/api"
import { siteUrl } from "@/lib/hosts"

function formatDate(ms: number) {
  const d = new Date(ms)
  return `${d.getDate()}/${d.getMonth() + 1}`
}

export default function IndexPage() {
  const { isAuthenticated } = useConvexAuth()
  const sites = useQuery(api.sites.list)

  return (
    <div className="mx-auto max-w-[640px] px-6 py-16 sm:py-24">
      <header className="flex items-baseline justify-between">
        <div>
          <h1 className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
            {process.env.NEXT_PUBLIC_SITE_TITLE ?? "Sites"}
          </h1>
          <p className="mt-0.5 text-sm text-neutral-500">
            A small, handcrafted home for static sites.
          </p>
        </div>
        <Link
          href={isAuthenticated ? "/dashboard" : "/login"}
          className="text-sm text-neutral-500 transition-colors duration-100 hover:text-neutral-900 focus-visible:outline-2 focus-visible:outline-offset-2 dark:hover:text-neutral-100"
        >
          {isAuthenticated ? "Dashboard" : "Log in"}
        </Link>
      </header>

      <main className="mt-10">
        {sites === undefined ? (
          <p className="text-sm text-neutral-500">Loading…</p>
        ) : sites.length === 0 ? (
          <p className="text-sm text-neutral-500">Nothing here yet.</p>
        ) : (
          <div>
            {sites.map((site) => (
              <a
                key={site._id}
                href={siteUrl(site.slug, site.customDomain)}
                className="-mx-2 mt-1 flex cursor-pointer flex-col gap-0.5 rounded-md px-2 py-1.5 transition-colors duration-100 hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-offset-2 sm:flex-row sm:items-baseline sm:justify-between sm:gap-0 dark:hover:bg-neutral-900"
              >
                <span className="text-sm text-neutral-900 dark:text-neutral-100">
                  {site.name}
                </span>
                <span className="text-sm text-neutral-500 sm:ml-4 sm:shrink-0">
                  {isAuthenticated ? `${site.visibility} · ` : ""}
                  {formatDate(site.updatedAt)}
                </span>
              </a>
            ))}
          </div>
        )}
      </main>
    </div>
  )
}
