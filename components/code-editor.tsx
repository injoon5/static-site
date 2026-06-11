"use client"

import Editor, { loader, type EditorProps } from "@monaco-editor/react"
import * as monaco from "monaco-editor"
import { configureMonaco, ensureMonacoWorkers } from "@/lib/monaco-setup"

loader.config({ monaco })
ensureMonacoWorkers()

export function CodeEditor(props: EditorProps) {
  return <Editor beforeMount={configureMonaco} {...props} />
}
