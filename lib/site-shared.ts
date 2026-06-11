// Shared between the Next.js app and Convex functions. Keep this file
// dependency-free so the Convex bundler can include it.

// The slug is a DNS label: lowercase a-z, 0-9, hyphens, no leading/trailing
// hyphen, 1-63 chars.
export const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/

// Labels that could collide with app infrastructure or be used for spoofing.
export const RESERVED_SLUGS = new Set([
  "www",
  "app",
  "api",
  "admin",
  "mail",
  "static",
  "assets",
  "sites",
  "site",
  "dashboard",
  "login",
  "logout",
  "grant",
  "serve",
  "cdn",
  "docs",
  "blog",
  "status",
  "dev",
  "staging",
  "test",
  "preview",
  "vercel",
  "convex",
  "ns1",
  "ns2",
  "ftp",
  "smtp",
])

export function validateSlug(slug: string): string | null {
  if (!SLUG_RE.test(slug)) {
    return "Slug must be 1-63 lowercase letters, digits or hyphens, and cannot start or end with a hyphen."
  }
  if (RESERVED_SLUGS.has(slug)) {
    return `"${slug}" is a reserved name.`
  }
  return null
}

// File paths inside a site: relative, no "..", sensible characters.
const PATH_SEGMENT_RE = /^[a-zA-Z0-9._-]+$/

export function validateFilePath(path: string): string | null {
  if (path.length === 0 || path.length > 512) {
    return "Path must be between 1 and 512 characters."
  }
  if (path.startsWith("/") || path.endsWith("/")) {
    return "Path cannot start or end with a slash."
  }
  const segments = path.split("/")
  for (const segment of segments) {
    if (segment === "." || segment === "..") {
      return "Path cannot contain . or .. segments."
    }
    if (!PATH_SEGMENT_RE.test(segment)) {
      return "Path segments may only contain letters, digits, dots, hyphens and underscores."
    }
  }
  return null
}

const CONTENT_TYPES: Record<string, string> = {
  html: "text/html; charset=utf-8",
  htm: "text/html; charset=utf-8",
  css: "text/css; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  mjs: "text/javascript; charset=utf-8",
  json: "application/json; charset=utf-8",
  txt: "text/plain; charset=utf-8",
  md: "text/markdown; charset=utf-8",
  xml: "application/xml; charset=utf-8",
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  ico: "image/x-icon",
  woff: "font/woff",
  woff2: "font/woff2",
  ttf: "font/ttf",
  otf: "font/otf",
  mp3: "audio/mpeg",
  mp4: "video/mp4",
  webm: "video/webm",
  wasm: "application/wasm",
  pdf: "application/pdf",
}

export function extensionOf(path: string): string {
  const name = path.split("/").pop() ?? ""
  const dot = name.lastIndexOf(".")
  return dot === -1 ? "" : name.slice(dot + 1).toLowerCase()
}

export function contentTypeFor(path: string): string {
  return CONTENT_TYPES[extensionOf(path)] ?? "application/octet-stream"
}

// Files whose source we keep as text in Convex (editable in Monaco).
const TEXT_EXTENSIONS = new Set([
  "html",
  "htm",
  "css",
  "js",
  "mjs",
  "json",
  "txt",
  "md",
  "xml",
  "svg",
])

export function isTextPath(path: string): boolean {
  return TEXT_EXTENSIONS.has(extensionOf(path))
}

export function monacoLanguageFor(path: string): string {
  switch (extensionOf(path)) {
    case "html":
    case "htm":
      return "html"
    case "css":
      return "css"
    case "js":
    case "mjs":
      return "javascript"
    case "json":
      return "json"
    case "md":
      return "markdown"
    case "xml":
    case "svg":
      return "xml"
    default:
      return "plaintext"
  }
}
