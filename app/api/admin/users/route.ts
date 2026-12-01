import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/app/lib/prisma";
import {
  getSession,
  hashPassword,
  isAdminRole,
  isManagerRole,
  writeAuditLog,
} from "@/app/lib/auth";

const createUserSchema = z.object({
  username: z.string().trim().min(2).max(64),
  fullName: z.string().trim().min(1).max(120),
  role: z.enum(["ADMIN", "BGD", "KD", "MAR", "CT", "BRANDING"]),
  password: z.string().min(6),
  zaloPhone: z.string().trim().optional().nullable(),
});

export async function GET() {
  try {
    const session = await getSession();
    if (!session || !isManagerRole(session.role)) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const [users, watchlist] = await Promise.all([
      prisma.user.findMany({
        orderBy: [{ role: "asc" }, { username: "asc" }],
        include: { location: true },
      }),
      prisma.trackingWatchlist.findMany({
        where: { adminUserId: session.sub },
        select: { trackedUserId: true },
      }),
    ]);

    const watchedSet = new Set(watchlist.map((w) => w.trackedUserId));

    return NextResponse.json({
      success: true,
      users: users.map((u) => ({
        id: u.id,
        username: u.username,
        name: u.fullName || u.username,
        fullName: u.fullName || u.username,
        role: u.role,
        legacyRole: u.legacyRole,
        isActive: u.isActive,
        passwordAlgo: u.passwordAlgo,
        mustChangePassword: u.mustChangePassword,
        loginCount: u.loginCount,
        zaloPhone: u.zaloPhone,
        lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
        isWatched: watchedSet.has(u.id),
        lat: u.location?.lat ?? undefined,
        lng: u.location?.lng ?? undefined,
        lastUpdate: u.location?.clientTs.toISOString() ?? undefined,
      })),
    });
  } catch (error) {
    console.error("[admin/users GET] Error:", error);
    return NextResponse.json({ message: "Server error" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session || !isAdminRole(session.role)) {
      return NextResponse.json({ message: "Forbidden" }, { status: 403 });
    }

    const body = await request.json().catch(() => null);
    const parsed = createUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { message: parsed.error.issues[0]?.message || "Dữ liệu không hợp lệ" },
        { status: 400 }
      );
    }

    const usernameLower = parsed.data.username.toLowerCase();
    const exists = await prisma.user.findUnique({ where: { usernameLower } });
    if (exists) {
      return NextResponse.json(
        { message: "Tên đăng nhập đã tồn tại" },
        { status: 409 }
      );
    }

    const passwordHash = await hashPassword(parsed.data.password);
    const created = await prisma.user.create({
      data: {
        username: parsed.data.username,
        usernameLower,
        fullName: parsed.data.fullName,
        role: parsed.data.role,
        passwordHash,
        passwordAlgo: "bcrypt",
        mustChangePassword: true,
        isActive: true,
        zaloPhone: parsed.data.zaloPhone || null,
      },
    });

    await writeAuditLog({
      userId: session.sub,
      username: session.username,
      action: "CREATE_USER",
      entity: "User",
      entityId: created.id,
      after: { username: created.username, role: created.role, fullName: created.fullName },
    });

    return NextResponse.json({
      success: true,
      user: {
        id: created.id,
        username: created.username,
        fullName: created.fullName,
        role: created.role,
        isActive: created.isActive,
      },
    });
  } catch (error) {
    console.error("[admin/users POST] Error:", error);
    return NextResponse.json({ message: "Server error" }, { status: 500 });
  }
}
