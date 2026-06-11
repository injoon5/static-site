"use client"

import { useAuthActions } from "@convex-dev/auth/react"
import { useMutation, useQuery } from "convex/react"
import { ConvexError } from "convex/values"
import { ExternalLink, MoreHorizontal, Plus } from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useState } from "react"
import { api } from "@/convex/_generated/api"
import type { Id } from "@/convex/_generated/dataModel"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { siteUrl } from "@/lib/hosts"

function slugify(name: string) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 63)
}

function NewSiteDialog() {
  const create = useMutation(api.sites.create)
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState("")
  const [slug, setSlug] = useState("")
  const [slugTouched, setSlugTouched] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      const siteId = await create({ name, slug })
      setOpen(false)
      router.push(`/dashboard/sites/${siteId}`)
    } catch (err) {
      setError(
        err instanceof ConvexError ? (err.data as string) : "Something went wrong"
      )
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm" />}>
        <Plus data-slot="icon" />
        New site
      </DialogTrigger>
      <DialogContent>
        <form onSubmit={handleCreate}>
          <DialogHeader>
            <DialogTitle>New site</DialogTitle>
            <DialogDescription>
              The slug becomes the subdomain the site is served from.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid gap-2">
              <Label htmlFor="site-name">Name</Label>
              <Input
                id="site-name"
                value={name}
                onChange={(e) => {
                  setName(e.target.value)
                  if (!slugTouched) setSlug(slugify(e.target.value))
                }}
                placeholder="My Site"
                autoFocus
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="site-slug">Slug</Label>
              <Input
                id="site-slug"
                value={slug}
                onChange={(e) => {
                  setSlugTouched(true)
                  setSlug(e.target.value)
                }}
                placeholder="my-site"
              />
              <p className="text-muted-foreground text-xs">
                {slug ? siteUrl(slug).replace(/^https?:\/\//, "") : " "}
              </p>
            </div>
            {error && <p className="text-destructive text-sm">{error}</p>}
          </div>
          <DialogFooter>
            <Button type="submit" disabled={busy || !name || !slug}>
              Create site
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export default function DashboardPage() {
  const sites = useQuery(api.sites.list)
  const removeSite = useMutation(api.sites.remove)
  const { signOut } = useAuthActions()
  const router = useRouter()
  const [deleteTarget, setDeleteTarget] = useState<{
    id: Id<"sites">
    name: string
  } | null>(null)

  return (
    <div className="mx-auto max-w-4xl px-6 py-10">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold">Dashboard</h1>
          <p className="text-muted-foreground text-sm">
            Manage your sites and their files.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" render={<Link href="/" />}>
            Index
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={async () => {
              await signOut()
              router.push("/")
            }}
          >
            Log out
          </Button>
          <NewSiteDialog />
        </div>
      </header>

      <main className="mt-8">
        {sites === undefined ? (
          <p className="text-muted-foreground text-sm">Loading…</p>
        ) : sites.length === 0 ? (
          <div className="rounded-lg border border-dashed p-10 text-center">
            <p className="text-muted-foreground text-sm">
              No sites yet. Create your first one.
            </p>
          </div>
        ) : (
          <div className="divide-y rounded-lg border">
            {sites.map((site) => (
              <div
                key={site._id}
                className="flex items-center justify-between gap-4 px-4 py-3"
              >
                <div className="min-w-0">
                  <Link
                    href={`/dashboard/sites/${site._id}`}
                    className="text-sm font-medium hover:underline"
                  >
                    {site.name}
                  </Link>
                  <p className="text-muted-foreground truncate text-xs">
                    {siteUrl(site.slug, site.customDomain).replace(
                      /^https?:\/\//,
                      ""
                    )}{" "}
                    · updated {new Date(site.updatedAt).toLocaleDateString()}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Badge
                    variant={
                      site.visibility === "public" ? "default" : "secondary"
                    }
                  >
                    {site.visibility}
                  </Badge>
                  <Button
                    variant="ghost"
                    size="sm"
                    render={<Link href={`/dashboard/sites/${site._id}`} />}
                  >
                    Edit
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={<Button variant="ghost" size="icon-sm" />}
                    >
                      <MoreHorizontal data-slot="icon" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem
                        render={
                          <a
                            href={siteUrl(site.slug, site.customDomain)}
                            target="_blank"
                            rel="noreferrer"
                          />
                        }
                      >
                        <ExternalLink data-slot="icon" />
                        Visit
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        render={
                          <Link href={`/dashboard/sites/${site._id}/settings`} />
                        }
                      >
                        Settings
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        variant="destructive"
                        onClick={() =>
                          setDeleteTarget({ id: site._id, name: site.name })
                        }
                      >
                        Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleteTarget?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently deletes the site and all of its files.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                if (deleteTarget) {
                  await removeSite({ siteId: deleteTarget.id })
                  setDeleteTarget(null)
                }
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
