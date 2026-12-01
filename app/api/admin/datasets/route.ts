import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/app/lib/prisma";
import { getSession, isAdminRole, isManagerRole, writeAuditLog } from "@/app/lib/auth";
import { getActiveDatasetId } from "@/app/lib/dataset";

export const maxDuration = 60;

export async function GET() {
  try {
    const session = await getSession();
    if (!session || !isManagerRole(session.role)) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }
    const datasets = await prisma.dataset.findMany({
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json({ datasets });
  } catch (error) {
    console.error("[admin/datasets GET] Error:", error);
    return NextResponse.json({ message: "Server error" }, { status: 500 });
  }
}

const cloneSchema = z.object({
  action: z.literal("clone"),
  label: z.string().trim().min(1).max(120),
  sourceDatasetId: z.string().optional(),
});

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session || !isAdminRole(session.role)) {
      return NextResponse.json({ message: "Forbidden" }, { status: 403 });
    }

    const body = await request.json().catch(() => null);
    const parsed = cloneSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ message: "Dữ liệu không hợp lệ" }, { status: 400 });
    }

    const srcId = parsed.data.sourceDatasetId || (await getActiveDatasetId());
    if (!srcId) {
      return NextResponse.json({ message: "Không tìm thấy dataset nguồn" }, { status: 404 });
    }

    const src = await prisma.dataset.findUnique({ where: { id: srcId } });
    if (!src) {
      return NextResponse.json({ message: "Dataset nguồn không tồn tại" }, { status: 404 });
    }

    const draft = await prisma.dataset.create({
      data: {
        label: parsed.data.label,
        sourceFile: `Clone từ ${src.label}`,
        status: "DRAFT",
        totals: src.totals ?? undefined,
        createdBy: session.username,
      },
    });

    // Clone inputs in parallel
    const [params, prices, profiles, schedules, regimens, areas] = await Promise.all([
      prisma.samParam.findMany({ where: { datasetId: srcId } }),
      prisma.productPrice.findMany({ where: { datasetId: srcId } }),
      prisma.seasonProfile.findMany({ where: { datasetId: srcId } }),
      prisma.plantingSchedule.findMany({ where: { datasetId: srcId } }),
      prisma.regimenItem.findMany({ where: { datasetId: srcId } }),
      prisma.landArea.findMany({ where: { datasetId: srcId } }),
    ]);

    const batch = async <T>(arr: T[], size: number, fn: (c: T[]) => Promise<unknown>) => {
      for (let i = 0; i < arr.length; i += size) await fn(arr.slice(i, i + size));
    };

    await prisma.samParam.createMany({
      data: params.map(({ id: _id, datasetId: _d, ...rest }) => {
        void _id; void _d;
        return { datasetId: draft.id, ...rest };
      }),
    });
    await prisma.productPrice.createMany({
      data: prices.map(({ id: _id, datasetId: _d, ...rest }) => {
        void _id; void _d;
        return { datasetId: draft.id, ...rest };
      }),
    });
    await prisma.seasonProfile.createMany({
      data: profiles.map(({ id: _id, datasetId: _d, ...rest }) => {
        void _id; void _d;
        return { datasetId: draft.id, ...rest };
      }),
    });
    await prisma.plantingSchedule.createMany({
      data: schedules.map(({ id: _id, datasetId: _d, ...rest }) => {
        void _id; void _d;
        return { datasetId: draft.id, ...rest };
      }),
    });
    await batch(regimens, 1000, (chunk) =>
      prisma.regimenItem.createMany({
        data: chunk.map(({ id: _id, datasetId: _d, ...rest }) => {
          void _id; void _d;
          return { datasetId: draft.id, ...rest };
        }),
      })
    );
    await batch(areas, 2000, (chunk) =>
      prisma.landArea.createMany({
        data: chunk.map(({ id: _id, datasetId: _d, ...rest }) => {
          void _id; void _d;
          return { datasetId: draft.id, ...rest };
        }),
      })
    );

    await writeAuditLog({
      userId: session.sub,
      username: session.username,
      action: "CLONE_DATASET",
      entity: "Dataset",
      entityId: draft.id,
      after: { label: draft.label, clonedFrom: srcId },
    });

    return NextResponse.json({ success: true, dataset: draft });
  } catch (error) {
    console.error("[admin/datasets POST] Error:", error);
    return NextResponse.json({ message: "Server error" }, { status: 500 });
  }
}
