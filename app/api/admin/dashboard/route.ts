import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import { getSession, isManagerRole } from "@/app/lib/auth";
import { getActiveDatasetId, sumMonthlyArrays } from "@/app/lib/dataset";

export async function GET() {
  try {
    const session = await getSession();
    if (!session || !isManagerRole(session.role)) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const datasetId = await getActiveDatasetId();
    if (!datasetId) {
      return NextResponse.json({ activeDataset: null });
    }

    const [
      activeDataset,
      prevDataset,
      provCrops,
      provProds,
      unmatchedCrosswalks,
      agentCount,
      userCount,
      recentAudits,
    ] = await Promise.all([
      prisma.dataset.findUnique({ where: { id: datasetId } }),
      prisma.dataset.findFirst({
        where: { id: { not: datasetId }, status: { in: ["ARCHIVED", "VALIDATED"] } },
        orderBy: { createdAt: "desc" },
        select: { id: true, label: true, totals: true, createdAt: true },
      }),
      prisma.provinceCropStat.findMany({
        where: { datasetId },
        include: { crop: true },
      }),
      prisma.provinceCropProductStat.findMany({
        where: { datasetId },
        select: { productGroup: true, vol: true, val: true },
      }),
      prisma.wardCrosswalk.count({ where: { method: "UNMATCHED" } }),
      prisma.agent.count(),
      prisma.user.count(),
      prisma.auditLog.findMany({
        orderBy: { createdAt: "desc" },
        take: 15,
      }),
    ]);

    // Group by cropGroup
    const byCropGroup = new Map<
      string,
      { cropGroup: string; cropAreaHa: number; cultivatedHa: number; vol: number; val: number }
    >();
    // Group by crop
    const byCrop = new Map<
      string,
      {
        cropId: string;
        label: string;
        cropGroup: string;
        sortOrder: number;
        cropAreaHa: number;
        cultivatedHa: number;
        vol: number;
        val: number;
      }
    >();

    for (const r of provCrops) {
      const g = byCropGroup.get(r.cropGroup) || {
        cropGroup: r.cropGroup,
        cropAreaHa: 0,
        cultivatedHa: 0,
        vol: 0,
        val: 0,
      };
      g.cropAreaHa += r.cropAreaHa;
      g.cultivatedHa += r.cultivatedHa;
      g.vol += r.vol;
      g.val += r.val;
      byCropGroup.set(r.cropGroup, g);

      const c = byCrop.get(r.cropId) || {
        cropId: r.cropId,
        label: r.crop.label,
        cropGroup: r.cropGroup,
        sortOrder: r.crop.sortOrder,
        cropAreaHa: 0,
        cultivatedHa: 0,
        vol: 0,
        val: 0,
      };
      c.cropAreaHa += r.cropAreaHa;
      c.cultivatedHa += r.cultivatedHa;
      c.vol += r.vol;
      c.val += r.val;
      byCrop.set(r.cropId, c);
    }

    // Group by productGroup
    const byProductGroup = new Map<string, { productGroup: string; vol: number; val: number }>();
    for (const p of provProds) {
      const pg = byProductGroup.get(p.productGroup) || {
        productGroup: p.productGroup,
        vol: 0,
        val: 0,
      };
      pg.vol += p.vol;
      pg.val += p.val;
      byProductGroup.set(p.productGroup, pg);
    }

    const totalArea = provCrops.reduce((s, r) => s + r.cropAreaHa, 0);
    const totalCultivated = provCrops.reduce((s, r) => s + r.cultivatedHa, 0);
    const totalVol = provCrops.reduce((s, r) => s + r.vol, 0);
    const totalVal = provCrops.reduce((s, r) => s + r.val, 0);

    return NextResponse.json({
      activeDataset,
      prevDataset,
      kpis: {
        cropAreaHa: totalArea,
        cultivatedHa: totalCultivated,
        vol: totalVol,
        val: totalVal,
        agentCount,
        userCount,
        unmatchedCrosswalks,
      },
      monthly: {
        volM: sumMonthlyArrays(provCrops.map((r) => r.volM)),
        valM: sumMonthlyArrays(provCrops.map((r) => r.valM)),
      },
      cropGroups: Array.from(byCropGroup.values()).sort((a, b) => b.val - a.val),
      productGroups: Array.from(byProductGroup.values()).sort((a, b) => b.val - a.val),
      crops: Array.from(byCrop.values())
        .map((c) => ({
          ...c,
          valPerHaMillion: c.cropAreaHa > 0 ? c.val / c.cropAreaHa / 1e6 : 0,
        }))
        .sort((a, b) => a.sortOrder - b.sortOrder),
      recentAudits,
    });
  } catch (error) {
    console.error("[admin/dashboard] Error:", error);
    return NextResponse.json({ message: "Server error" }, { status: 500 });
  }
}
