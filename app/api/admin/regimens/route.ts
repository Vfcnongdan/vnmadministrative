import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/app/lib/prisma";
import { getSession, isAdminRole, isManagerRole, writeAuditLog } from "@/app/lib/auth";
import { getActiveDatasetId } from "@/app/lib/dataset";

export async function GET(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session || !isManagerRole(session.role)) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }
    const { searchParams } = new URL(request.url);
    const datasetId = searchParams.get("datasetId") || (await getActiveDatasetId());
    if (!datasetId) return NextResponse.json({ items: [], regimenCodes: [] });

    const regimenCode = searchParams.get("regimenCode") || undefined;
    const search = (searchParams.get("search") || "").trim();
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
    const pageSize = 50;

    const where = {
      datasetId,
      ...(regimenCode ? { regimenCode } : {}),
      ...(search
        ? {
            OR: [
              { stageName: { contains: search, mode: "insensitive" as const } },
              { pestTarget: { contains: search, mode: "insensitive" as const } },
              { product: { name: { contains: search, mode: "insensitive" as const } } },
            ],
          }
        : {}),
    };

    const [total, items, codes] = await Promise.all([
      prisma.regimenItem.count({ where }),
      prisma.regimenItem.findMany({
        where,
        include: { product: { select: { name: true, productGroup: true } } },
        orderBy: { rowOrder: "asc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.regimenItem.findMany({
        where: { datasetId },
        distinct: ["regimenCode"],
        select: { regimenCode: true, cropLabel: true },
        orderBy: { regimenCode: "asc" },
      }),
    ]);

    return NextResponse.json({
      datasetId,
      total,
      page,
      pageSize,
      regimenCodes: codes,
      items,
    });
  } catch (error) {
    console.error("[admin/regimens GET] Error:", error);
    return NextResponse.json({ message: "Server error" }, { status: 500 });
  }
}

const patchSchema = z.object({
  id: z.string(),
  dosage: z.number().min(0).optional(),
  applications: z.number().min(0).optional(),
  cmType: z.string().optional(),
  specialFactor: z.number().nullable().optional(),
  unitPrice: z.number().min(0).optional(),
  pestTarget: z.string().nullable().optional(),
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
    const { id, ...data } = parsed.data;
    const before = await prisma.regimenItem.findUnique({ where: { id } });
    if (!before) return NextResponse.json({ message: "Not found" }, { status: 404 });

    const updated = await prisma.regimenItem.update({
      where: { id },
      data,
    });

    await writeAuditLog({
      userId: session.sub,
      username: session.username,
      action: "UPDATE_REGIMEN_ITEM",
      entity: "RegimenItem",
      entityId: id,
      before: { dosage: before.dosage, applications: before.applications, unitPrice: before.unitPrice },
      after: { dosage: updated.dosage, applications: updated.applications, unitPrice: updated.unitPrice },
    });

    return NextResponse.json({ success: true, item: updated });
  } catch (error) {
    console.error("[admin/regimens PATCH] Error:", error);
    return NextResponse.json({ message: "Server error" }, { status: 500 });
  }
}
