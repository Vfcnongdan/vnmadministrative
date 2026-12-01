import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/app/lib/prisma";
import { redis } from "@/app/lib/redis";
import {
  getSession,
  hashPassword,
  isAdminRole,
  writeAuditLog,
} from "@/app/lib/auth";

const patchSchema = z.object({
  fullName: z.string().trim().min(1).max(120).optional(),
  role: z.enum(["ADMIN", "BGD", "KD", "MAR", "CT", "BRANDING"]).optional(),
  isActive: z.boolean().optional(),
  zaloPhone: z.string().trim().optional().nullable(),
  action: z.enum(["reset_password", "force_logout"]).optional(),
  newPassword: z.string().min(6).optional(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session || !isAdminRole(session.role)) {
      return NextResponse.json({ message: "Forbidden" }, { status: 403 });
    }

    const { id } = await context.params;
    const existing = await prisma.user.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ message: "User not found" }, { status: 404 });
    }

    const body = await request.json().catch(() => null);
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { message: parsed.error.issues[0]?.message || "Dữ liệu không hợp lệ" },
        { status: 400 }
      );
    }

    if (parsed.data.action === "force_logout") {
      await redis.del(`session:${id}`);
      await writeAuditLog({
        userId: session.sub,
        username: session.username,
        action: "FORCE_LOGOUT",
        entity: "User",
        entityId: id,
      });
      return NextResponse.json({ success: true });
    }

    if (parsed.data.action === "reset_password") {
      const tempPassword =
        parsed.data.newPassword ||
        crypto.randomBytes(4).toString("hex");
      const passwordHash = await hashPassword(tempPassword);
      await prisma.user.update({
        where: { id },
        data: {
          passwordHash,
          passwordAlgo: "bcrypt",
          mustChangePassword: true,
        },
      });
      await redis.del(`session:${id}`);
      await redis.del(`login_fail:${existing.usernameLower}`);
      await writeAuditLog({
        userId: session.sub,
        username: session.username,
        action: "RESET_PASSWORD",
        entity: "User",
        entityId: id,
      });
      return NextResponse.json({ success: true, tempPassword });
    }

    const updated = await prisma.user.update({
      where: { id },
      data: {
        ...(parsed.data.fullName !== undefined ? { fullName: parsed.data.fullName } : {}),
        ...(parsed.data.role !== undefined ? { role: parsed.data.role } : {}),
        ...(parsed.data.isActive !== undefined ? { isActive: parsed.data.isActive } : {}),
        ...(parsed.data.zaloPhone !== undefined ? { zaloPhone: parsed.data.zaloPhone } : {}),
      },
    });

    // If deactivated, immediately kick out active session
    if (parsed.data.isActive === false) {
      await redis.del(`session:${id}`);
    }

    await writeAuditLog({
      userId: session.sub,
      username: session.username,
      action: "UPDATE_USER",
      entity: "User",
      entityId: id,
      before: { fullName: existing.fullName, role: existing.role, isActive: existing.isActive },
      after: { fullName: updated.fullName, role: updated.role, isActive: updated.isActive },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[admin/users PATCH] Error:", error);
    return NextResponse.json({ message: "Server error" }, { status: 500 });
  }
}
