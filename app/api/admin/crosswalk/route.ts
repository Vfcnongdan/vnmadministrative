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
    const method = searchParams.get("method") || "UNMATCHED";
    const provinceCode = searchParams.get("provinceCode") || undefined;

    const [items, provinces, wards] = await Promise.all([
      prisma.wardCrosswalk.findMany({
        where: {
          ...(method !== "ALL" ? { method } : {}),
          ...(provinceCode ? { provinceCode } : {}),
        },
        include: {
          province: { select: { name: true } },
          ward: { select: { code: true, name: true } },
        },
        orderBy: [{ srcProvince: "asc" }, { srcWard: "asc" }],
        take: 200,
      }),
      prisma.province.findMany({ orderBy: { name: "asc" }, select: { code: true, name: true } }),
      provinceCode
        ? prisma.ward.findMany({
            where: { provinceCode },
            orderBy: { name: "asc" },
            select: { code: true, name: true },
          })
        : Promise.resolve([]),
    ]);

    return NextResponse.json({ items, provinces, wards });
  } catch (error) {
    console.error("[admin/crosswalk GET] Error:", error);
    return NextResponse.json({ message: "Server error" }, { status: 500 });
  }
}

const patchSchema = z.object({
  id: z.string(),
  wardCode: z.string().nullable(),
  note: z.string().optional().nullable(),
});

export async function PATCH(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session || !isAdminRole(session.role)) {
      return NextResponse.json({ message: "Forbidden" }, { status: 403 });
    }
    const body = await request.json().catch(() => null);
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ message: "Invalid payload" }, { status: 400 });
    }

    const cw = await prisma.wardCrosswalk.findUnique({ where: { id: parsed.data.id } });
    if (!cw) return NextResponse.json({ message: "Not found" }, { status: 404 });

    let provinceCode = cw.provinceCode;
    if (parsed.data.wardCode) {
      const w = await prisma.ward.findUnique({ where: { code: parsed.data.wardCode } });
      if (!w) return NextResponse.json({ message: "Ward not found" }, { status: 404 });
      provinceCode = w.provinceCode;
    }

    const updated = await prisma.wardCrosswalk.update({
      where: { id: cw.id },
      data: {
        wardCode: parsed.data.wardCode,
        provinceCode,
        method: parsed.data.wardCode ? "MANUAL" : "UNMATCHED",
        note: parsed.data.note ?? null,
      },
    });

    // Propagate wardCode to matching LandArea rows
    if (parsed.data.wardCode) {
      await prisma.landArea.updateMany({
        where: { srcProvince: cw.srcProvince, srcWard: cw.srcWard },
        data: { wardCode: parsed.data.wardCode },
      });
    }

    await writeAuditLog({
      userId: session.sub,
      username: session.username,
      action: "UPDATE_CROSSWALK",
      entity: "WardCrosswalk",
      entityId: cw.id,
      before: { wardCode: cw.wardCode, method: cw.method },
      after: { wardCode: updated.wardCode, method: updated.method },
    });

    return NextResponse.json({ success: true, item: updated });
  } catch (error) {
    console.error("[admin/crosswalk PATCH] Error:", error);
    return NextResponse.json({ message: "Server error" }, { status: 500 });
  }
}
