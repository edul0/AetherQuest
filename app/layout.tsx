import "./globals.css"
import type { Metadata, Viewport } from "next"
import { Cinzel, Lora } from "next/font/google"
import AuthSessionBanner from "@/src/components/auth/AuthSessionBanner"
import { ArcaneBackdrop } from "@/src/components/ui/ArcaneBackdrop"

const cinzel = Cinzel({
  weight: ["400", "700", "900"],
  subsets: ["latin"],
  variable: "--font-cinzel"
})

const lora = Lora({
  weight: ["400", "500"],
  subsets: ["latin"],
  style: ["normal", "italic"],
  variable: "--font-lora"
})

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
  themeColor: "#0a1326",
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="pt-BR">
      <body className={`${cinzel.variable} ${lora.variable} text-[#c6d4ec]`}>
        <ArcaneBackdrop />
        <AuthSessionBanner />
        {children}
      </body>
    </html>
  )
}
