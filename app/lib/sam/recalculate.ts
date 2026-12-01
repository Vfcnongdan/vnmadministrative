import { prisma } from "../prisma";
import {
  computeRegimenItem,
  convolveDurianMonthly,
  convolveRiceMonthly,
  getAppliedRegimenKeys,
  SamParamsMap,
} from "./engine";

/**
 * Recalculates an entire DRAFT dataset from its input tables:
 *   params + product_prices + season_profiles + planting_schedules + regimen_items + land_areas
 *   -> updates regimen_items (vol/valPerHa, lags), land_areas (vol/val, volM/valM)
 *   -> rebuilds ward_regimen_bases, ward_crop_stats, province_crop_stats, province_crop_product_stats
 *   -> updates dataset.totals & marks VALIDATED.
 */
export async function recalculateDataset(datasetId: string) {
  const dataset = await prisma.dataset.findUnique({ where: { id: datasetId } });
  if (!dataset) throw new Error("Dataset not found");

  const [paramsRows, priceRows, profileRows, scheduleRows, regimenRows, landRows, crops] =
    await Promise.all([
      prisma.samParam.findMany({ where: { datasetId } }),
      prisma.productPrice.findMany({ where: { datasetId } }),
      prisma.seasonProfile.findMany({ where: { datasetId } }),
      prisma.plantingSchedule.findMany({ where: { datasetId } }),
      prisma.regimenItem.findMany({ where: { datasetId } }),
      prisma.landArea.findMany({ where: { datasetId } }),
      prisma.crop.findMany(),
    ]);

  const cropById = new Map(crops.map((c) => [c.id, c]));

  const params: SamParamsMap = {
    cmC: 1,
    cmM: 0.5,
    ndPct: new Map(),
    tpPct: new Map(),
    rauSubAvg: true,
    capheSubAvg: true,
    priceFactorByProductId: new Map(priceRows.map((p) => [p.productId, p.priceFactor])),
  };
  for (const p of paramsRows) {
    if (p.category === "CM_FACTOR" && p.key === "C") params.cmC = p.value;
    if (p.category === "CM_FACTOR" && p.key === "M") params.cmM = p.value;
    if (p.category === "ND_PCT") params.ndPct.set(p.key, p.value);
    if (p.category === "TP_PCT") params.tpPct.set(p.key, p.value);
    if (p.category === "RAU_CAPHE_CFG" && p.key.includes("Rau hoa")) params.rauSubAvg = p.value === 1;
    if (p.category === "RAU_CAPHE_CFG" && p.key.includes("Cà phê")) params.capheSubAvg = p.value === 1;
  }

  // Season profile maps
  const srHarvest = new Map<string, number[]>();
  const srOffset = new Map<string, number[]>();
  const cfStage = new Map<string, number[]>();
  const uniform12 = new Array<number>(12).fill(1 / 12);

  for (const sp of profileRows) {
    const shortKey = sp.key.split("|").pop() || sp.key;
    if (sp.kind === "SR_HARVEST") srHarvest.set(shortKey, sp.weights);
    if (sp.kind === "SR_STAGE_OFFSET") srOffset.set(shortKey, sp.weights);
    if (sp.kind === "CF_STAGE") cfStage.set(shortKey, sp.weights);
  }

  const scheduleByCode = new Map(scheduleRows.map((s) => [s.scheduleCode, s.sow]));

  // 1. Recompute RegimenItems
  const qtVolByKey = new Map<string, number>();
  const qtValByKey = new Map<string, number>();
  const itemsByRegimenKey = new Map<
    string,
    {
      regimenCode: string;
      cropGroup: string;
      stageCode: string;
      productGroup: string;
      productId: string;
      volPerHa: number;
      valPerHa: number;
      pThuong: number[];
      pNep: number[];
      pNhat: number[];
    }[]
  >();

  for (const r of regimenRows) {
    const c = computeRegimenItem(r, params);
    await prisma.regimenItem.update({
      where: { id: r.id },
      data: {
        volPerHa: c.volPerHa,
        valPerHa: c.valPerHa,
        pThuong: c.pThuong,
        pNep: c.pNep,
        pNhat: c.pNhat,
      },
    });

    for (const rk of getAppliedRegimenKeys(r)) {
      qtVolByKey.set(rk, (qtVolByKey.get(rk) ?? 0) + c.volPerHa);
      qtValByKey.set(rk, (qtValByKey.get(rk) ?? 0) + c.valPerHa);
      const arr = itemsByRegimenKey.get(rk) || [];
      arr.push({
        regimenCode: r.regimenCode,
        cropGroup: r.cropGroup,
        stageCode: r.stageCode,
        productGroup: r.productGroup,
        productId: r.productId,
        volPerHa: c.volPerHa,
        valPerHa: c.valPerHa,
        pThuong: c.pThuong,
        pNep: c.pNep,
        pNhat: c.pNhat,
      });
      itemsByRegimenKey.set(rk, arr);
    }
  }

  // Helper: monthly distribution (12) for 1 ha of a regimenItem given varietyType & scheduleCode
  const itemMonthlyWeights = (
    item: {
      regimenCode: string;
      cropGroup: string;
      stageCode: string;
      pThuong: number[];
      pNep: number[];
      pNhat: number[];
    },
    varietyType: string,
    scheduleCode: string,
    regimenKey: string
  ): number[] => {
    if (regimenKey.endsWith("|TO") || item.cropGroup === "Rau hoa") {
      return uniform12;
    }
    if (item.cropGroup === "Lúa") {
      const sow = scheduleByCode.get(scheduleCode) || uniform12;
      const lags =
        varietyType === "Nếp"
          ? item.pNep
          : varietyType === "Nhật"
            ? item.pNhat
            : item.pThuong;
      return convolveRiceMonthly(sow, lags);
    }
    if (item.cropGroup === "Sầu riêng KD" || item.regimenCode.startsWith("QT-S")) {
      const h = srHarvest.get(item.regimenCode) || uniform12;
      const off = srOffset.get(item.stageCode) || uniform12;
      return convolveDurianMonthly(h, off);
    }
    if (item.cropGroup === "Cà phê") {
      return cfStage.get(item.stageCode) || uniform12;
    }
    return uniform12;
  };

  // Cache total monthly Vol/ha & Val/ha per (regimenKey|varietyType|scheduleCode)
  const rkMonthlyCache = new Map<string, { volM: number[]; valM: number[] }>();
  const getRkMonthly = (regimenKey: string, varietyType: string, scheduleCode: string) => {
    const ck = `${regimenKey}|${varietyType}|${scheduleCode}`;
    const hit = rkMonthlyCache.get(ck);
    if (hit) return hit;
    const volM = new Array<number>(12).fill(0);
    const valM = new Array<number>(12).fill(0);
    const items = itemsByRegimenKey.get(regimenKey) || [];
    for (const it of items) {
      const w = itemMonthlyWeights(it, varietyType, scheduleCode, regimenKey);
      for (let m = 0; m < 12; m++) {
        volM[m] += it.volPerHa * w[m];
        valM[m] += it.valPerHa * w[m];
      }
    }
    const res = { volM, valM };
    rkMonthlyCache.set(ck, res);
    return res;
  };

  // 2. Recompute aggregates from LandAreas
  const baseAgg = new Map<
    string,
    { provinceCode: string; wardCode: string | null; cropId: string; regimenKey: string; tpBaseHa: number }
  >();
  const wardStatAgg = new Map<
    string,
    {
      provinceCode: string;
      wardCode: string | null;
      cropId: string;
      cropGroup: string;
      cropAreaHa: number;
      cultivatedHa: number;
      vol: number;
      val: number;
      volM: number[];
      valM: number[];
    }
  >();
  const provStatAgg = new Map<
    string,
    {
      provinceCode: string;
      cropId: string;
      cropGroup: string;
      cropAreaHa: number;
      cultivatedHa: number;
      vol: number;
      val: number;
      volM: number[];
      valM: number[];
      wards: Set<string>;
    }
  >();
  const provProdAgg = new Map<
    string,
    {
      provinceCode: string;
      cropId: string;
      cropGroup: string;
      productGroup: string;
      productId: string;
      vol: number;
      val: number;
      volM: number[];
      valM: number[];
    }
  >();

  let totalArea = 0;
  let totalVol = 0;
  let totalVal = 0;

  for (const la of landRows) {
    const crop = cropById.get(la.cropId)!;
    const tp = la.tpKey ? (params.tpPct.get(la.tpKey) ?? 0) : 0;
    const b1 = tp * la.base1;
    const b2 = tp * la.base2;

    const vol =
      (la.regimenKey1 ? b1 * (qtVolByKey.get(la.regimenKey1) ?? 0) : 0) +
      (la.regimenKey2 ? b2 * (qtVolByKey.get(la.regimenKey2) ?? 0) : 0);
    const val =
      (la.regimenKey1 ? b1 * (qtValByKey.get(la.regimenKey1) ?? 0) : 0) +
      (la.regimenKey2 ? b2 * (qtValByKey.get(la.regimenKey2) ?? 0) : 0);

    const volM = new Array<number>(12).fill(0);
    const valM = new Array<number>(12).fill(0);

    const accumulateBranch = (rk: string, sc: string, tpBase: number) => {
      if (!rk || tpBase <= 0) return;
      // WardRegimenBase
      const bk = `${la.provinceCode}|${la.wardCode ?? "NULL"}|${la.cropId}|${rk}`;
      const bEx = baseAgg.get(bk);
      if (bEx) bEx.tpBaseHa += tpBase;
      else baseAgg.set(bk, { provinceCode: la.provinceCode, wardCode: la.wardCode, cropId: la.cropId, regimenKey: rk, tpBaseHa: tpBase });

      // Monthly totals
      const mData = getRkMonthly(rk, crop.varietyType, sc);
      for (let m = 0; m < 12; m++) {
        volM[m] += tpBase * mData.volM[m];
        valM[m] += tpBase * mData.valM[m];
      }

      // ProvinceCropProductStat
      const items = itemsByRegimenKey.get(rk) || [];
      for (const it of items) {
        const pVol = tpBase * it.volPerHa;
        const pVal = tpBase * it.valPerHa;
        if (pVol <= 0 && pVal <= 0) continue;
        const w = itemMonthlyWeights(it, crop.varietyType, sc, rk);
        const ppk = `${la.provinceCode}|${la.cropId}|${it.productGroup}|${it.productId}`;
        let ppEx = provProdAgg.get(ppk);
        if (!ppEx) {
          ppEx = {
            provinceCode: la.provinceCode,
            cropId: la.cropId,
            cropGroup: crop.cropGroup,
            productGroup: it.productGroup,
            productId: it.productId,
            vol: 0,
            val: 0,
            volM: new Array(12).fill(0),
            valM: new Array(12).fill(0),
          };
          provProdAgg.set(ppk, ppEx);
        }
        ppEx.vol += pVol;
        ppEx.val += pVal;
        for (let m = 0; m < 12; m++) {
          ppEx.volM[m] += pVol * w[m];
          ppEx.valM[m] += pVal * w[m];
        }
      }
    };

    accumulateBranch(la.regimenKey1, la.scheduleCode1, b1);
    accumulateBranch(la.regimenKey2, la.scheduleCode2, b2);

    totalArea += la.cropAreaHa;
    totalVol += vol;
    totalVal += val;

    // WardCropStat
    const wk = `${la.provinceCode}|${la.wardCode ?? "NULL"}|${la.cropId}`;
    let wEx = wardStatAgg.get(wk);
    if (!wEx) {
      wEx = {
        provinceCode: la.provinceCode,
        wardCode: la.wardCode,
        cropId: la.cropId,
        cropGroup: crop.cropGroup,
        cropAreaHa: 0,
        cultivatedHa: 0,
        vol: 0,
        val: 0,
        volM: new Array(12).fill(0),
        valM: new Array(12).fill(0),
      };
      wardStatAgg.set(wk, wEx);
    }
    wEx.cropAreaHa += la.cropAreaHa;
    wEx.cultivatedHa += la.cultivatedHa;
    wEx.vol += vol;
    wEx.val += val;
    for (let m = 0; m < 12; m++) {
      wEx.volM[m] += volM[m];
      wEx.valM[m] += valM[m];
    }

    // ProvinceCropStat
    const pk = `${la.provinceCode}|${la.cropId}`;
    let pEx = provStatAgg.get(pk);
    if (!pEx) {
      pEx = {
        provinceCode: la.provinceCode,
        cropId: la.cropId,
        cropGroup: crop.cropGroup,
        cropAreaHa: 0,
        cultivatedHa: 0,
        vol: 0,
        val: 0,
        volM: new Array(12).fill(0),
        valM: new Array(12).fill(0),
        wards: new Set(),
      };
      provStatAgg.set(pk, pEx);
    }
    pEx.cropAreaHa += la.cropAreaHa;
    pEx.cultivatedHa += la.cultivatedHa;
    pEx.vol += vol;
    pEx.val += val;
    if (la.cropAreaHa > 0) pEx.wards.add(la.wardCode ?? la.srcWard);
    for (let m = 0; m < 12; m++) {
      pEx.volM[m] += volM[m];
      pEx.valM[m] += valM[m];
    }
  }

  // 3. Replace summary tables for this dataset
  await prisma.$transaction([
    prisma.wardRegimenBase.deleteMany({ where: { datasetId } }),
    prisma.wardCropStat.deleteMany({ where: { datasetId } }),
    prisma.provinceCropStat.deleteMany({ where: { datasetId } }),
    prisma.provinceCropProductStat.deleteMany({ where: { datasetId } }),
  ]);

  const batch = async <T>(arr: T[], size: number, fn: (c: T[]) => Promise<unknown>) => {
    for (let i = 0; i < arr.length; i += size) await fn(arr.slice(i, i + size));
  };

  await batch(Array.from(baseAgg.values()), 2000, (chunk) =>
    prisma.wardRegimenBase.createMany({ data: chunk.map((b) => ({ datasetId, ...b })) })
  );
  await batch(Array.from(wardStatAgg.values()), 2000, (chunk) =>
    prisma.wardCropStat.createMany({ data: chunk.map((w) => ({ datasetId, ...w })) })
  );
  await prisma.provinceCropStat.createMany({
    data: Array.from(provStatAgg.values()).map((p) => ({
      datasetId,
      provinceCode: p.provinceCode,
      cropId: p.cropId,
      cropGroup: p.cropGroup,
      cropAreaHa: p.cropAreaHa,
      cultivatedHa: p.cultivatedHa,
      vol: p.vol,
      val: p.val,
      volM: p.volM,
      valM: p.valM,
      wardCount: p.wards.size,
    })),
  });
  await batch(Array.from(provProdAgg.values()), 2000, (chunk) =>
    prisma.provinceCropProductStat.createMany({
      data: chunk.map((pp) => ({ datasetId, ...pp })),
    })
  );

  const totals = {
    cropAreaHa: totalArea,
    vol: totalVol,
    val: totalVal,
    provinces: new Set(Array.from(provStatAgg.values()).map((p) => p.provinceCode)).size,
    crops: new Set(Array.from(provStatAgg.values()).map((p) => p.cropId)).size,
  };

  await prisma.dataset.update({
    where: { id: datasetId },
    data: {
      status: dataset.status === "ACTIVE" ? "ACTIVE" : "VALIDATED",
      totals,
    },
  });

  return totals;
}
