import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/app/lib/prisma";
import { getSession, isAdminRole, sha256Hex, writeAuditLog } from "@/app/lib/auth";

const createTokenSchema = z.object({
  name: z.string().trim().min(1, "Tên token không được để trống").max(80),
  scope: z.enum(["read", "read_write"]).default("read"),
  expiresInDays: z.number().int().min(1).max(3650).nullable().optional(),
});

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }
  if (!isAdminRole(session.role)) {
    return NextResponse.json({ message: "Chỉ ADMIN mới có quyền quản lý MCP Token" }, { status: 403 });
  }

  const tokens = await prisma.mcpToken.findMany({
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      name: true,
      tokenPrefix: true,
      scope: true,
      lastUsedAt: true,
      expiresAt: true,
      revokedAt: true,
      createdAt: true,
      createdBy: {
        select: { id: true, username: true, fullName: true },
      },
    },
  });

  return NextResponse.json({ success: true, tokens });
}

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }
  if (!isAdminRole(session.role)) {
    return NextResponse.json({ message: "Chỉ ADMIN mới có quyền tạo MCP Token" }, { status: 403 });
  }

  try {
    const json = await request.json();
    const parsed = createTokenSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { message: parsed.error.issues[0]?.message || "Dữ liệu không hợp lệ" },
        { status: 400 }
      );
    }

    const { name, scope, expiresInDays } = parsed.data;
    const rawToken = `vfc_mcp_${crypto.randomBytes(32).toString("hex")}`;
    const tokenHash = sha256Hex(rawToken);
    const tokenPrefix = `${rawToken.slice(0, 14)}...${rawToken.slice(-4)}`;
    const expiresAt =
      expiresInDays && expiresInDays > 0
        ? new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000)
        : null;

    const created = await prisma.mcpToken.create({
      data: {
        name,
        tokenPrefix,
        tokenHash,
        scope,
        expiresAt,
        createdById: session.sub,
      },
      select: {
        id: true,
        name: true,
        tokenPrefix: true,
        scope: true,
        lastUsedAt: true,
        expiresAt: true,
        revokedAt: true,
        createdAt: true,
        createdBy: {
          select: { id: true, username: true, fullName: true },
        },
      },
    });

    await writeAuditLog({
      userId: session.sub,
      username: session.username,
      action: "MCP_TOKEN_CREATE",
      entity: "McpToken",
      entityId: created.id,
      after: { name, scope, tokenPrefix, expiresAt },
    });

    return NextResponse.json({
      success: true,
      token: rawToken,
      record: created,
    });
  } catch (err) {
    console.error("[mcp-tokens POST]", err);
    return NextResponse.json({ message: "Lỗi tạo MCP token" }, { status: 500 });
  }
}
