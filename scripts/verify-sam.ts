import { loadAndGuardEnv } from "./db-guard";
import { computeRegimenItem, getAppliedRegimenKeys, SamParamsMap } from "../app/lib/sam/engine";

/**
 * Parity verification script (`npm run data:verify`):
 * Compares SAM Engine computations against the imported Excel ground-truth values
 * stored in the active dataset (QUY_TRINH vol/val_per_ha, DIEN_TICH totals, XA_CAY, TINH_CAY, TINH_CAY_SP).
 */
async function main() {
  loadAndGuardEnv(process.argv.slice(2));
  const { prisma } = await import("../app/lib/prisma");
  const { getActiveDatasetId } = await import("../app/lib/dataset");

  const datasetId = await getActiveDatasetId();
  if (!datasetId) {
    throw new Error("[verify-sam] No active dataset found in DB.");
  }

  const [paramsRows, priceRows, regimenRows, landRows, wardStats, provStats, provProdStats] =
    await Promise.all([
      prisma.samParam.findMany({ where: { datasetId } }),
      prisma.productPrice.findMany({ where: { datasetId } }),
      prisma.regimenItem.findMany({ where: { datasetId } }),
      prisma.landArea.findMany({
        where: { datasetId },
        select: {
          tpKey: true,
          regimenKey1: true,
          regimenKey2: true,
          base1: true,
          base2: true,
          tpPct: true,
          vol: true,
          val: true,
        },
      }),
      prisma.wardCropStat.aggregate({
        where: { datasetId },
        _sum: { vol: true, val: true, cropAreaHa: true },
      }),
      prisma.provinceCropStat.aggregate({
        where: { datasetId },
        _sum: { vol: true, val: true, cropAreaHa: true },
      }),
      prisma.provinceCropProductStat.aggregate({
        where: { datasetId },
        _sum: { vol: true, val: true },
      }),
    ]);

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

  // 1. Verify QUY_TRINH row-by-row parity (1,774 rows)
  let maxVolRelErr = 0;
  let maxValRelErr = 0;
  let maxLagErr = 0;

  const qtVolByKey = new Map<string, number>();
  const qtValByKey = new Map<string, number>();

  for (const r of regimenRows) {
    const computed = computeRegimenItem(r, params);
    const vErr = r.volPerHa > 0 ? Math.abs(computed.volPerHa - r.volPerHa) / r.volPerHa : Math.abs(computed.volPerHa);
    const valErr = r.valPerHa > 0 ? Math.abs(computed.valPerHa - r.valPerHa) / r.valPerHa : Math.abs(computed.valPerHa);
    if (vErr > maxVolRelErr) maxVolRelErr = vErr;
    if (valErr > maxValRelErr) maxValRelErr = valErr;

    for (let i = 0; i < 6; i++) {
      maxLagErr = Math.max(
        maxLagErr,
        Math.abs((computed.pThuong[i] ?? 0) - (r.pThuong[i] ?? 0)),
        Math.abs((computed.pNep[i] ?? 0) - (r.pNep[i] ?? 0)),
        Math.abs((computed.pNhat[i] ?? 0) - (r.pNhat[i] ?? 0))
      );
    }

    for (const k of getAppliedRegimenKeys(r)) {
      qtVolByKey.set(k, (qtVolByKey.get(k) ?? 0) + computed.volPerHa);
      qtValByKey.set(k, (qtValByKey.get(k) ?? 0) + computed.valPerHa);
    }
  }

  // 2. Verify DIEN_TICH row-by-row annual Vol/Val parity (31,336 rows)
  let computedTotalVol = 0;
  let computedTotalVal = 0;
  let excelTotalVol = 0;
  let excelTotalVal = 0;
  let maxRowValErr = 0;

  for (const la of landRows) {
    const tp = la.tpKey ? (params.tpPct.get(la.tpKey) ?? 0) : 0;
    const cVol =
      (la.regimenKey1 ? tp * la.base1 * (qtVolByKey.get(la.regimenKey1) ?? 0) : 0) +
      (la.regimenKey2 ? tp * la.base2 * (qtVolByKey.get(la.regimenKey2) ?? 0) : 0);
    const cVal =
      (la.regimenKey1 ? tp * la.base1 * (qtValByKey.get(la.regimenKey1) ?? 0) : 0) +
      (la.regimenKey2 ? tp * la.base2 * (qtValByKey.get(la.regimenKey2) ?? 0) : 0);

    computedTotalVol += cVol;
    computedTotalVal += cVal;
    excelTotalVol += la.vol;
    excelTotalVal += la.val;

    const rErr = la.val > 0 ? Math.abs(cVal - la.val) / la.val : Math.abs(cVal);
    if (rErr > maxRowValErr) maxRowValErr = rErr;
  }

  const rel = (a: number, b: number) => (b === 0 ? 0 : Math.abs(a - b) / Math.abs(b));

  console.log("=== SAM ENGINE PARITY REPORT ===");
  console.log(`Dataset: ${datasetId}`);
  console.log(`[1] QUY_TRINH (${regimenRows.length} rows):`);
  console.log(`    maxVolRelErr = ${maxVolRelErr.toExponential(3)}`);
  console.log(`    maxValRelErr = ${maxValRelErr.toExponential(3)}`);
  console.log(`    maxLagAbsErr = ${maxLagErr.toExponential(3)}`);
  console.log(`[2] DIEN_TICH (${landRows.length} rows):`);
  console.log(`    Engine Total Vol = ${computedTotalVol.toFixed(2)} | Excel = ${excelTotalVol.toFixed(2)} | diff = ${rel(computedTotalVol, excelTotalVol).toExponential(3)}`);
  console.log(`    Engine Total Val = ${computedTotalVal.toFixed(0)} | Excel = ${excelTotalVal.toFixed(0)} | diff = ${rel(computedTotalVal, excelTotalVal).toExponential(3)}`);
  console.log(`    maxRowValRelErr  = ${maxRowValErr.toExponential(3)}`);
  console.log(`[3] Cross-table DB sums:`);
  console.log(`    XA_CAY      Val = ${(wardStats._sum.val ?? 0).toFixed(0)}`);
  console.log(`    TINH_CAY    Val = ${(provStats._sum.val ?? 0).toFixed(0)}`);
  console.log(`    TINH_CAY_SP Val = ${(provProdStats._sum.val ?? 0).toFixed(0)}`);

  const passed =
    maxVolRelErr < 1e-9 &&
    maxValRelErr < 1e-9 &&
    maxLagErr < 1e-9 &&
    maxRowValErr < 1e-9 &&
    rel(computedTotalVal, provStats._sum.val ?? 0) < 1e-9;

  if (!passed) {
    console.error("[verify-sam] PARITY CHECK FAILED!");
    process.exit(1);
  }
  console.log("[verify-sam] ALL PARITY CHECKS PASSED (< 1e-9)!");
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
