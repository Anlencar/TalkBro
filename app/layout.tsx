import type { Metadata, Viewport } from "next";
import { Inter, Baloo_2 } from "next/font/google";
import { cookies } from "next/headers";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { THEME_COOKIE, type Theme } from "@/lib/theme";
import { ToastProvider } from "@/components/ui/toaster";
import { publicEnv } from "@/lib/env";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
// Fonte arredondada e "gamer" para títulos, próxima do estilo da logo
const display = Baloo_2({ subsets: ["latin"], weight: ["600", "700", "800"], variable: "--font-baloo", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(publicEnv.siteUrl),
  title: { default: "TalkBro — Converse. Faça amigos.", template: "%s · TalkBro" },
  description: "Converse. Faça amigos. Seja parte da comunidade! Chat em tempo real, servidores, voz e vídeo.",
  applicationName: "TalkBro",
  manifest: "/manifest.webmanifest",
  openGraph: {
    title: "TalkBro",
    description: "Converse. Faça amigos. Seja parte da comunidade!",
    images: ["/images/branding/talkbro-logo.png"],
  },
};

export const viewport: Viewport = {
  themeColor: "#0b0a12",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const cookieStore = await cookies();
  const theme: Theme = cookieStore.get(THEME_COOKIE)?.value === "light" ? "light" : "dark";

  return (
    <html lang="pt-BR" className={`${inter.variable} ${display.variable} ${theme === "light" ? "light" : ""}`}>
      <body className="font-sans">
        <ThemeProvider initialTheme={theme}>
          <ToastProvider>{children}</ToastProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
