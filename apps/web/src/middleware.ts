import { NextResponse, type NextRequest } from "next/server";
import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

const publishableKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || "";
const isClerkConfigured =
  Boolean(publishableKey) &&
  !publishableKey.includes("accepted-finch-89") &&
  !publishableKey.includes("sample") &&
  process.env.DEV_BYPASS_AUTH !== "true";

const isPublicRoute = createRouteMatcher([
  "/sign-in(.*)",
  "/sign-up(.*)",
  "/api/v1/client(.*)",
  "/api/v2/client(.*)",
]);

export default function middleware(req: NextRequest, ev: any) {
  // Jika belum dikonfigurasi dengan key Clerk asli, izinkan navigasi lokal tanpa redirect handshake
  if (!isClerkConfigured) {
    return NextResponse.next();
  }

  // Rute API backend di-proxy langsung ke Express yang memiliki handler error JSON sendiri
  // Jangan intercept atau redirect request API ke HTML /sign-in
  if (req.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.next();
  }

  return clerkMiddleware(async (auth, request) => {
    if (!isPublicRoute(request)) {
      try {
        await auth.protect();
      } catch {
        // Biarkan jika belum ada sesi
      }
    }
  })(req, ev);
}

export const config = {
  matcher: [
    "/((?!_next|api|trpc|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
  ],
};
