import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { z } from "zod";
import { prisma } from "@/app/lib/prisma";
import { redis } from "@/app/lib/redis";
import {
  AUTH_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  createSessionToken,
  hashPassword,
  verifyPassword,
  writeAuditLog,
} from "@/app/lib/auth";

const loginSchema = z.object({
  username: z.string().trim().min(1),
  password: z.string().min(1),
});

const MAX_LOGIN_FAILS = 5;
const LOCKOUT_SECONDS = 15 * 60; // 15 minutes

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { message: "Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu" },
        { status: 400 }
      );
    }

    const usernameLower = parsed.data.username.toLowerCase();
    const failKey = `login_fail:${usernameLower}`;
    const failCount = Number((await redis.get<string | number>(failKey)) || 0);
    if (failCount >= MAX_LOGIN_FAILS) {
      return NextResponse.json(
        {
          message:
            "Tài khoản tạm bị khóa 15 phút do nhập sai mật khẩu quá 5 lần. Vui lòng thử lại sau.",
        },
        { status: 429 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { usernameLower },
    });

    if (!user) {
      const nextFails = await redis.incr(failKey);
      if (nextFails === 1) await redis.expire(failKey, LOCKOUT_SECONDS);
      return NextResponse.json(
        { message: "Tên đăng nhập hoặc mật khẩu không chính xác" },
        { status: 401 }
      );
    }

    if (!user.isActive) {
      return NextResponse.json(
        { message: "Tài khoản đã bị khóa. Vui lòng liên hệ quản trị viên." },
        { status: 403 }
      );
    }

    const check = await verifyPassword(
      parsed.data.password,
      user.passwordHash,
      user.passwordAlgo
    );

    if (!check.valid) {
      const nextFails = await redis.incr(failKey);
      if (nextFails === 1) await redis.expire(failKey, LOCKOUT_SECONDS);
      return NextResponse.json(
        { message: "Tên đăng nhập hoặc mật khẩu không chính xác" },
        { status: 401 }
      );
    }

    // Clear login failure counter
    await redis.del(failKey);

    // Upgrade legacy SHA-256 hash to bcrypt on successful login
    const updateData: {
      loginCount: { increment: number };
      lastLoginAt: Date;
      passwordHash?: string;
      passwordAlgo?: string;
    } = {
      loginCount: { increment: 1 },
      lastLoginAt: new Date(),
    };
    if (check.needsUpgrade) {
      updateData.passwordHash = await hashPassword(parsed.data.password);
      updateData.passwordAlgo = "bcrypt";
    }
    await prisma.user.update({
      where: { id: user.id },
      data: updateData,
    });

    // Single-session token in Redis (24h TTL)
    const sessionId = crypto.randomUUID();
    await redis.set(`session:${user.id}`, sessionId, { ex: SESSION_TTL_SECONDS });

    const token = await createSessionToken({
      sub: user.id,
      username: user.username,
      fullName: user.fullName || user.username,
      role: user.role,
      sessionId,
      mustChangePassword: user.mustChangePassword,
    });

    const cookieStore = await cookies();
    cookieStore.set(AUTH_COOKIE_NAME, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: SESSION_TTL_SECONDS,
      path: "/",
    });

    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null;
    await writeAuditLog({
      userId: user.id,
      username: user.username,
      action: check.needsUpgrade ? "LOGIN_UPGRADED_BCRYPT" : "LOGIN",
      entity: "User",
      entityId: user.id,
      ip,
    });

    return NextResponse.json({
      success: true,
      mustChangePassword: user.mustChangePassword,
      user: {
        id: user.id,
        username: user.username,
        fullName: user.fullName || user.username,
        role: user.role,
      },
    });
  } catch (error) {
    console.error("[auth/login] Error:", error);
    return NextResponse.json(
      { message: "Máy chủ đang bận, vui lòng thử lại sau" },
      { status: 500 }
    );
  }
}
