import "./globals.css"
import type { Metadata, Viewport } from "next"
import { displayFont as cinzel, osdFont as osd, serifFont as lora } from "@/src/lib/fonts"
import AuthSessionBanner from "@/src/components/auth/AuthSessionBanner"
import { ArcaneBackdrop } from "@/src/components/ui/ArcaneBackdrop"

// display de cinema (titulos) e mono de camera (timecode, numeros)
export const metadata: Metadata = {
  title: "AetherQuest",
  description: "Tabletop Virtual Multiplataforma",
  applicationName: "AetherQuest",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "AetherQuest",
  },
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icon-192.png", sizes: "192x192", type: "image/png" }],
  },
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0b0a09",
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="pt-BR">
      <body className={`${cinzel.variable} ${lora.variable} ${osd.variable} text-[#efe9dc]`}>
        <ArcaneBackdrop />
        <AuthSessionBanner />
        {children}
      </body>
    </html>
  )
}
