"use client"

import { useAction, useMutation, useQuery } from "convex/react"
import { ConvexError } from "convex/values"
import { ArrowLeft } from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { use, useEffect, useState } from "react"
import { api } from "@/convex/_generated/api"
import type { Id } from "@/convex/_generated/dataModel"
import { Button } from "@/components/ui/button"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { siteUrl } from "@/lib/hosts"

function errMessage(err: unknown): string {
  return err instanceof ConvexError ? (err.data as string) : "Something went wrong"
}

export default function SettingsPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = use(params)
  const siteId = id as Id<"sites">
  const router = useRouter()

  const site = useQuery(api.sites.get, { siteId })
  const updateSite = useMutation(api.sites.update)
  const removeSite = useMutation(api.sites.remove)
  const setSitePassword = useAction(api.sites.setSitePassword)

  const [name, setName] = useState("")
  const [slug, setSlug] = useState("")
  const [customDomain, setCustomDomain] = useState("")
  const [password, setPassword] = useState("")
  const [status, setStatus] = useState<Record<string, string>>({})
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    if (site && !loaded) {
      setName(site.name)
      setSlug(site.slug)
      setCustomDomain(site.customDomain ?? "")
      setLoaded(true)
    }
  }, [site, loaded])

  if (site === null) {
    return (
      <div className="text-muted-foreground flex min-h-svh items-center justify-center text-sm">
        Site not found.
      </div>
    )
  }

  async function run(key: string, fn: () => Promise<unknown>, okMessage: string) {
    setStatus((s) => ({ ...s, [key]: "" }))
    try {
      await fn()
      setStatus((s) => ({ ...s, [key]: okMessage }))
    } catch (err) {
      setStatus((s) => ({ ...s, [key]: errMessage(err) }))
    }
  }

  return (
    <div className="mx-auto max-w-2xl px-6 py-10">
      <header className="flex items-center gap-2">
        <Button
          variant="ghost"
          size="icon-sm"
          render={<Link href={`/dashboard/sites/${siteId}`} />}
        >
          <ArrowLeft data-slot="icon" />
        </Button>
        <div>
          <h1 className="text-lg font-semibold">Settings</h1>
          <p className="text-muted-foreground text-sm">{site?.name}</p>
        </div>
      </header>

      <main className="mt-8 flex flex-col gap-6">
        <Card>
          <CardHeader>
            <CardTitle>General</CardTitle>
            <CardDescription>
              The slug is the subdomain the site is served from — changing it
              moves the site.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            <div className="grid gap-2">
              <Label htmlFor="name">Name</Label>
              <Input
                id="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="slug">Slug</Label>
              <Input
                id="slug"
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
              />
              <p className="text-muted-foreground text-xs">
                {slug ? siteUrl(slug).replace(/^https?:\/\//, "") : " "}
              </p>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="domain">Custom domain (optional)</Label>
              <Input
                id="domain"
                value={customDomain}
                onChange={(e) => setCustomDomain(e.target.value)}
                placeholder="example.com"
              />
              <p className="text-muted-foreground text-xs">
                Also add the domain to the Vercel project for SSL and routing.
              </p>
            </div>
          </CardContent>
          <CardFooter className="flex items-center gap-3">
            <Button
              size="sm"
              onClick={() =>
                run(
                  "general",
                  () => updateSite({ siteId, name, slug, customDomain }),
                  "Saved."
                )
              }
            >
              Save
            </Button>
            {status.general && (
              <p className="text-muted-foreground text-sm">{status.general}</p>
            )}
          </CardFooter>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Visibility</CardTitle>
            <CardDescription>
              Public sites are listed on the index and served to anyone.
              Password sites ask visitors for the site password. Private sites
              are only visible to you and return 404 for everyone else.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            {site && (
              <Select
                value={site.visibility}
                onValueChange={(value) =>
                  run(
                    "visibility",
                    () =>
                      updateSite({
                        siteId,
                        visibility: value as "public" | "password" | "private",
                      }),
                    "Saved."
                  )
                }
              >
                <SelectTrigger className="w-40">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="public">Public</SelectItem>
                  <SelectItem value="password">Password</SelectItem>
                  <SelectItem value="private">Private</SelectItem>
                </SelectContent>
              </Select>
            )}
            {status.visibility && (
              <p className="text-muted-foreground text-sm">{status.visibility}</p>
            )}
            <div className="grid gap-2">
              <Label htmlFor="site-password">
                Site password {site?.hasPassword ? "(set)" : "(not set)"}
              </Label>
              <div className="flex gap-2">
                <Input
                  id="site-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={
                    site?.hasPassword ? "New password" : "Choose a password"
                  }
                />
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8"
                  disabled={!password}
                  onClick={() =>
                    run(
                      "password",
                      async () => {
                        await setSitePassword({ siteId, password })
                        setPassword("")
                      },
                      "Password updated."
                    )
                  }
                >
                  Set
                </Button>
              </div>
              {status.password && (
                <p className="text-muted-foreground text-sm">{status.password}</p>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Danger zone</CardTitle>
            <CardDescription>
              Deleting a site removes all of its files permanently.
            </CardDescription>
          </CardHeader>
          <CardFooter>
            <AlertDialog>
              <AlertDialogTrigger
                render={<Button variant="destructive" size="sm" />}
              >
                Delete site
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete {site?.name}?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This cannot be undone. All files are deleted from storage.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    onClick={async () => {
                      await removeSite({ siteId })
                      router.push("/dashboard")
                    }}
                  >
                    Delete
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </CardFooter>
        </Card>
      </main>
    </div>
  )
}
