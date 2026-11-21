import type { Metadata } from "next";
import "./globals.css";
import {
  ClerkProvider,
  SignInButton,
  SignedIn,
  SignedOut,
  UserButton,
} from "@clerk/nextjs";
import { Suspense } from "react";
import Link from "next/link";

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

function ShellContent({ children }: { children: React.ReactNode }) {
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
      <body className="min-h-screen flex flex-col bg-[#F5F0E8] text-[#111111]">
        {/* Header Navigasi Utama Neo-Brutalist */}
        <header className="border-b-2 border-[#111111] bg-[#FFFFFF] sticky top-0 z-50">
          <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between">
            <div className="flex items-center gap-6">
              {/* Wordmark SINKRO dalam kotak border 2px (DEC-020, R-23) */}
              <Link
                href="/"
                className="px-3 py-1.5 border-2 border-[#111111] bg-[#FF5C00] font-bold text-lg tracking-wider text-[#111111] shadow-[2px_2px_0px_#111111] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[1px_1px_0px_#111111] transition-all"
              >
                SINKRO
              </Link>

              <nav className="hidden md:flex items-center gap-1 font-medium text-sm">
                <Link
                  href="/"
                  className="px-3 py-1.5 border-2 border-transparent hover:border-[#111111] hover:bg-[#F5F0E8] transition-all"
                >
                  Status TV
                </Link>
                <Link
                  href="/media"
                  className="px-3 py-1.5 border-2 border-transparent hover:border-[#111111] hover:bg-[#F5F0E8] transition-all"
                >
                  Media
                </Link>
                <Link
                  href="/playlists"
                  className="px-3 py-1.5 border-2 border-transparent hover:border-[#111111] hover:bg-[#F5F0E8] transition-all"
                >
                  Playlist
                </Link>
                <Link
                  href="/schedules"
                  className="px-3 py-1.5 border-2 border-transparent hover:border-[#111111] hover:bg-[#F5F0E8] transition-all"
                >
                  Jadwal
                </Link>
                <Link
                  href="/pairing"
                  className="px-3 py-1.5 border-2 border-transparent hover:border-[#111111] hover:bg-[#F5F0E8] transition-all"
                >
                  Pairing TV
                </Link>
                <Link
                  href="/audit"
                  className="px-3 py-1.5 border-2 border-transparent hover:border-[#111111] hover:bg-[#F5F0E8] transition-all"
                >
                  Audit
                </Link>
              </nav>
            </div>

            {/* Status Autentikasi */}
            <div className="flex items-center gap-3">
              <Suspense fallback={<div className="h-8 w-20 bg-[#E0DCD3] animate-pulse" />}>
                {isClerkConfigured ? (
                  <>
                    <SignedOut>
                      <SignInButton mode="modal">
                        <button className="nb-button-primary px-4 py-1.5 text-sm">
                          Masuk
                        </button>
                      </SignInButton>
                    </SignedOut>
                    <SignedIn>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono uppercase bg-[#F5F0E8] border border-[#111111] px-2 py-0.5">
                          Piket Aktif
                        </span>
                        <UserButton afterSignOutUrl="/" />
                      </div>
                    </SignedIn>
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

        {/* Konten Halaman */}
        <main className="flex-1 max-w-7xl w-full mx-auto p-4 md:p-6">
          {children}
        </main>

        {/* Footer Sederhana */}
        <footer className="border-t-2 border-[#111111] bg-[#FFFFFF] py-4 text-xs text-center text-[#5C5C5C]">
          <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row justify-between items-center gap-2">
            <span className="font-mono">SINKRO Digital Signage CMS v1.0.0</span>
            <span>On-Premise Server Meja Piket</span>
          </div>
        </footer>
      </body>
    </html>
  );
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (isClerkConfigured) {
    return (
      <ClerkProvider>
        <ShellContent>{children}</ShellContent>
      </ClerkProvider>
    );
  }

  return <ShellContent>{children}</ShellContent>;
}
