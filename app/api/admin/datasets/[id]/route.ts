import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { z } from "zod";
import { prisma } from "@/app/lib/prisma";
import { bumpDatasetVersion } from "@/app/lib/redis";
import { getSession, isAdminRole, isManagerRole, writeAuditLog } from "@/app/lib/auth";
import { recalculateDataset } from "@/app/lib/sam/recalculate";

export const maxDuration = 60;

const postSchema = z.object({
  action: z.enum(["activate", "recalculate"]),
});

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session || !isManagerRole(session.role)) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }
    const { id } = await context.params;
    const { searchParams } = new URL(request.url);

    if (searchParams.get("export") === "xlsx") {
      const [dataset, provCrops, provProds] = await Promise.all([
        prisma.dataset.findUnique({ where: { id } }),
        prisma.provinceCropStat.findMany({
          where: { datasetId: id },
          include: { province: true, crop: true },
          orderBy: [{ province: { name: "asc" } }, { crop: { sortOrder: "asc" } }],
        }),
        prisma.provinceCropProductStat.findMany({
          where: { datasetId: id },
          include: { province: true, crop: true, product: true },
          orderBy: [{ province: { name: "asc" } }, { crop: { sortOrder: "asc" } }],
        }),
      ]);

      if (!dataset) {
        return NextResponse.json({ message: "Not found" }, { status: 404 });
      }

      const wb = new ExcelJS.Workbook();
      const ws1 = wb.addWorksheet("TINH_CAY");
      ws1.addRow([
        "Tỉnh mới",
        "Cây",
        "Nhóm cây",
        "DT cây trồng (ha)",
        "DT canh tác (ha)",
        "Vol (lít-kg)",
        "Val (đ)",
        ...Array.from({ length: 12 }, (_, i) => `Val T${i + 1}`),
      ]);
      for (const r of provCrops) {
        ws1.addRow([
          r.province.name,
          r.crop.label,
          r.cropGroup,
          r.cropAreaHa,
          r.cultivatedHa,
          r.vol,
          r.val,
          ...r.valM,
        ]);
      }

      const ws2 = wb.addWorksheet("TINH_CAY_SP");
      ws2.addRow([
        "Tỉnh mới",
        "Cây",
        "Nhóm cây",
        "Nhóm SP",
        "Sản phẩm",
        "Vol (lít-kg)",
        "Val (đ)",
        ...Array.from({ length: 12 }, (_, i) => `Val T${i + 1}`),
      ]);
      for (const r of provProds) {
        ws2.addRow([
          r.province.name,
          r.crop.label,
          r.cropGroup,
          r.productGroup,
          r.product.name,
          r.vol,
          r.val,
          ...r.valM,
        ]);
      }

      const buf = await wb.xlsx.writeBuffer();
      return new NextResponse(buf as ArrayBuffer, {
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="crops-map-${dataset.label}.xlsx"`,
        },
      });
    }

    const dataset = await prisma.dataset.findUnique({ where: { id } });
    if (!dataset) return NextResponse.json({ message: "Not found" }, { status: 404 });
    return NextResponse.json({ dataset });
  } catch (error) {
    console.error("[admin/datasets/[id] GET] Error:", error);
    return NextResponse.json({ message: "Server error" }, { status: 500 });
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session || !isAdminRole(session.role)) {
      return NextResponse.json({ message: "Forbidden" }, { status: 403 });
    }

    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = postSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ message: "Invalid action" }, { status: 400 });
    }

    const dataset = await prisma.dataset.findUnique({ where: { id } });
    if (!dataset) {
      return NextResponse.json({ message: "Dataset not found" }, { status: 404 });
    }

    if (parsed.data.action === "recalculate") {
      const beforeTotals = dataset.totals;
      const afterTotals = await recalculateDataset(id);
      if (dataset.status === "ACTIVE") {
        await bumpDatasetVersion();
      }
      await writeAuditLog({
        userId: session.sub,
        username: session.username,
        action: "RECALCULATE_DATASET",
        entity: "Dataset",
        entityId: id,
        before: beforeTotals,
        after: afterTotals,
      });
      return NextResponse.json({
        success: true,
        before: beforeTotals,
        after: afterTotals,
      });
    }

    if (parsed.data.action === "activate") {
      if (dataset.status === "DRAFT") {
        return NextResponse.json(
          { message: "Cần chạy Tính lại (Recalculate) trước khi kích hoạt bản nháp." },
          { status: 400 }
        );
      }

      const prevActive = await prisma.dataset.findFirst({
        where: { status: "ACTIVE" },
        select: { id: true, label: true },
      });

      await prisma.$transaction([
        prisma.dataset.updateMany({
          where: { status: "ACTIVE" },
          data: { status: "ARCHIVED" },
        }),
        prisma.dataset.update({
          where: { id },
          data: { status: "ACTIVE" },
        }),
        prisma.setting.upsert({
          where: { key: "active_dataset_id" },
          create: { key: "active_dataset_id", value: id },
          update: { value: id },
        }),
      ]);

      const nextVer = await bumpDatasetVersion();
      await writeAuditLog({
        userId: session.sub,
        username: session.username,
        action: "ACTIVATE_DATASET",
        entity: "Dataset",
        entityId: id,
        before: prevActive,
        after: { id: dataset.id, label: dataset.label, cacheVersion: nextVer },
      });

      return NextResponse.json({ success: true, cacheVersion: nextVer });
    }

    return NextResponse.json({ message: "Unsupported action" }, { status: 400 });
  } catch (error) {
    console.error("[admin/datasets/[id] POST] Error:", error);
    return NextResponse.json({ message: "Server error" }, { status: 500 });
  }
}
