import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jwtVerify } from "jose";
import { redis, isRedisConfigured } from "./app/lib/redis";

const isProd = process.env.NODE_ENV === "production";

function getSecret(): Uint8Array {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 32) {
    if (isProd) {
      throw new Error("JWT_SECRET must be configured (>= 32 chars) in production");
    }
    return new TextEncoder().encode("dev-only-cropsmap-jwt-secret-key-32-chars!");
  }
  return new TextEncoder().encode(s);
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Allow login page, login/logout APIs, MCP Bearer-authenticated endpoint, and static assets
  if (
    pathname.startsWith("/login") ||
    pathname.startsWith("/api/login") ||
    pathname.startsWith("/api/auth/login") ||
    pathname.startsWith("/api/logout") ||
    pathname.startsWith("/api/auth/logout") ||
    pathname.startsWith("/api/mcp") ||
    pathname.includes(".")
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
    const { payload } = await jwtVerify(token, getSecret());
    const userId = String(payload.sub || "");
    const sessionId = String(payload.sessionId || "");
    const role = String(payload.role || "").toUpperCase();

    if (!userId || !sessionId || !role) {
      throw new Error("Incomplete session payload");
    }

    // Single-session check against Upstash Redis (REST works in Edge runtime).
    // Production: Upstash is mandatory (fail-closed).
    // Local dev without Upstash: the in-memory fallback lives in the Node runtime and is NOT
    // shared with this Edge middleware, so we skip the check here. The Node-side getSession()
    // used by /api/auth/session and every API route still enforces the session.
    if (isRedisConfigured) {
      const validSessionId = await redis.get<string>(`session:${userId}`);
      if (!validSessionId || validSessionId !== sessionId) {
        throw new Error("Session expired or replaced by newer login");
      }
    } else if (isProd) {
      throw new Error("Redis is required in production");
    }

    // Protect /admin pages and /api/admin routes (only ADMIN and BGD)
    if (
      (pathname.startsWith("/admin") || pathname.startsWith("/api/admin")) &&
      role !== "ADMIN" &&
      role !== "BGD"
    ) {
      if (pathname.startsWith("/api/")) {
        return NextResponse.json({ message: "Forbidden" }, { status: 403 });
      }
      return NextResponse.redirect(new URL("/", request.url));
    }

    return NextResponse.next();
  } catch (err) {
    const response = pathname.startsWith("/api/")
      ? NextResponse.json({ message: "Unauthorized" }, { status: 401 })
      : NextResponse.redirect(new URL("/login", request.url));

    if (!isProd) {
      response.headers.set(
        "x-auth-debug",
        encodeURIComponent(err instanceof Error ? err.message : String(err)).slice(0, 300)
      );
    }
    response.cookies.delete("auth_token");
    return response;
  }
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
