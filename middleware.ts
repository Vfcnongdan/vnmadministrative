import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jwtVerify } from "jose";
import { redis } from "./app/utils/redis";

const SECRET = new TextEncoder().encode(
  process.env.JWT_SECRET || "fallback-secret-at-least-32-chars-long"
);

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Allow access to login page, API routes for login, and public assets
  if (
    pathname.startsWith("/login") ||
    pathname.startsWith("/api/login") ||
    pathname.includes(".") // Static files like .json, .js, .css
  ) {
    return NextResponse.next();
  }

  const token = request.cookies.get("auth_token")?.value;

  if (!token) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.redirect(new URL("/login", request.url));
  }

  try {
    // Verify token
    const { payload } = await jwtVerify(token, SECRET);

    const username = payload.username as string;
    const sessionId = payload.sessionId as string;

    // Skip redis check if UPSTASH_REDIS_REST_URL is missing (graceful fallback)
    if (process.env.UPSTASH_REDIS_REST_URL) {
      if (!sessionId || !username) {
        throw new Error("Missing session data");
      }

      const validSessionId = await redis.get(`session:${username}`);
      
      if (sessionId !== validSessionId) {
        throw new Error("Session expired or replaced by newer login");
      }
    }

    // Protect admin routes
    const role = payload.role as string;
    if (pathname.startsWith("/admin") && (role !== "admin" && role !== "bgd")) {
      return NextResponse.redirect(new URL("/", request.url));
    }

    return NextResponse.next();
  } catch (err) {
    // Token invalid or expired
    const response = pathname.startsWith("/api/")
      ? NextResponse.json({ message: "Unauthorized" }, { status: 401 })
      : NextResponse.redirect(new URL("/login", request.url));
      
    response.cookies.delete("auth_token");
    return response;
  }
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     */
    "/((?!_next/static|_next/image|favicon.ico).*)",
  ],
};
