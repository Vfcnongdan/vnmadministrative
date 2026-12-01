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

    const cacheKey = `ward:${code}:${month}`;

    const { data, version } = await getCachedMapData(cacheKey, async (datasetId) => {
      const ward = await prisma.ward.findUnique({
        where: { code },
        include: { province: true },
      });
      if (!ward) return null;

      const [wardCrops, wardBases, regimenItems, productPrices, agentCount] =
        await Promise.all([
          prisma.wardCropStat.findMany({
            where: { datasetId, wardCode: code },
            include: { crop: true },
            orderBy: { crop: { sortOrder: "asc" } },
          }),
          prisma.wardRegimenBase.findMany({
            where: { datasetId, wardCode: code },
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
          prisma.agent.count({ where: { wardCode: code } }),
        ]);

      const priceByProd = new Map(productPrices.map((p) => [p.productId, p.activePrice]));
      const basesByCrop = new Map<string, typeof wardBases>();
      for (const b of wardBases) {
        const arr = basesByCrop.get(b.cropId) || [];
        arr.push(b);
        basesByCrop.set(b.cropId, arr);
      }

      const pgBreakdown = new Map<string, { vol: number; val: number }>();

      const crops = wardCrops.map((wc) => {
        const bases = basesByCrop.get(wc.cropId) || [];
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

            const pg = pgBreakdown.get(item.productGroup) || { vol: 0, val: 0 };
            pg.vol += vol;
            pg.val += val;
            pgBreakdown.set(item.productGroup, pg);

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

        return {
          cropId: wc.cropId,
          code: wc.crop.code,
          name: wc.crop.label,
          cropGroup: wc.cropGroup,
          isKtcb: wc.crop.isKtcb,
          hasRegimen: wc.crop.hasRegimen,
          cropAreaHa: wc.cropAreaHa,
          cultivatedHa: wc.cultivatedHa,
          vol: pickMonthValue(wc.vol, wc.volM, month),
          val: pickMonthValue(wc.val, wc.valM, month),
          volM: wc.volM,
          valM: wc.valM,
          stages: Array.from(stageMap.values()).map((st) => ({
            stageCode: st.stageCode,
            stageName: st.stageName,
            pests: Array.from(st.pests),
            medicines: Array.from(st.medicines.values()).sort((a, b) => b.val - a.val),
          })),
        };
      });

      return {
        ward: {
          code: ward.code,
          name: ward.name,
          provinceCode: ward.provinceCode,
          provinceName: ward.province.name,
        },
        month,
        productsAreAnnualNote: month > 0,
        totals: {
          cropAreaHa: wardCrops.reduce((s, r) => s + r.cropAreaHa, 0),
          cultivatedHa: wardCrops.reduce((s, r) => s + r.cultivatedHa, 0),
          vol: wardCrops.reduce((s, r) => s + pickMonthValue(r.vol, r.volM, month), 0),
          val: wardCrops.reduce((s, r) => s + pickMonthValue(r.val, r.valM, month), 0),
          volM: sumMonthlyArrays(wardCrops.map((r) => r.volM)),
          valM: sumMonthlyArrays(wardCrops.map((r) => r.valM)),
          agentCount,
        },
        productGroupBreakdown: Array.from(pgBreakdown.entries())
          .map(([productGroup, v]) => ({ productGroup, ...v }))
          .sort((a, b) => b.val - a.val),
        crops,
      };
    });

    if (!data) {
      return NextResponse.json({ message: "Ward not found" }, { status: 404 });
    }

    return NextResponse.json(data, {
      headers: { ETag: `"ward-${code}-${version}"` },
    });
  } catch (error) {
    console.error("[api/map/wards] Error:", error);
    return NextResponse.json({ message: "Server error" }, { status: 500 });
  }
}
