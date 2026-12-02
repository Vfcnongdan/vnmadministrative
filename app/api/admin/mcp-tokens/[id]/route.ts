import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import { getSession, isAdminRole, writeAuditLog } from "@/app/lib/auth";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }
  if (!isAdminRole(session.role)) {
    return NextResponse.json({ message: "Chỉ ADMIN mới có quyền thu hồi MCP Token" }, { status: 403 });
  }

  const { id } = await context.params;
  const existing = await prisma.mcpToken.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ message: "Không tìm thấy token" }, { status: 404 });
  }

  const permanent = new URL(request.url).searchParams.get("permanent") === "1";

  if (permanent) {
    await prisma.mcpToken.delete({ where: { id } });
    await writeAuditLog({
      userId: session.sub,
      username: session.username,
      action: "MCP_TOKEN_DELETE",
      entity: "McpToken",
      entityId: id,
      before: { name: existing.name, tokenPrefix: existing.tokenPrefix },
    });
    return NextResponse.json({ success: true, deleted: true });
  }

  const updated = await prisma.mcpToken.update({
    where: { id },
    data: { revokedAt: new Date() },
    select: {
      id: true,
      name: true,
      tokenPrefix: true,
      revokedAt: true,
    },
  });

  await writeAuditLog({
    userId: session.sub,
    username: session.username,
    action: "MCP_TOKEN_REVOKE",
    entity: "McpToken",
    entityId: id,
    before: { name: existing.name, revokedAt: existing.revokedAt },
    after: { revokedAt: updated.revokedAt },
  });

  return NextResponse.json({ success: true, token: updated });
}
