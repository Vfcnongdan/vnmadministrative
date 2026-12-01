import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import { getCachedMapData, pickMonthValue } from "@/app/lib/dataset";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const cropId = searchParams.get("cropId") || "";
    const cropGroup = searchParams.get("cropGroup") || "";
    const productGroup = searchParams.get("productGroup") || "";
    const productId = searchParams.get("productId") || "";
    const month = Math.max(0, Math.min(12, parseInt(searchParams.get("month") || "0", 10) || 0));

    const cacheKey = `summary:${cropId}:${cropGroup}:${productGroup}:${productId}:${month}`;

    const { data, version } = await getCachedMapData(cacheKey, async (datasetId) => {
      const [provinces, agentCounts] = await Promise.all([
        prisma.province.findMany({ orderBy: { name: "asc" } }),
        prisma.agent.groupBy({
          by: ["provinceCode"],
          where: { provinceCode: { not: null } },
          _count: { _all: true },
        }),
      ]);

      const agentByProv = new Map<string, number>();
      for (const a of agentCounts) {
        if (a.provinceCode) agentByProv.set(a.provinceCode, a._count._all);
      }

      const agg = new Map<
        string,
        {
          cropAreaHa: number;
          cultivatedHa: number;
          vol: number;
          val: number;
          wardCount: number;
          volM: number[];
          valM: number[];
        }
      >();

      const getBucket = (code: string) => {
        let b = agg.get(code);
        if (!b) {
          b = {
            cropAreaHa: 0,
            cultivatedHa: 0,
            vol: 0,
            val: 0,
            wardCount: 0,
            volM: new Array(12).fill(0),
            valM: new Array(12).fill(0),
          };
          agg.set(code, b);
        }
        return b;
      };

      // If filtering by productId or productGroup, aggregate from province_crop_product_stats
      if (productId || productGroup) {
        const rows = await prisma.provinceCropProductStat.findMany({
          where: {
            datasetId,
            ...(cropId ? { cropId } : {}),
            ...(cropGroup ? { cropGroup } : {}),
            ...(productId ? { productId } : {}),
            ...(productGroup ? { productGroup } : {}),
          },
        });
        for (const r of rows) {
          const b = getBucket(r.provinceCode);
          b.vol += pickMonthValue(r.vol, r.volM, month);
          b.val += pickMonthValue(r.val, r.valM, month);
          for (let m = 0; m < 12; m++) {
            b.volM[m] += r.volM[m] ?? 0;
            b.valM[m] += r.valM[m] ?? 0;
          }
        }
        // Still fetch area for matching crop/cropGroup so area KPI isn't 0
        const areaRows = await prisma.provinceCropStat.findMany({
          where: {
            datasetId,
            ...(cropId ? { cropId } : {}),
            ...(cropGroup ? { cropGroup } : {}),
          },
          select: { provinceCode: true, cropAreaHa: true, cultivatedHa: true, wardCount: true },
        });
        for (const a of areaRows) {
          const b = getBucket(a.provinceCode);
          if (b.vol > 0 || b.val > 0) {
            b.cropAreaHa += a.cropAreaHa;
            b.cultivatedHa += a.cultivatedHa;
            b.wardCount = Math.max(b.wardCount, a.wardCount);
          }
        }
      } else {
        const rows = await prisma.provinceCropStat.findMany({
          where: {
            datasetId,
            ...(cropId ? { cropId } : {}),
            ...(cropGroup ? { cropGroup } : {}),
          },
        });
        for (const r of rows) {
          const b = getBucket(r.provinceCode);
          b.cropAreaHa += r.cropAreaHa;
          b.cultivatedHa += r.cultivatedHa;
          b.vol += pickMonthValue(r.vol, r.volM, month);
          b.val += pickMonthValue(r.val, r.valM, month);
          b.wardCount = Math.max(b.wardCount, r.wardCount);
          for (let m = 0; m < 12; m++) {
            b.volM[m] += r.volM[m] ?? 0;
            b.valM[m] += r.valM[m] ?? 0;
          }
        }
      }

      const nationalVolM = new Array<number>(12).fill(0);
      const nationalValM = new Array<number>(12).fill(0);
      let nationalArea = 0;
      let nationalCultivated = 0;
      let nationalVol = 0;
      let nationalVal = 0;

      const items = provinces.map((p) => {
        const b = agg.get(p.code);
        const cropAreaHa = b?.cropAreaHa ?? 0;
        const cultivatedHa = b?.cultivatedHa ?? 0;
        const vol = b?.vol ?? 0;
        const val = b?.val ?? 0;
        nationalArea += cropAreaHa;
        nationalCultivated += cultivatedHa;
        nationalVol += vol;
        nationalVal += val;
        if (b) {
          for (let m = 0; m < 12; m++) {
            nationalVolM[m] += b.volM[m];
            nationalValM[m] += b.valM[m];
          }
        }
        return {
          code: p.code,
          name: p.name,
          cropAreaHa,
          cultivatedHa,
          vol,
          val,
          valPerHa: cropAreaHa > 0 ? val / cropAreaHa : 0,
          wardCount: b?.wardCount ?? 0,
          agentCount: agentByProv.get(p.code) ?? 0,
        };
      });

      return {
        month,
        isProductFiltered: Boolean(productId || productGroup),
        totals: {
          cropAreaHa: nationalArea,
          cultivatedHa: nationalCultivated,
          vol: nationalVol,
          val: nationalVal,
          volM: nationalVolM,
          valM: nationalValM,
        },
        provinces: items,
      };
    });

    return NextResponse.json(data, {
      headers: { ETag: `"summary-${version}"` },
    });
  } catch (error) {
    if (error instanceof Error && error.message === "NO_ACTIVE_DATASET") {
      return NextResponse.json({ message: "Chưa có dataset nào được kích hoạt" }, { status: 404 });
    }
    console.error("[api/map/summary] Error:", error);
    return NextResponse.json({ message: "Server error" }, { status: 500 });
  }
}
