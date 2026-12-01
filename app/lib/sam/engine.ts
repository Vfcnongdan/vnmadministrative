/**
 * Pure TypeScript SAM Calculation Engine (Phase 7)
 * Implements the exact formulas from 261022_FILE_CHUAN_CROPS_MAP_CONG_THUC.xlsx:
 *   THAM_SO + QUY_TRINH + LICH_GIEO + DIEN_TICH -> XA_CAY + TINH_CAY + TINH_CAY_SP
 */

const DAYS_PER_MONTH = 30.4375;

/**
 * Exact triangular-kernel CDF used in QUY_TRINH!AK2..BB2 for lag k in [-1, 0, 1, 2, 3, 4].
 */
function triCdf(u: number): number {
  if (u <= -1) return 0;
  if (u <= 0) return ((u + 1) * (u + 1)) / 2;
  if (u <= 1) return 1 - ((1 - u) * (1 - u)) / 2;
  return 1;
}

export function computeLagProbabilities(
  nssFrom: number | null,
  nssTo: number | null
): number[] {
  const lags = [-1, 0, 1, 2, 3, 4];
  if (nssFrom === null || nssTo === null) return [0, 0, 0, 0, 0, 0];
  return lags.map((k) => {
    if (nssTo > nssFrom) {
      const a = nssFrom / DAYS_PER_MONTH - k;
      const b = nssTo / DAYS_PER_MONTH - k;
      return (DAYS_PER_MONTH / (nssTo - nssFrom)) * (triCdf(b) - triCdf(a));
    }
    return Math.max(0, 1 - Math.abs(nssFrom / DAYS_PER_MONTH - k));
  });
}

export interface SamParamsMap {
  cmC: number;
  cmM: number;
  ndPct: Map<string, number>;
  tpPct: Map<string, number>;
  rauSubAvg: boolean;
  capheSubAvg: boolean;
  priceFactorByProductId: Map<string, number>;
}

export interface RegimenItemInput {
  id: string;
  regimenCode: string;
  cropGroup: string;
  applyChung: boolean;
  applyXuan: boolean;
  applyMua: boolean;
  applySrTo: boolean;
  stageCode: string;
  productGroup: string;
  productId: string;
  dosage: number;
  applications: number;
  cmType: string;
  specialFactor: number | null;
  ndType: string;
  substituteCount: number;
  unitPrice: number;
  nssFromThuong: number | null;
  nssToThuong: number | null;
  nssFromNep: number | null;
  nssToNep: number | null;
  nssFromNhat: number | null;
  nssToNhat: number | null;
  stageScheduleCode: string | null;
}

export interface ComputedRegimenItem {
  id: string;
  volPerHa: number;
  valPerHa: number;
  pThuong: number[];
  pNep: number[];
  pNhat: number[];
}

export function computeRegimenItem(
  item: RegimenItemInput,
  params: SamParamsMap
): ComputedRegimenItem {
  // Exact Excel formula: AE = IF(S="C", cmC, IF(S="M", cmM, T))
  const cmFactor =
    item.cmType === "C"
      ? params.cmC
      : item.cmType === "M"
        ? params.cmM
        : (item.specialFactor ?? 1);

  const ndFactor = params.ndPct.get(item.ndType) ?? 1;

  // Exact Excel formula: AG = IF(V>1, IF(C="Rau hoa", IF(B30=1,1/V,1), IF(C="Cà phê", IF(B31=1,1/V,1), 1)), 1)
  let subFactor = 1;
  if (item.substituteCount > 1) {
    if (item.cropGroup === "Rau hoa" && params.rauSubAvg) {
      subFactor = 1 / item.substituteCount;
    } else if (item.cropGroup === "Cà phê" && params.capheSubAvg) {
      subFactor = 1 / item.substituteCount;
    }
  }

  const volPerHa = item.dosage * item.applications * cmFactor * ndFactor * subFactor;
  const priceFactor = params.priceFactorByProductId.get(item.productId) ?? 1;
  const valPerHa = volPerHa * (item.unitPrice * priceFactor);

  return {
    id: item.id,
    volPerHa,
    valPerHa,
    pThuong: computeLagProbabilities(item.nssFromThuong, item.nssToThuong),
    pNep: computeLagProbabilities(item.nssFromNep, item.nssToNep),
    pNhat: computeLagProbabilities(item.nssFromNhat, item.nssToNhat),
  };
}

export function getAppliedRegimenKeys(item: {
  regimenCode: string;
  applyChung: boolean;
  applyXuan: boolean;
  applyMua: boolean;
  applySrTo: boolean;
}): string[] {
  const keys: string[] = [];
  if (item.applyChung) keys.push(`${item.regimenCode}|Chung`);
  if (item.applyXuan) keys.push(`${item.regimenCode}|Xuân`);
  if (item.applyMua) keys.push(`${item.regimenCode}|Mùa`);
  if (item.applySrTo) keys.push(`${item.regimenCode}|TO`);
  return keys;
}

/**
 * Circularly convolve 12-month sowing distribution with 6-lag weights (k = -1..+4).
 * Result[m] = sum_{lagIdx=0..5} sow[(m - lag + 12) % 12] * lagWeights[lagIdx]
 */
export function convolveRiceMonthly(sow12: number[], lagWeights6: number[]): number[] {
  const lags = [-1, 0, 1, 2, 3, 4];
  const out = new Array<number>(12).fill(0);
  for (let m = 0; m < 12; m++) {
    let sum = 0;
    for (let li = 0; li < 6; li++) {
      const srcMonth = (m - lags[li] + 12) % 12;
      sum += (sow12[srcMonth] ?? 0) * (lagWeights6[li] ?? 0);
    }
    out[m] = sum;
  }
  return out;
}

/**
 * Circularly convolve Durian harvest month distribution (12) with stage offset distribution (+0..+11).
 */
export function convolveDurianMonthly(harvest12: number[], offset12: number[]): number[] {
  const out = new Array<number>(12).fill(0);
  for (let h = 0; h < 12; h++) {
    const hw = harvest12[h] ?? 0;
    if (hw === 0) continue;
    for (let off = 0; off < 12; off++) {
      const ow = offset12[off] ?? 0;
      if (ow === 0) continue;
      out[(h + off) % 12] += hw * ow;
    }
  }
  return out;
}
