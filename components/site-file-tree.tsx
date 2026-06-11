"use client"

import { FileTree, useFileTree } from "@pierre/trees/react"
import { useEffect, useRef, type CSSProperties } from "react"
import { cn } from "@/lib/utils"

type SiteFileTreeProps = {
  paths: readonly string[]
  selectedPath: string | null
  onSelectPath: (path: string) => void
  onRename: (sourcePath: string, destinationPath: string) => void
  onRenameError?: (message: string) => void
  onDelete: (path: string) => void
  className?: string
}

export function SiteFileTree({
  paths,
  selectedPath,
  onSelectPath,
  onRename,
  onRenameError,
  onDelete,
  className,
}: SiteFileTreeProps) {
  const filePathsRef = useRef(new Set<string>())
  const onSelectPathRef = useRef(onSelectPath)
  const onRenameRef = useRef(onRename)
  const onRenameErrorRef = useRef(onRenameError)
  const onDeleteRef = useRef(onDelete)

  useEffect(() => {
    onSelectPathRef.current = onSelectPath
    onRenameRef.current = onRename
    onRenameErrorRef.current = onRenameError
    onDeleteRef.current = onDelete
  })

  const { model } = useFileTree({
    paths,
    search: true,
    fileTreeSearchMode: "hide-non-matches",
    flattenEmptyDirectories: true,
    composition: {
      contextMenu: {
        enabled: true,
        triggerMode: "both",
        buttonVisibility: "when-needed",
      },
    },
    renaming: {
      canRename: (item) => !item.isFolder && filePathsRef.current.has(item.path),
      onRename: ({ sourcePath, destinationPath, isFolder }) => {
        if (!isFolder) onRenameRef.current(sourcePath, destinationPath)
      },
      onError: (message) => onRenameErrorRef.current?.(message),
    },
    onSelectionChange: (selectedPaths) => {
      const filePath = selectedPaths.find((path) => filePathsRef.current.has(path))
      if (filePath) onSelectPathRef.current(filePath)
    },
  })

  useEffect(() => {
    filePathsRef.current = new Set(paths)
    model.resetPaths(paths)
  }, [model, paths])

  useEffect(() => {
    if (!selectedPath || !filePathsRef.current.has(selectedPath)) return
    const item = model.getItem(selectedPath)
    if (!item || item.isDirectory()) return
    if (!item.isSelected()) item.select()
    model.focusPath(selectedPath)
  }, [model, selectedPath])

  return (
    <FileTree
      model={model}
      className={cn("h-full min-h-0", className)}
      style={
        {
          "--trees-theme-list-active-selection-bg":
            "color-mix(in oklab, var(--accent) 24%, transparent)",
          "--trees-theme-list-hover-bg":
            "color-mix(in oklab, var(--accent) 12%, transparent)",
          "--trees-theme-focus-ring": "var(--ring)",
        } as CSSProperties
      }
      renderContextMenu={(item, context) =>
        item.kind === "file" ? (
          <div
            data-file-tree-context-menu-root="true"
            className="bg-popover text-popover-foreground flex min-w-32 flex-col gap-0.5 rounded-md border p-1 shadow-md"
          >
            <button
              type="button"
              className="hover:bg-accent rounded px-2 py-1.5 text-left text-sm"
              onClick={() => {
                context.close({ restoreFocus: false })
                model.startRenaming(item.path)
              }}
            >
              Rename
            </button>
            <button
              type="button"
              className="text-destructive hover:bg-destructive/10 rounded px-2 py-1.5 text-left text-sm"
              onClick={() => {
                context.close()
                onDeleteRef.current(item.path)
              }}
            >
              Delete
            </button>
          </div>
        ) : null
      }
    />
  )
}
