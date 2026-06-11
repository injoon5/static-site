import { ConvexAuthNextjsServerProvider } from "@convex-dev/auth/nextjs/server"
import { Geist_Mono, Inter } from "next/font/google"
import type { Metadata } from "next"

import "./globals.css"
import { ConvexClientProvider } from "@/components/convex-client-provider"
import { cn } from "@/lib/utils"

const inter = Inter({ subsets: ["latin"], variable: "--font-sans" })

const fontMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
})

export const metadata: Metadata = {
  title: process.env.NEXT_PUBLIC_SITE_TITLE ?? "Sites",
  description: "A small, handcrafted home for static sites.",
}

// OS-driven dark mode, cached in a cookie. Must run before first paint,
// as the first tag in <head>.
const themeScript = `(function(){try{var m=document.cookie.match(/(?:^|; )theme=(dark|light)/);var q=window.matchMedia("(prefers-color-scheme: dark)");var t=m?m[1]:(q.matches?"dark":"light");if(t==="dark")document.documentElement.classList.add("dark");document.cookie="theme="+(q.matches?"dark":"light")+";path=/;max-age=31536000;samesite=lax";q.addEventListener("change",function(e){var v=e.matches?"dark":"light";document.documentElement.classList.toggle("dark",v==="dark");document.cookie="theme="+v+";path=/;max-age=31536000;samesite=lax"})}catch(e){}})()`

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <ConvexAuthNextjsServerProvider>
      <html
        lang="en"
        suppressHydrationWarning
        className={cn("antialiased", fontMono.variable, "font-sans", inter.variable)}
      >
        <head>
          <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        </head>
        <body>
          <ConvexClientProvider>{children}</ConvexClientProvider>
        </body>
      </html>
    </ConvexAuthNextjsServerProvider>
  )
}
