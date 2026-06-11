# Static Site Host

A single-user web app for hosting your own HTML/CSS/JS sites. Create a site,
edit its files in a Monaco editor, and publish it as **public**,
**password-protected**, or **private**. The index page is a public directory
of your sites plus an owner login.

## Architecture

Two surfaces on **separate origins**:

- **App** — `sites.yourdomain.com`: index directory, owner login, dashboard,
  editor.
- **Served sites** — `<slug>.sites.yourdomain.com`: each site is served on its
  own sub-subdomain, so untrusted user JS can never touch the app's session
  cookie.

Stack: Next.js 16 (App Router, `proxy.ts` host routing) on Vercel ·
Convex (reactive DB + auth) · Cloudflare R2 via `@convex-dev/r2` (private
bucket, all servable bytes) · shadcn with Base UI · Monaco editor.

### How serving works

`proxy.ts` reads the `Host` header. The bare app host passes through to the
app (with Convex Auth middleware protecting `/dashboard`). Any other host is
rewritten to `app/serve/[host]/[[...path]]/route.ts` (a path that is itself
blocked on the app origin), which:

1. Looks up the site by slug (subdomain label) or custom domain.
2. Enforces visibility — `public` serves to anyone; `password` requires a
   signed, host-only `site_access` cookie (set after the visitor passes the
   site password prompt, rate-limited per site); `private` requires an owner
   grant and returns **404** to everyone else.
3. Resolves the file in Convex, gets a short-lived signed R2 URL, and streams
   the bytes back with the correct `Content-Type`, `nosniff`, and a CSP.
   Public responses get `s-maxage=60, stale-while-revalidate=300` so Vercel's
   CDN caches them at the edge (visibility flips propagate within a minute);
   protected responses are never cached.

Because the owner's session cookie is host-only on the app origin, private
sites bounce through `GET /grant` on the app host, which verifies the owner
session, mints a 60-second HMAC grant token, and redirects back to
`/_grant` on the site origin where it is exchanged for a host-only owner
cookie.

The serve queries in Convex require a `SERVE_SECRET` shared with the Next.js
server, so signed R2 URLs for protected sites can't be obtained by calling
the public Convex API directly. The R2 bucket stays private; bytes are always
served through the gate.

### Data model

- `sites` — `slug`, `name`, `visibility`, `passwordHash?`, `customDomain?`,
  timestamps. Indexed by slug and custom domain.
- `files` — `siteId`, `path`, `contentType`, `content?` (text source, kept in
  Convex for reactive editing), `r2Key` (servable bytes in R2), `size`.
- Code files: Monaco autosave writes `files.content` (debounced ~500 ms);
  the mutation schedules an R2 publish ~1.5 s behind the text save.
- Binary assets: uploaded straight to R2 from the browser with
  `useUploadFile`, then registered into `files`.

## Setup

### 1. Convex

```bash
npx convex dev          # create/link a Convex project
npx @convex-dev/auth    # generates JWT_PRIVATE_KEY / JWKS for Convex Auth
```

Set R2 credentials and the serve secret on the Convex deployment:

```bash
npx convex env set R2_BUCKET <bucket-name>
npx convex env set R2_ENDPOINT https://<account>.r2.cloudflarestorage.com
npx convex env set R2_ACCESS_KEY_ID <key-id>
npx convex env set R2_SECRET_ACCESS_KEY <secret>
npx convex env set SERVE_SECRET <long-random-string>
npx convex env set SITE_URL https://sites.yourdomain.com
```

### 2. Cloudflare R2

Create a **private** bucket (no public access — files are always served
through the app's gate). Add a CORS policy allowing `GET` and `PUT` from the
app origin so the browser can upload binary assets directly:

```json
[
  {
    "AllowedOrigins": ["https://sites.yourdomain.com", "http://localhost:3000"],
    "AllowedMethods": ["GET", "PUT"],
    "AllowedHeaders": ["*"]
  }
]
```

### 3. Vercel

Add **both** domains to the project: `sites.yourdomain.com` (the app) and the
wildcard `*.sites.yourdomain.com` (served sites). In DNS, add a record for
`sites` and a wildcard `*.sites` pointing at Vercel. SSL is automatic for
both.

Environment variables (Vercel project, and `.env.local` for dev — see
`.env.example`):

| Variable | Where | Purpose |
|---|---|---|
| `NEXT_PUBLIC_CONVEX_URL` | Vercel + dev | Convex deployment URL |
| `NEXT_PUBLIC_APP_HOST` | Vercel + dev | `sites.yourdomain.com` (dev: `sites.localhost:3000`) |
| `NEXT_PUBLIC_SITE_TITLE` | optional | Index page title |
| `NEXT_PUBLIC_OWNER_EMAIL` | optional | Identifier for the single owner account |
| `SITE_COOKIE_SECRET` | Vercel + dev | HMAC key for site-access cookies |
| `SERVE_SECRET` | Vercel + dev + Convex | Shared secret gating the serve queries |

### 4. First run

```bash
npm install
npx convex dev          # terminal 1
npm run dev             # terminal 2
```

Open `http://sites.localhost:3000` (modern browsers resolve `*.localhost` to
`127.0.0.1`, so served sites work at `http://<slug>.sites.localhost:3000`
without hosts-file editing). The first visit to **Log in** creates the owner
account (sign-up is locked to exactly one account afterwards — Convex Auth's
`createOrUpdateUser` callback rejects any second user).

## Security notes

- User content is served from a different origin than the app — that origin
  split is the most important property of the design.
- The owner session lives on the app host only; Convex Auth cookies are
  host-only there. Site-access cookies are signed, `HttpOnly`, `Secure`,
  `SameSite=Lax`, and host-only on each site's own subdomain.
- Private sites return 404 (not 403) to non-owners.
- Site passwords are PBKDF2-hashed; attempts are rate-limited (10 per
  10 minutes per site).
- Slugs are validated as DNS labels and checked against a reserved list
  (`www`, `api`, `admin`, …).
- Served responses get `X-Content-Type-Options: nosniff` and a restrictive
  `Content-Security-Policy`; the editor preview iframe is sandboxed
  (`allow-scripts`, no `allow-same-origin`).

## Custom domains (optional)

Set a custom domain in site settings, then add the same domain to the Vercel
project (Vercel issues SSL). The proxy routes unknown hosts to the serve
gate, which matches them against `sites.customDomain`.
