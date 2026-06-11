"use client"

import { useUploadFile } from "@convex-dev/r2/react"
import { useMutation, useQuery } from "convex/react"
import { ConvexError } from "convex/values"
import {
  ArrowLeft,
  Eye,
  EyeOff,
  FileCode,
  FileIcon,
  FolderOpen,
  MoreHorizontal,
  Plus,
  Upload,
} from "lucide-react"
import dynamic from "next/dynamic"
import Link from "next/link"
import { use, useMemo, useRef, useState } from "react"
import { api } from "@/convex/_generated/api"
import type { Id } from "@/convex/_generated/dataModel"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { siteUrl } from "@/lib/hosts"
import { isTextPath, monacoLanguageFor } from "@/lib/site-shared"
import { cn } from "@/lib/utils"

const MonacoEditor = dynamic(() => import("@monaco-editor/react"), {
  ssr: false,
  loading: () => (
    <div className="text-muted-foreground flex h-full items-center justify-center text-sm">
      Loading editor…
    </div>
  ),
})

type FileEntry = {
  _id: Id<"files">
  path: string
  contentType: string
  isText: boolean
  content?: string
  size: number
  updatedAt: number
}

type SaveState = "saved" | "saving" | "error"

function FileList({
  files,
  selectedId,
  onSelect,
  onRename,
  onDelete,
}: {
  files: FileEntry[]
  selectedId: Id<"files"> | null
  onSelect: (id: Id<"files">) => void
  onRename: (file: FileEntry) => void
  onDelete: (file: FileEntry) => void
}) {
  return (
    <div className="flex flex-col gap-0.5 p-2">
      {files.map((file) => (
        <div
          key={file._id}
          className={cn(
            "group flex items-center gap-1 rounded-md",
            selectedId === file._id ? "bg-muted" : "hover:bg-muted/50"
          )}
        >
          <button
            type="button"
            onClick={() => onSelect(file._id)}
            className="flex min-w-0 flex-1 items-center gap-1.5 px-2 py-1 text-left text-sm"
          >
            {file.isText ? (
              <FileCode className="text-muted-foreground size-3.5 shrink-0" />
            ) : (
              <FileIcon className="text-muted-foreground size-3.5 shrink-0" />
            )}
            <span className="truncate">{file.path}</span>
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-xs"
                  className="opacity-0 group-hover:opacity-100 data-popup-open:opacity-100"
                />
              }
            >
              <MoreHorizontal data-slot="icon" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuItem onClick={() => onRename(file)}>
                Rename
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                onClick={() => onDelete(file)}
              >
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ))}
      {files.length === 0 && (
        <p className="text-muted-foreground px-2 py-1 text-sm">No files.</p>
      )}
    </div>
  )
}

// Naive local-reference inlining so the sandboxed preview can render
// css/js without a server round-trip.
function buildPreviewDoc(
  html: string,
  textFiles: Map<string, string>
): string {
  let doc = html
  doc = doc.replace(
    /<link\b[^>]*href=["']([^"']+)["'][^>]*>/gi,
    (tag, href: string) => {
      const path = href.replace(/^\.\//, "")
      if (/\brel=["']stylesheet["']/i.test(tag) && textFiles.has(path)) {
        return `<style>${textFiles.get(path)}</style>`
      }
      return tag
    }
  )
  doc = doc.replace(
    /<script\b[^>]*src=["']([^"']+)["'][^>]*>\s*<\/script>/gi,
    (tag, src: string) => {
      const path = src.replace(/^\.\//, "")
      if (textFiles.has(path)) {
        return `<script>${textFiles.get(path)}</script>`
      }
      return tag
    }
  )
  return doc
}

export default function EditorPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = use(params)
  const siteId = id as Id<"sites">

  const site = useQuery(api.sites.get, { siteId })
  const files = useQuery(api.files.list, { siteId })
  const updateSite = useMutation(api.sites.update)
  const updateContent = useMutation(api.files.updateContent)
  const createFile = useMutation(api.files.create)
  const renameFile = useMutation(api.files.rename)
  const removeFile = useMutation(api.files.remove)
  const registerUpload = useMutation(api.files.registerUpload)
  const uploadFile = useUploadFile(api.r2)

  const [selectedId, setSelectedId] = useState<Id<"files"> | null>(null)
  const [saveState, setSaveState] = useState<SaveState>("saved")
  const [showPreview, setShowPreview] = useState(false)
  const [filesOpen, setFilesOpen] = useState(false)
  const [dialog, setDialog] = useState<
    | { kind: "new" }
    | { kind: "rename"; file: FileEntry }
    | { kind: "delete"; file: FileEntry }
    | null
  >(null)
  const [dialogPath, setDialogPath] = useState("")
  const [dialogError, setDialogError] = useState<string | null>(null)
  const [visibilityError, setVisibilityError] = useState<string | null>(null)

  // Local edits not yet confirmed by the server; overlaid on the server
  // copy for the preview.
  const [drafts, setDrafts] = useState<Map<string, string>>(new Map())
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Default selection: index.html, else the first file.
  const effectiveSelectedId =
    selectedId !== null && files?.some((f) => f._id === selectedId)
      ? selectedId
      : (files?.find((f) => f.path === "index.html") ?? files?.[0])?._id ?? null
  const selectedFile =
    files?.find((f) => f._id === effectiveSelectedId) ?? null

  function handleChange(value: string | undefined) {
    if (value === undefined || !selectedFile) return
    const fileId = selectedFile._id
    setDrafts((prev) => {
      const next = new Map(prev)
      next.set(selectedFile.path, value)
      return next
    })
    setSaveState("saving")
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(async () => {
      try {
        await updateContent({ fileId, content: value })
        setSaveState("saved")
      } catch {
        setSaveState("error")
      }
    }, 500)
  }

  async function handleDialogSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!dialog) return
    setDialogError(null)
    try {
      if (dialog.kind === "new") {
        const fileId = await createFile({ siteId, path: dialogPath })
        setSelectedId(fileId)
      } else if (dialog.kind === "rename") {
        await renameFile({ fileId: dialog.file._id, path: dialogPath })
        setDrafts((prev) => {
          const next = new Map(prev)
          const content = next.get(dialog.file.path)
          next.delete(dialog.file.path)
          if (content !== undefined) next.set(dialogPath, content)
          return next
        })
      }
      setDialog(null)
      setDialogPath("")
    } catch (err) {
      setDialogError(
        err instanceof ConvexError ? (err.data as string) : "Something went wrong"
      )
    }
  }

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files
    if (!picked) return
    for (const file of Array.from(picked)) {
      const key = await uploadFile(file)
      await registerUpload({
        siteId,
        path: file.name,
        key,
        size: file.size,
      })
    }
    e.target.value = ""
  }

  const previewDoc = useMemo(() => {
    if (!files) return ""
    const textFiles = new Map<string, string>()
    for (const f of files) {
      if (f.content !== undefined) {
        textFiles.set(f.path, drafts.get(f.path) ?? f.content)
      }
    }
    const htmlPath =
      selectedFile && selectedFile.path.endsWith(".html")
        ? selectedFile.path
        : "index.html"
    const html = textFiles.get(htmlPath)
    if (html === undefined) return ""
    return buildPreviewDoc(html, textFiles)
  }, [drafts, files, selectedFile])

  if (site === null) {
    return (
      <div className="text-muted-foreground flex min-h-svh items-center justify-center text-sm">
        Site not found.
      </div>
    )
  }

  const filePanel = files ? (
    <FileList
      files={files}
      selectedId={effectiveSelectedId}
      onSelect={(fid) => {
        setSelectedId(fid)
        setFilesOpen(false)
      }}
      onRename={(file) => {
        setDialog({ kind: "rename", file })
        setDialogPath(file.path)
        setDialogError(null)
      }}
      onDelete={(file) => {
        setDialog({ kind: "delete", file })
        setDialogError(null)
      }}
    />
  ) : (
    <p className="text-muted-foreground p-4 text-sm">Loading…</p>
  )

  const fileActions = (
    <div className="flex items-center gap-1 border-t p-2">
      <Button
        variant="ghost"
        size="sm"
        className="flex-1"
        onClick={() => {
          setDialog({ kind: "new" })
          setDialogPath("")
          setDialogError(null)
        }}
      >
        <Plus data-slot="icon" />
        New
      </Button>
      <Button
        variant="ghost"
        size="sm"
        className="flex-1"
        onClick={() => fileInputRef.current?.click()}
      >
        <Upload data-slot="icon" />
        Upload
      </Button>
    </div>
  )

  return (
    <div className="flex h-svh flex-col">
      <header className="flex h-12 shrink-0 items-center gap-2 border-b px-3">
        <Button variant="ghost" size="icon-sm" render={<Link href="/dashboard" />}>
          <ArrowLeft data-slot="icon" />
        </Button>
        <div className="min-w-0 flex-1">
          <span className="truncate text-sm font-medium">
            {site?.name ?? "…"}
          </span>
          <span
            className={cn(
              "text-muted-foreground ml-2 text-xs",
              saveState === "error" && "text-destructive"
            )}
          >
            {saveState === "saving"
              ? "Saving…"
              : saveState === "error"
                ? "Save failed"
                : "Saved"}
          </span>
        </div>

        {site && (
          <Select
            value={site.visibility}
            onValueChange={async (value) => {
              setVisibilityError(null)
              try {
                await updateSite({
                  siteId,
                  visibility: value as "public" | "password" | "private",
                })
              } catch (err) {
                setVisibilityError(
                  err instanceof ConvexError
                    ? (err.data as string)
                    : "Could not update visibility"
                )
              }
            }}
          >
            <SelectTrigger size="sm" className="w-28">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="public">Public</SelectItem>
              <SelectItem value="password">Password</SelectItem>
              <SelectItem value="private">Private</SelectItem>
            </SelectContent>
          </Select>
        )}

        <Button
          variant="ghost"
          size="sm"
          className="hidden sm:flex"
          onClick={() => setShowPreview((v) => !v)}
        >
          {showPreview ? <EyeOff data-slot="icon" /> : <Eye data-slot="icon" />}
          Preview
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          className="sm:hidden"
          onClick={() => setShowPreview((v) => !v)}
        >
          {showPreview ? <EyeOff data-slot="icon" /> : <Eye data-slot="icon" />}
        </Button>

        {site && (
          <Button
            variant="outline"
            size="sm"
            render={
              <a
                href={siteUrl(site.slug, site.customDomain)}
                target="_blank"
                rel="noreferrer"
              />
            }
          >
            Visit
          </Button>
        )}
        {site && (
          <Button
            variant="ghost"
            size="sm"
            render={<Link href={`/dashboard/sites/${siteId}/settings`} />}
          >
            Settings
          </Button>
        )}
      </header>

      {visibilityError && (
        <p className="text-destructive border-b px-4 py-1.5 text-xs">
          {visibilityError}
        </p>
      )}

      <div className="flex min-h-0 flex-1">
        {/* Desktop file tree */}
        <aside className="hidden w-56 shrink-0 flex-col overflow-y-auto border-r sm:flex">
          <div className="flex-1 overflow-y-auto">{filePanel}</div>
          {fileActions}
        </aside>

        {/* Mobile file drawer */}
        <Sheet open={filesOpen} onOpenChange={setFilesOpen}>
          <SheetTrigger
            render={
              <Button
                variant="secondary"
                size="icon-lg"
                className="fixed bottom-4 left-4 z-20 shadow-lg sm:hidden"
              />
            }
          >
            <FolderOpen data-slot="icon" />
          </SheetTrigger>
          <SheetContent side="left" className="w-72 p-0">
            <SheetTitle className="px-4 pt-4 text-sm">Files</SheetTitle>
            <div className="flex h-full flex-col">
              <div className="flex-1 overflow-y-auto">{filePanel}</div>
              {fileActions}
            </div>
          </SheetContent>
        </Sheet>

        {/* Editor pane */}
        <main
          className={cn(
            "min-w-0 flex-1",
            showPreview && "hidden sm:block"
          )}
        >
          {selectedFile && selectedFile.isText ? (
            <MonacoEditor
              key={selectedFile._id}
              height="100%"
              language={monacoLanguageFor(selectedFile.path)}
              defaultValue={
                drafts.get(selectedFile.path) ?? selectedFile.content ?? ""
              }
              onChange={handleChange}
              theme="vs-dark"
              options={{
                minimap: { enabled: false },
                fontSize: 13,
                automaticLayout: true,
                scrollBeyondLastLine: false,
                padding: { top: 12 },
              }}
            />
          ) : selectedFile && !selectedFile.isText ? (
            <div className="text-muted-foreground flex h-full flex-col items-center justify-center gap-1 text-sm">
              <p>{selectedFile.path}</p>
              <p className="text-xs">
                Binary asset · {(selectedFile.size / 1024).toFixed(1)} KB
              </p>
            </div>
          ) : (
            <div className="text-muted-foreground flex h-full items-center justify-center text-sm">
              Select a file.
            </div>
          )}
        </main>

        {/* Preview pane: side panel on desktop, full-screen toggle on mobile */}
        {showPreview && (
          <div className="w-full border-l sm:w-1/2">
            <iframe
              sandbox="allow-scripts"
              srcDoc={previewDoc}
              title="Preview"
              className="h-full w-full bg-white"
            />
          </div>
        )}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={handleUpload}
      />

      {/* New / rename / delete dialogs */}
      <Dialog
        open={dialog !== null}
        onOpenChange={(open) => {
          if (!open) setDialog(null)
        }}
      >
        <DialogContent>
          {dialog?.kind === "delete" ? (
            <>
              <DialogHeader>
                <DialogTitle>Delete {dialog.file.path}?</DialogTitle>
                <DialogDescription>
                  This removes the file from the site permanently.
                </DialogDescription>
              </DialogHeader>
              {dialogError && (
                <p className="text-destructive text-sm">{dialogError}</p>
              )}
              <DialogFooter>
                <Button variant="ghost" onClick={() => setDialog(null)}>
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  onClick={async () => {
                    if (dialog.file._id === effectiveSelectedId) {
                      setSelectedId(null)
                    }
                    await removeFile({ fileId: dialog.file._id })
                    setDialog(null)
                  }}
                >
                  Delete
                </Button>
              </DialogFooter>
            </>
          ) : dialog ? (
            <form onSubmit={handleDialogSubmit}>
              <DialogHeader>
                <DialogTitle>
                  {dialog.kind === "new" ? "New file" : "Rename file"}
                </DialogTitle>
                <DialogDescription>
                  Use relative paths like <code>css/style.css</code>.
                </DialogDescription>
              </DialogHeader>
              <div className="grid gap-2 py-4">
                <Label htmlFor="file-path">Path</Label>
                <Input
                  id="file-path"
                  value={dialogPath}
                  onChange={(e) => setDialogPath(e.target.value)}
                  placeholder="about.html"
                  autoFocus
                />
                {dialogPath && dialog.kind === "new" && !isTextPath(dialogPath) && (
                  <p className="text-muted-foreground text-xs">
                    Not a text extension — use Upload for binary assets.
                  </p>
                )}
                {dialogError && (
                  <p className="text-destructive text-sm">{dialogError}</p>
                )}
              </div>
              <DialogFooter>
                <Button type="submit" disabled={!dialogPath}>
                  {dialog.kind === "new" ? "Create" : "Rename"}
                </Button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  )
}
