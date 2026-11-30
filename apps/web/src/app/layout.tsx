import type { Metadata } from "next";
import "./globals.css";
import {
  ClerkProvider,
  SignInButton,
  Show,
  UserButton,
} from "@clerk/nextjs";
import { Suspense } from "react";
import Link from "next/link";
import { clerkNeoBrutalismTheme } from "../lib/clerkTheme";

export const metadata: Metadata = {
  title: "SINKRO - Digital Signage CMS",
  description: "Sistem Manajemen Digital Signage Internal On-Premise",
};

const publishableKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || "";
const isClerkConfigured =
  Boolean(publishableKey) &&
  !publishableKey.includes("accepted-finch-89") &&
  !publishableKey.includes("sample") &&
  process.env.DEV_BYPASS_AUTH !== "true";

const NAV_ITEMS = [
  { href: "/", label: "Status TV" },
  { href: "/groups", label: "Grup TV" },
  { href: "/media", label: "Media" },
  { href: "/playlists", label: "Playlist" },
  { href: "/schedules", label: "Jadwal" },
  { href: "/pairing", label: "Pairing TV" },
  { href: "/audit", label: "Audit" },
] as const;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const content = (
    <div className="min-h-screen flex flex-col bg-[#F5F0E8] text-[#111111]">
      {/* Header Navigasi Utama Neo-Brutalist */}
      <header className="border-b-2 border-[#111111] bg-[#FFFFFF] sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-6">
            {/* Wordmark SINKRO dalam kotak border 2px (DEC-020, R-23) */}
            <Link
              href="/"
              className="min-h-[44px] inline-flex items-center px-3 py-1.5 border-2 border-[#111111] bg-[#FF5C00] font-bold text-lg tracking-wider text-[#111111] shadow-[2px_2px_0px_#111111] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[1px_1px_0px_#111111] transition-all"
            >
              SINKRO
            </Link>

            <nav aria-label="Navigasi utama desktop" className="hidden md:flex items-center gap-1 font-medium text-sm">
              {NAV_ITEMS.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="min-h-[44px] inline-flex items-center px-3 py-1.5 border-2 border-transparent hover:border-[#111111] hover:bg-[#F5F0E8] transition-all"
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          </div>

          {/* Status Autentikasi */}
          <div className="flex items-center gap-3">
            <Suspense fallback={<div className="h-8 w-20 bg-[#E0DCD3] animate-pulse" />}>
              {isClerkConfigured ? (
                <>
                  <Show when="signed-out">
                    <SignInButton mode="modal">
                      <button className="nb-button-primary min-h-[44px] px-4 py-1.5 text-sm">
                        Masuk
                      </button>
                    </SignInButton>
                  </Show>
                  <Show when="signed-in">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono uppercase bg-[#F5F0E8] border border-[#111111] px-2 py-0.5">
                        Piket Aktif
                      </span>
                      <UserButton />
                    </div>
                  </Show>
                </>
              ) : (
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono font-bold uppercase bg-[#D1F2D9] text-[#196F3D] border border-[#111111] px-2.5 py-1">
                    ● Mode Dev (Admin)
                  </span>
                </div>
              )}
            </Suspense>
          </div>
        </div>
      </header>

      {/* Konten Halaman (pb-24 di mobile memberi ruang untuk bottom nav bar sesuai DESIGN.md §10) */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 pb-24 md:p-6 md:pb-6">
        {children}
      </main>

      {/* Navigasi Bawah Mobile (<768px, DESIGN.md §10) */}
      <nav
        aria-label="Navigasi utama mobile"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t-2 border-[#111111] bg-[#FFFFFF]"
      >
        <div className="flex items-stretch overflow-x-auto">
          {NAV_ITEMS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="min-h-[48px] min-w-[76px] flex-1 inline-flex items-center justify-center px-2.5 py-2 text-xs font-mono font-bold text-[#111111] border-r border-[#111111] last:border-r-0 hover:bg-[#F5F0E8] active:bg-[#FF5C00]"
            >
              {item.label}
            </Link>
          ))}
        </div>
      </nav>

      {/* Footer Sederhana */}
      <footer className="hidden md:block border-t-2 border-[#111111] bg-[#FFFFFF] py-4 text-xs text-center text-[#5C5C5C]">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row justify-between items-center gap-2">
          <span className="font-mono">SINKRO Digital Signage CMS v2.0.0</span>
          <span>On-Premise Server Meja Piket</span>
        </div>
      </footer>
    </div>
  );

  return (
    <html lang="id">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600&family=JetBrains+Mono:wght@500;600&family=Space+Grotesk:wght@600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        {isClerkConfigured ? (
          <ClerkProvider appearance={clerkNeoBrutalismTheme}>{content}</ClerkProvider>
        ) : (
          content
        )}
      </body>
    </html>
  );
}
