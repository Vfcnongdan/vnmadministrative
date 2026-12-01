import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/app/lib/prisma";
import { getSession, isAdminRole, isManagerRole, writeAuditLog } from "@/app/lib/auth";

export async function GET(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session || !isManagerRole(session.role)) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }
    const { searchParams } = new URL(request.url);
    const search = (searchParams.get("search") || "").trim();
    const provinceCode = searchParams.get("provinceCode") || undefined;
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
    const pageSize = 50;

    const where = {
      ...(provinceCode ? { provinceCode } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: "insensitive" as const } },
              { customerCode: { contains: search, mode: "insensitive" as const } },
              { salesPerson: { contains: search, mode: "insensitive" as const } },
              { region: { contains: search, mode: "insensitive" as const } },
              { phone: { contains: search, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };

    const [total, items, provinces] = await Promise.all([
      prisma.agent.count({ where }),
      prisma.agent.findMany({
        where,
        include: {
          province: { select: { name: true } },
          ward: { select: { name: true } },
        },
        orderBy: { name: "asc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.province.findMany({ orderBy: { name: "asc" }, select: { code: true, name: true } }),
    ]);

    return NextResponse.json({ total, page, pageSize, items, provinces });
  } catch (error) {
    console.error("[admin/agents GET] Error:", error);
    return NextResponse.json({ message: "Server error" }, { status: 500 });
  }
}

const createSchema = z.object({
  customerCode: z.string().trim().min(1),
  name: z.string().trim().min(1),
  phone: z.string().trim().optional().nullable(),
  address: z.string().trim().optional().nullable(),
  region: z.string().trim().optional().nullable(),
  salesPerson: z.string().trim().optional().nullable(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  provinceCode: z.string().optional().nullable(),
  wardCode: z.string().optional().nullable(),
});

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session || !isAdminRole(session.role)) {
      return NextResponse.json({ message: "Forbidden" }, { status: 403 });
    }
    const body = await request.json().catch(() => null);
    const parsed = createSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ message: "Dữ liệu đại lý không hợp lệ" }, { status: 400 });
    }
    const created = await prisma.agent.create({
      data: {
        ...parsed.data,
        matchMethod: parsed.data.wardCode ? "MANUAL" : "UNMATCHED",
      },
    });
    await writeAuditLog({
      userId: session.sub,
      username: session.username,
      action: "CREATE_AGENT",
      entity: "Agent",
      entityId: created.id,
      after: { customerCode: created.customerCode, name: created.name },
    });
    return NextResponse.json({ success: true, item: created });
  } catch (error) {
    console.error("[admin/agents POST] Error:", error);
    return NextResponse.json({ message: "Server error" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session || !isAdminRole(session.role)) {
      return NextResponse.json({ message: "Forbidden" }, { status: 403 });
    }
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) return NextResponse.json({ message: "Missing id" }, { status: 400 });

    const before = await prisma.agent.findUnique({ where: { id } });
    if (!before) return NextResponse.json({ message: "Not found" }, { status: 404 });
    await prisma.agent.delete({ where: { id } });

    await writeAuditLog({
      userId: session.sub,
      username: session.username,
      action: "DELETE_AGENT",
      entity: "Agent",
      entityId: id,
      before: { customerCode: before.customerCode, name: before.name },
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[admin/agents DELETE] Error:", error);
    return NextResponse.json({ message: "Server error" }, { status: 500 });
  }
}
