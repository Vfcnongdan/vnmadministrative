import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { z } from "zod";
import { prisma } from "@/app/lib/prisma";
import {
  AUTH_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  createSessionToken,
  getSession,
  hashPassword,
  verifyPassword,
  writeAuditLog,
} from "@/app/lib/auth";

const schema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(6, "Mật khẩu mới phải có ít nhất 6 ký tự"),
});

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { message: parsed.error.issues[0]?.message || "Dữ liệu không hợp lệ" },
        { status: 400 }
      );
    }

    const user = await prisma.user.findUnique({ where: { id: session.sub } });
    if (!user) {
      return NextResponse.json({ message: "User not found" }, { status: 404 });
    }

    const check = await verifyPassword(
      parsed.data.currentPassword,
      user.passwordHash,
      user.passwordAlgo
    );
    if (!check.valid) {
      return NextResponse.json(
        { message: "Mật khẩu hiện tại không đúng" },
        { status: 400 }
      );
    }

    const newHash = await hashPassword(parsed.data.newPassword);
    await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: newHash,
        passwordAlgo: "bcrypt",
        mustChangePassword: false,
      },
    });

    // Re-issue cookie with mustChangePassword=false
    const token = await createSessionToken({
      ...session,
      mustChangePassword: false,
    });
    const cookieStore = await cookies();
    cookieStore.set(AUTH_COOKIE_NAME, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: SESSION_TTL_SECONDS,
      path: "/",
    });

    await writeAuditLog({
      userId: user.id,
      username: user.username,
      action: "CHANGE_PASSWORD",
      entity: "User",
      entityId: user.id,
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[change-password] Error:", error);
    return NextResponse.json({ message: "Server error" }, { status: 500 });
  }
}
