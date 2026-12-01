import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import { getCachedMapData, pickMonthValue, sumMonthlyArrays } from "@/app/lib/dataset";

function matchRegimenKey(
  item: {
    regimenCode: string;
    applyChung: boolean;
    applyXuan: boolean;
    applyMua: boolean;
    applySrTo: boolean;
  },
  regimenKey: string
): boolean {
  const [code, part] = regimenKey.split("|");
  if (item.regimenCode !== code) return false;
  if (part === "Chung") return item.applyChung;
  if (part === "Xuân") return item.applyXuan;
  if (part === "Mùa") return item.applyMua;
  if (part === "TO") return item.applySrTo;
  return false;
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await context.params;
    const { searchParams } = new URL(request.url);
    const month = Math.max(0, Math.min(12, parseInt(searchParams.get("month") || "0", 10) || 0));
    const cropId = searchParams.get("cropId") || "";

    const cacheKey = `province:${code}:${month}:${cropId}`;

    const { data, version } = await getCachedMapData(cacheKey, async (datasetId) => {
      const province = await prisma.province.findUnique({ where: { code } });
      if (!province) return null;

      const [
        provCrops,
        provProducts,
        wardStats,
        wards,
        wardAgents,
        provBases,
        regimenItems,
        productPrices,
      ] = await Promise.all([
        prisma.provinceCropStat.findMany({
          where: { datasetId, provinceCode: code },
          include: { crop: true },
          orderBy: { crop: { sortOrder: "asc" } },
        }),
        prisma.provinceCropProductStat.findMany({
          where: { datasetId, provinceCode: code },
          include: { product: true },
        }),
        prisma.wardCropStat.findMany({
          where: {
            datasetId,
            provinceCode: code,
            ...(cropId ? { cropId } : {}),
          },
        }),
        prisma.ward.findMany({
          where: { provinceCode: code },
          select: { code: true, name: true },
        }),
        prisma.agent.groupBy({
          by: ["wardCode"],
          where: { provinceCode: code },
          _count: { _all: true },
        }),
        prisma.wardRegimenBase.groupBy({
          by: ["cropId", "regimenKey"],
          where: { datasetId, provinceCode: code },
          _sum: { tpBaseHa: true },
        }),
        prisma.regimenItem.findMany({
          where: { datasetId },
          include: { product: true },
          orderBy: { rowOrder: "asc" },
        }),
        prisma.productPrice.findMany({
          where: { datasetId },
          select: { productId: true, activePrice: true },
        }),
      ]);

      const priceByProd = new Map(productPrices.map((p) => [p.productId, p.activePrice]));
      const wardNameByCode = new Map(wards.map((w) => [w.code, w.name]));
      const agentCountByWard = new Map<string, number>();
      let totalAgents = 0;
      for (const a of wardAgents) {
        totalAgents += a._count._all;
        if (a.wardCode) agentCountByWard.set(a.wardCode, a._count._all);
      }

      // Group bases by cropId
      const basesByCrop = new Map<string, { regimenKey: string; tpBaseHa: number }[]>();
      for (const b of provBases) {
        const arr = basesByCrop.get(b.cropId) || [];
        arr.push({ regimenKey: b.regimenKey, tpBaseHa: b._sum.tpBaseHa ?? 0 });
        basesByCrop.set(b.cropId, arr);
      }

      // Group product stats by cropId and overall productGroup breakdown
      const productsByCrop = new Map<string, typeof provProducts>();
      const pgBreakdown = new Map<string, { vol: number; val: number }>();
      for (const pp of provProducts) {
        const arr = productsByCrop.get(pp.cropId) || [];
        arr.push(pp);
        productsByCrop.set(pp.cropId, arr);

        const pg = pgBreakdown.get(pp.productGroup) || { vol: 0, val: 0 };
        pg.vol += pickMonthValue(pp.vol, pp.volM, month);
        pg.val += pickMonthValue(pp.val, pp.valM, month);
        pgBreakdown.set(pp.productGroup, pg);
      }

      // Build crops with stages (computed from regimen_items × province bases) + monthly products
      const crops = provCrops.map((pc) => {
        const bases = basesByCrop.get(pc.cropId) || [];
        const stageMap = new Map<
          string,
          {
            stageCode: string;
            stageName: string;
            pests: Set<string>;
            medicines: Map<
              string,
              {
                productId: string;
                name: string;
                productGroup: string;
                packaging: string | null;
                imageUrl: string | null;
                price: number;
                pest: string | null;
                treatmentMethod: string | null;
                dosage: number;
                applications: number;
                nss: string | null;
                vol: number;
                val: number;
              }
            >;
          }
        >();

        for (const base of bases) {
          if (base.tpBaseHa <= 0) continue;
          for (const item of regimenItems) {
            if (!matchRegimenKey(item, base.regimenKey)) continue;
            const vol = base.tpBaseHa * item.volPerHa;
            const val = base.tpBaseHa * item.valPerHa;
            if (vol <= 0 && val <= 0) continue;

            const sKey = `${item.stageCode}|${item.stageName}`;
            let st = stageMap.get(sKey);
            if (!st) {
              st = {
                stageCode: item.stageCode,
                stageName: item.stageName,
                pests: new Set(),
                medicines: new Map(),
              };
              stageMap.set(sKey, st);
            }
            if (item.pestTarget) st.pests.add(item.pestTarget);

            const mKey = `${item.productId}|${item.pestTarget || ""}`;
            const ex = st.medicines.get(mKey);
            if (ex) {
              ex.vol += vol;
              ex.val += val;
            } else {
              const nss =
                item.nssFromThuong !== null && item.nssToThuong !== null
                  ? `${item.nssFromThuong}–${item.nssToThuong} NSS`
                  : null;
              st.medicines.set(mKey, {
                productId: item.productId,
                name: item.product.name,
                productGroup: item.productGroup,
                packaging: item.packaging || item.product.packaging,
                imageUrl: item.product.imageUrl,
                price: priceByProd.get(item.productId) ?? item.unitPrice,
                pest: item.pestTarget,
                treatmentMethod: item.treatmentMethod,
                dosage: item.dosage,
                applications: item.applications,
                nss,
                vol,
                val,
              });
            }
          }
        }

        const cropProds = (productsByCrop.get(pc.cropId) || []).map((pp) => ({
          productId: pp.productId,
          name: pp.product.name,
          productGroup: pp.productGroup,
          packaging: pp.product.packaging,
          imageUrl: pp.product.imageUrl,
          price: priceByProd.get(pp.productId) ?? 0,
          vol: pickMonthValue(pp.vol, pp.volM, month),
          val: pickMonthValue(pp.val, pp.valM, month),
          volM: pp.volM,
          valM: pp.valM,
        }));

        return {
          cropId: pc.cropId,
          code: pc.crop.code,
          name: pc.crop.label,
          cropGroup: pc.cropGroup,
          isKtcb: pc.crop.isKtcb,
          hasRegimen: pc.crop.hasRegimen,
          cropAreaHa: pc.cropAreaHa,
          cultivatedHa: pc.cultivatedHa,
          vol: pickMonthValue(pc.vol, pc.volM, month),
          val: pickMonthValue(pc.val, pc.valM, month),
          volM: pc.volM,
          valM: pc.valM,
          wardCount: pc.wardCount,
          stages: Array.from(stageMap.values()).map((st) => ({
            stageCode: st.stageCode,
            stageName: st.stageName,
            pests: Array.from(st.pests),
            medicines: Array.from(st.medicines.values()).sort((a, b) => b.val - a.val),
          })),
          products: cropProds.sort((a, b) => b.val - a.val),
        };
      });

      // Aggregate ward summaries for heatmap & white-space C2
      const wardAgg = new Map<
        string,
        { cropAreaHa: number; cultivatedHa: number; vol: number; val: number }
      >();
      let unmappedArea = 0;
      let unmappedVol = 0;
      let unmappedVal = 0;

      for (const ws of wardStats) {
        const vol = pickMonthValue(ws.vol, ws.volM, month);
        const val = pickMonthValue(ws.val, ws.valM, month);
        if (!ws.wardCode) {
          unmappedArea += ws.cropAreaHa;
          unmappedVol += vol;
          unmappedVal += val;
        } else {
          const ex = wardAgg.get(ws.wardCode) || {
            cropAreaHa: 0,
            cultivatedHa: 0,
            vol: 0,
            val: 0,
          };
          ex.cropAreaHa += ws.cropAreaHa;
          ex.cultivatedHa += ws.cultivatedHa;
          ex.vol += vol;
          ex.val += val;
          wardAgg.set(ws.wardCode, ex);
        }
      }

      const wardSummaries = Array.from(wardAgg.entries())
        .map(([wCode, vals]) => ({
          code: wCode,
          name: wardNameByCode.get(wCode) || wCode,
          ...vals,
          valPerHa: vals.cropAreaHa > 0 ? vals.val / vals.cropAreaHa : 0,
          agentCount: agentCountByWard.get(wCode) ?? 0,
        }))
        .sort((a, b) => b.val - a.val);

      return {
        province: {
          code: province.code,
          name: province.name,
        },
        month,
        totals: {
          cropAreaHa: provCrops.reduce((s, r) => s + r.cropAreaHa, 0),
          cultivatedHa: provCrops.reduce((s, r) => s + r.cultivatedHa, 0),
          vol: provCrops.reduce((s, r) => s + pickMonthValue(r.vol, r.volM, month), 0),
          val: provCrops.reduce((s, r) => s + pickMonthValue(r.val, r.valM, month), 0),
          volM: sumMonthlyArrays(provCrops.map((r) => r.volM)),
          valM: sumMonthlyArrays(provCrops.map((r) => r.valM)),
          agentCount: totalAgents,
          wardCount: wardSummaries.length,
        },
        productGroupBreakdown: Array.from(pgBreakdown.entries())
          .map(([productGroup, v]) => ({ productGroup, ...v }))
          .sort((a, b) => b.val - a.val),
        crops,
        wards: wardSummaries,
        unmappedSummary:
          unmappedArea > 0 || unmappedVal > 0
            ? { cropAreaHa: unmappedArea, vol: unmappedVol, val: unmappedVal }
            : null,
      };
    });

    if (!data) {
      return NextResponse.json({ message: "Province not found" }, { status: 404 });
    }

    return NextResponse.json(data, {
      headers: { ETag: `"prov-${code}-${version}"` },
    });
  } catch (error) {
    console.error("[api/map/provinces] Error:", error);
    return NextResponse.json({ message: "Server error" }, { status: 500 });
  }
}
