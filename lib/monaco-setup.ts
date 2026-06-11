import type { Monaco } from "@monaco-editor/react"

let configured = false

declare global {
  interface Window {
    MonacoEnvironment?: {
      getWorker(moduleId: string, label: string): Worker
    }
  }
}

export function ensureMonacoWorkers() {
  if (typeof window === "undefined" || window.MonacoEnvironment) return

  window.MonacoEnvironment = {
    getWorker(_moduleId, label) {
      switch (label) {
        case "editorWorkerService":
          return new Worker(
            new URL("monaco-editor/esm/vs/editor/editor.worker", import.meta.url)
          )
        case "css":
        case "less":
        case "scss":
          return new Worker(
            new URL("monaco-editor/esm/vs/language/css/css.worker", import.meta.url)
          )
        case "handlebars":
        case "html":
        case "razor":
          return new Worker(
            new URL("monaco-editor/esm/vs/language/html/html.worker", import.meta.url)
          )
        case "json":
          return new Worker(
            new URL("monaco-editor/esm/vs/language/json/json.worker", import.meta.url)
          )
        case "javascript":
        case "typescript":
          return new Worker(
            new URL(
              "monaco-editor/esm/vs/language/typescript/ts.worker",
              import.meta.url
            )
          )
        case "tailwindcss":
          return new Worker(
            new URL("monaco-tailwindcss/tailwindcss.worker", import.meta.url)
          )
        default:
          throw new Error(`Unknown Monaco worker label: ${label}`)
      }
    },
  }
}

export async function configureMonaco(monaco: Monaco) {
  if (configured) return
  configured = true

  const { configureMonacoTailwindcss, tailwindcssData } = await import(
    "monaco-tailwindcss"
  )

  monaco.languages.css.cssDefaults.setOptions({
    data: {
      dataProviders: {
        tailwindcssData,
      },
    },
  })

  configureMonacoTailwindcss(monaco)
}
