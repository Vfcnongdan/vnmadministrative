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
    if (!datasetId) return NextResponse.json({ total: 0, items: [] });

    const provinceCode = searchParams.get("provinceCode") || undefined;
    const cropId = searchParams.get("cropId") || undefined;
    const search = (searchParams.get("search") || "").trim();
    const unmappedOnly = searchParams.get("unmappedOnly") === "1";
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
    const pageSize = 50;

    const where = {
      datasetId,
      ...(provinceCode ? { provinceCode } : {}),
      ...(cropId ? { cropId } : {}),
      ...(unmappedOnly ? { wardCode: null } : {}),
      ...(search
        ? {
            OR: [
              { srcWard: { contains: search, mode: "insensitive" as const } },
              { oldWard: { contains: search, mode: "insensitive" as const } },
              { oldDistrict: { contains: search, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };

    const [total, items, provinces, crops] = await Promise.all([
      prisma.landArea.count({ where }),
      prisma.landArea.findMany({
        where,
        include: {
          province: { select: { name: true } },
          ward: { select: { name: true } },
          crop: { select: { label: true } },
        },
        orderBy: { wardCropId: "asc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.province.findMany({ orderBy: { name: "asc" }, select: { code: true, name: true } }),
      prisma.crop.findMany({ orderBy: { sortOrder: "asc" }, select: { id: true, label: true } }),
    ]);

    return NextResponse.json({ datasetId, total, page, pageSize, items, provinces, crops });
  } catch (error) {
    console.error("[admin/areas GET] Error:", error);
    return NextResponse.json({ message: "Server error" }, { status: 500 });
  }
}

const patchSchema = z.object({
  id: z.string(),
  cropAreaHa: z.number().min(0).optional(),
  seasons: z.number().min(0).optional(),
  cultivatedHa: z.number().min(0).optional(),
  base1: z.number().min(0).optional(),
  base2: z.number().min(0).optional(),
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
    const before = await prisma.landArea.findUnique({ where: { id } });
    if (!before) return NextResponse.json({ message: "Not found" }, { status: 404 });

    const updated = await prisma.landArea.update({
      where: { id },
      data,
    });

    await writeAuditLog({
      userId: session.sub,
      username: session.username,
      action: "UPDATE_LAND_AREA",
      entity: "LandArea",
      entityId: id,
      before: { cropAreaHa: before.cropAreaHa, cultivatedHa: before.cultivatedHa },
      after: { cropAreaHa: updated.cropAreaHa, cultivatedHa: updated.cultivatedHa },
    });

    return NextResponse.json({ success: true, item: updated });
  } catch (error) {
    console.error("[admin/areas PATCH] Error:", error);
    return NextResponse.json({ message: "Server error" }, { status: 500 });
  }
}
