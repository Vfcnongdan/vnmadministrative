import crypto from "crypto";
import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import type { Prisma, UserRole } from "@prisma/client";
import { prisma } from "./prisma";
import { redis } from "./redis";

export const AUTH_COOKIE_NAME = "auth_token";
export const SESSION_TTL_SECONDS = 60 * 60 * 24; // 24 hours (aligned JWT + Cookie + Redis)

export interface SessionPayload {
  sub: string;
  username: string;
  fullName: string;
  role: UserRole;
  sessionId: string;
  mustChangePassword?: boolean;
}

function getJwtSecret(): Uint8Array {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("JWT_SECRET must be set and at least 32 characters in production");
    }
    return new TextEncoder().encode("dev-only-cropsmap-jwt-secret-key-32-chars!");
  }
  return new TextEncoder().encode(secret);
}

export async function createSessionToken(payload: SessionPayload): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(getJwtSecret());
}

export async function verifySessionToken(token: string): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecret());
    if (!payload.sub || !payload.username || !payload.role || !payload.sessionId) {
      return null;
    }
    return {
      sub: String(payload.sub),
      username: String(payload.username),
      fullName: String(payload.fullName || payload.username),
      role: String(payload.role).toUpperCase() as UserRole,
      sessionId: String(payload.sessionId),
      mustChangePassword: Boolean(payload.mustChangePassword),
    };
  } catch {
    return null;
  }
}

export async function getSession(): Promise<SessionPayload | null> {
  const r = await getSessionWithReason();
  return r.session;
}

export async function getSessionWithReason(): Promise<{
  session: SessionPayload | null;
  reason: string;
}> {
  const cookieStore = await cookies();
  const token = cookieStore.get(AUTH_COOKIE_NAME)?.value;
  if (!token) return { session: null, reason: "no-cookie" };
  const payload = await verifySessionToken(token);
  if (!payload) return { session: null, reason: "jwt-invalid" };

  // Verify single-session in Redis (fail-closed in prod)
  try {
    const validSessionId = await redis.get<string>(`session:${payload.sub}`);
    if (!validSessionId) return { session: null, reason: "redis-session-missing" };
    if (validSessionId !== payload.sessionId) {
      return { session: null, reason: "redis-session-replaced" };
    }
  } catch (err) {
    return {
      session: null,
      reason: `redis-error:${err instanceof Error ? err.message : String(err)}`,
    };
  }

  return { session: payload, reason: "ok" };
}

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 10);
}

export function sha256Hex(plain: string): string {
  return crypto.createHash("sha256").update(plain, "utf8").digest("hex");
}

export async function verifyPassword(
  plain: string,
  storedHash: string,
  algo: string
): Promise<{ valid: boolean; needsUpgrade: boolean }> {
  if (algo === "bcrypt") {
    const ok = await bcrypt.compare(plain, storedHash);
    return { valid: ok, needsUpgrade: false };
  }
  // Legacy SHA-256 comparison using timingSafeEqual
  const computed = sha256Hex(plain).toLowerCase();
  const target = storedHash.trim().toLowerCase();
  if (computed.length !== target.length) {
    return { valid: false, needsUpgrade: false };
  }
  const ok = crypto.timingSafeEqual(
    Buffer.from(computed, "utf8"),
    Buffer.from(target, "utf8")
  );
  return { valid: ok, needsUpgrade: ok };
}

export function isAdminRole(role?: string | null): boolean {
  return role === "ADMIN";
}

export function isManagerRole(role?: string | null): boolean {
  return role === "ADMIN" || role === "BGD";
}

export async function writeAuditLog(entry: {
  userId?: string | null;
  username: string;
  action: string;
  entity: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  ip?: string | null;
}) {
  try {
    await prisma.auditLog.create({
      data: {
        userId: entry.userId ?? null,
        username: entry.username,
        action: entry.action,
        entity: entry.entity,
        entityId: entry.entityId ?? null,
        before: (entry.before ?? undefined) as Prisma.InputJsonValue | undefined,
        after: (entry.after ?? undefined) as Prisma.InputJsonValue | undefined,
        ip: entry.ip ?? null,
      },
    });
  } catch (err) {
    console.error("[auditLog] Failed to write:", err);
  }
}
