import fs from "fs";
import path from "path";
import crypto from "crypto";
import ExcelJS from "exceljs";
import { loadAndGuardEnv } from "./db-guard";
import { normalizeLocationName } from "../app/utils/location";

function cellVal(raw: unknown): string | number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "object") {
    const obj = raw as Record<string, unknown>;
    if ("error" in obj) return String(obj.error);
    if ("result" in obj) return cellVal(obj.result);
    if ("richText" in obj && Array.isArray(obj.richText)) {
      return obj.richText.map((t: { text?: string }) => t.text || "").join("");
    }
    if ("text" in obj) return String(obj.text);
  }
  if (typeof raw === "number" || typeof raw === "string") return raw;
  return String(raw);
}

function num(raw: unknown): number {
  const v = cellVal(raw);
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  if (typeof v === "string") {
    const n = parseFloat(v.replace(/,/g, "").trim());
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

function numOrNull(raw: unknown): number | null {
  const v = cellVal(raw);
  if (v === null || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const n = parseFloat(String(v).replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : null;
}

function str(raw: unknown): string {
  const v = cellVal(raw);
  return v === null || v === undefined ? "" : String(v).trim();
}

function isErrorCell(raw: unknown): boolean {
  const s = str(raw);
  return /^#(REF!|N\/A|VALUE!|DIV\/0!|NAME\?|NUM!)/.test(s);
}

function slugCropCode(label: string): string {
  const clean = label
    .replace(/^\d+\.\s*/, "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
  return clean || "UNKNOWN_CROP";
}

function extractSortOrder(label: string): number {
  const m = label.match(/^(\d+)\./);
  return m ? parseInt(m[1], 10) : 999;
}

async function batchCreateMany<T>(
  items: T[],
  batchSize: number,
  fn: (chunk: T[]) => Promise<unknown>
) {
  for (let i = 0; i < items.length; i += batchSize) {
    await fn(items.slice(i, i + batchSize));
  }
}

async function main() {
  const args = process.argv.slice(2);
  loadAndGuardEnv(args);
  const { prisma } = await import("../app/lib/prisma");

  const fileIdx = args.indexOf("--file");
  const xlsxPath =
    fileIdx !== -1 && args[fileIdx + 1]
      ? path.resolve(args[fileIdx + 1])
      : path.resolve(
          process.cwd(),
          "docs/261022_FILE_CHUAN_CROPS_MAP_CONG_THUC.xlsx"
        );

  const labelIdx = args.indexOf("--label");
  const datasetLabel =
    labelIdx !== -1 && args[labelIdx + 1]
      ? args[labelIdx + 1]
      : path.basename(xlsxPath, path.extname(xlsxPath));
  const shouldActivate = args.includes("--activate");
  const dryRun = args.includes("--dry-run");

  if (!fs.existsSync(xlsxPath)) {
    throw new Error(`[import-excel] File not found: ${xlsxPath}`);
  }

  console.log(`[import-excel] Reading ${xlsxPath} (dryRun=${dryRun})...`);
  const sha256 = crypto
    .createHash("sha256")
    .update(fs.readFileSync(xlsxPath))
    .digest("hex");

  // Load legacy product images snapshot if available
  const legacyImgMap = new Map<string, string>();
  const legacyProdPath = path.resolve(
    process.cwd(),
    "docs/snapshots/legacy-products.json"
  );
  if (fs.existsSync(legacyProdPath)) {
    const rawParsed = JSON.parse(
      fs.readFileSync(legacyProdPath, "utf8").replace(/^\uFEFF/, "")
    ) as Array<string[] | { value: string[] }>;
    const legacyRows = rawParsed.map((r) => (Array.isArray(r) ? r : r.value || []));
    for (let i = 1; i < legacyRows.length; i++) {
      const name = (legacyRows[i][0] || "").trim();
      const imgDirect = (legacyRows[i][2] || "").trim();
      const imgLegacy = (legacyRows[i][1] || "").trim();
      const img =
        imgDirect && imgDirect !== "0" ? imgDirect : imgLegacy && imgLegacy !== "0" ? imgLegacy : "";
      if (name && img) legacyImgMap.set(name.toLowerCase(), img);
    }
    console.log(`[import-excel] Loaded ${legacyImgMap.size} legacy product images.`);
  }

  // Load Provinces & Wards from DB
  const dbProvinces = await prisma.province.findMany();
  const dbWards = await prisma.ward.findMany();
  if (dbProvinces.length === 0) {
    throw new Error("[import-excel] No provinces in DB. Run npm run data:seed-geo first!");
  }

  const provByNorm = new Map<string, string>();
  for (const p of dbProvinces) {
    provByNorm.set(p.nameNorm, p.code);
  }
  // Common aliases for 34-province names
  const resolveProvinceCode = (raw: string): string | null => {
    const n = normalizeLocationName(raw);
    if (provByNorm.has(n)) return provByNorm.get(n)!;
    // Hue -> thanhphohue -> hue
    if (n === "hue" || n === "thuathienhue") return provByNorm.get("hue") || null;
    if (n === "daklak") return provByNorm.get("daklak") || null;
    return null;
  };

  // Group wards by (provinceCode, wardNorm)
  const wardsByProvNorm = new Map<string, { code: string; name: string }[]>();
  for (const w of dbWards) {
    const k = `${w.provinceCode}|${w.nameNorm}`;
    const arr = wardsByProvNorm.get(k) || [];
    arr.push({ code: w.code, name: w.name });
    wardsByProvNorm.set(k, arr);
  }

  // Load existing manual crosswalks
  const existingCrosswalks = await prisma.wardCrosswalk.findMany();
  const crosswalkMap = new Map<
    string,
    { provinceCode: string | null; wardCode: string | null; method: string; note: string | null }
  >();
  for (const cw of existingCrosswalks) {
    crosswalkMap.set(`${cw.srcProvince}|${cw.srcWard}`, {
      provinceCode: cw.provinceCode,
      wardCode: cw.wardCode,
      method: cw.method,
      note: cw.note,
    });
  }

  const newCrosswalks = new Map<
    string,
    { srcProvince: string; srcWard: string; provinceCode: string | null; wardCode: string | null; method: string; note: string | null }
  >();

  const resolveWard = (
    srcProvince: string,
    srcWard: string
  ): { provinceCode: string | null; wardCode: string | null; method: string } => {
    const key = `${srcProvince}|${srcWard}`;
    const existing = crosswalkMap.get(key);
    if (existing) return existing;

    const pCode = resolveProvinceCode(srcProvince);
    if (!pCode) {
      const entry = { srcProvince, srcWard, provinceCode: null, wardCode: null, method: "UNMATCHED", note: "Province not found" };
      crosswalkMap.set(key, entry);
      newCrosswalks.set(key, entry);
      return entry;
    }

    const wNorm = normalizeLocationName(srcWard);
    const candidates = wardsByProvNorm.get(`${pCode}|${wNorm}`) || [];
    if (candidates.length === 1) {
      const entry = { srcProvince, srcWard, provinceCode: pCode, wardCode: candidates[0].code, method: "AUTO", note: null };
      crosswalkMap.set(key, entry);
      newCrosswalks.set(key, entry);
      return entry;
    } else if (candidates.length > 1) {
      const entry = {
        srcProvince,
        srcWard,
        provinceCode: pCode,
        wardCode: null,
        method: "UNMATCHED",
        note: `AMBIGUOUS (${candidates.map((c) => c.code).join(",")})`,
      };
      crosswalkMap.set(key, entry);
      newCrosswalks.set(key, entry);
      return entry;
    } else {
      const entry = { srcProvince, srcWard, provinceCode: pCode, wardCode: null, method: "UNMATCHED", note: null };
      crosswalkMap.set(key, entry);
      newCrosswalks.set(key, entry);
      return entry;
    }
  };

  // In-memory collectors while streaming
  let tongHopTotals = { area: 0, vol: 0, val: 0 };
  const paramsList: { category: string; key: string; value: number; description: string | null }[] = [];
  const productPricesRaw: { name: string; basePrice: number; activePrice: number; priceFactor: number }[] = [];
  const seasonProfilesList: { key: string; kind: string; label: string | null; weights: number[] }[] = [];
  const plantingSchedulesList: {
    scheduleCode: string;
    regimenCode: string;
    oldProvince: string;
    oldDistrict: string;
    region: string;
    dxProfileKey: string;
    htProfileKey: string;
    v3ProfileKey: string;
    dxAreaInput: number | null;
    htAreaInput: number | null;
    provinceRiceArea: number;
    provinceRiceCultivated: number;
    dxAreaUsed: number;
    htAreaUsed: number;
    v3AreaUsed: number;
    sow: number[];
  }[] = [];

  const regimenRowsRaw: {
    rowOrder: number;
    regimenCode: string;
    cropLabel: string;
    cropGroup: string;
    region: string;
    season: string;
    applyChung: boolean;
    applyXuan: boolean;
    applyMua: boolean;
    applySrTo: boolean;
    stageCode: string;
    stageName: string;
    productGroup: string;
    productName: string;
    packaging: string | null;
    pestTarget: string | null;
    treatmentMethod: string | null;
    dosage: number;
    applications: number;
    cmType: string;
    specialFactor: number | null;
    ndType: string;
    substituteCount: number;
    substituteIsAuto: boolean;
    unitPrice: number;
    nssFromThuong: number | null;
    nssToThuong: number | null;
    nssFromNep: number | null;
    nssToNep: number | null;
    nssFromNhat: number | null;
    nssToNhat: number | null;
    stageScheduleCode: string | null;
    volPerHa: number;
    valPerHa: number;
    pThuong: number[];
    pNep: number[];
    pNhat: number[];
  }[] = [];

  const cropMetaMap = new Map<
    string,
    { label: string; masterName: string | null; cropGroup: string; varietyType: string; hasRegimen: boolean }
  >();
  const productMetaMap = new Map<string, { productGroup: string; packaging: string | null }>();

  const landAreaRowsRaw: {
    wardCropId: number;
    srcProvince: string;
    srcWard: string;
    oldProvince: string;
    oldDistrict: string;
    oldWard: string;
    region: string;
    cropLabel: string;
    regimenCode: string;
    tpKey: string;
    regimenKey1: string;
    scheduleCode1: string;
    regimenKey2: string;
    scheduleCode2: string;
    allocationRatio: number;
    cropAreaHa: number;
    seasons: number;
    cultivatedHa: number;
    base1: number;
    base2: number;
    tpPct: number;
    vol: number;
    val: number;
    volM: number[];
    valM: number[];
  }[] = [];

  const xaCayRowsRaw: {
    srcProvince: string;
    srcWard: string;
    cropLabel: string;
    cropGroup: string;
    cropAreaHa: number;
    cultivatedHa: number;
    vol: number;
    val: number;
    volM: number[];
    valM: number[];
  }[] = [];

  const tinhCayRowsRaw: {
    srcProvince: string;
    cropLabel: string;
    cropGroup: string;
    cropAreaHa: number;
    cultivatedHa: number;
    vol: number;
    val: number;
    volM: number[];
    valM: number[];
    wardCount: number;
  }[] = [];

  const tinhCaySpRowsRaw: {
    srcProvince: string;
    cropLabel: string;
    cropGroup: string;
    productGroup: string;
    productName: string;
    vol: number;
    val: number;
    volM: number[];
    valM: number[];
  }[] = [];

  const agentsRaw: {
    customerCode: string;
    name: string;
    phone: string | null;
    address: string | null;
    region: string | null;
    salesPerson: string | null;
    lat: number;
    lng: number;
    rawLocation: string | null;
    srcProvince: string;
    srcWard: string;
  }[] = [];

  let errorCells = 0;

  // Stream workbook!
  const reader = new ExcelJS.stream.xlsx.WorkbookReader(xlsxPath, {
    sharedStrings: "cache",
    worksheets: "emit",
    entries: "emit",
    hyperlinks: "ignore",
    styles: "ignore",
  });

  for await (const worksheet of reader) {
    const wsName = (worksheet as unknown as { name: string }).name;
    let rowIdx = 0;

    if (wsName === "TONG_HOP") {
      for await (const row of worksheet) {
        rowIdx++;
        const a = str(row.getCell(1).value);
        if (a === "TỔNG") {
          tongHopTotals = {
            area: num(row.getCell(2).value),
            vol: num(row.getCell(3).value),
            val: num(row.getCell(4).value) * 1e9, // TONG_HOP D10 is in tỷ đ
          };
        }
      }
    } else if (wsName === "THAM_SO") {
      let section = "";
      for await (const row of worksheet) {
        rowIdx++;
        const a = str(row.getCell(1).value);
        const b = row.getCell(2).value;
        const c = row.getCell(3).value;
        if (!a) continue;
        if (a.startsWith("A.")) { section = "A"; continue; }
        if (a.startsWith("B.")) { section = "B"; continue; }
        if (a.startsWith("C.")) { section = "C"; continue; }
        if (a.startsWith("D.")) { section = "D"; continue; }
        if (a.startsWith("E.")) { section = "E"; continue; }
        if (a.startsWith("F.")) { section = "F"; continue; }
        if (a.startsWith("G.")) { section = "G"; continue; }
        if (a.startsWith("H.")) { section = "H"; continue; }
        if (a.startsWith("I.")) { section = "I"; continue; }
        if (a.startsWith("J.")) { section = "J"; continue; }
        if (a.startsWith("K.")) { section = "K"; continue; }
        if (a === "Khóa" || a === "Sản phẩm") continue;

        if (section === "A" && (a === "C" || a === "M")) {
          paramsList.push({ category: "CM_FACTOR", key: a, value: num(b), description: str(c) || null });
        } else if (section === "B") {
          paramsList.push({ category: "ND_PCT", key: a, value: num(b), description: null });
        } else if (section === "C") {
          paramsList.push({ category: "TP_PCT", key: a, value: num(b), description: null });
        } else if (section === "D") {
          paramsList.push({ category: "RAU_CAPHE_CFG", key: a, value: num(b), description: str(c) || null });
        } else if (["E", "F", "G", "H", "I", "J"].includes(section)) {
          const weights: number[] = [];
          for (let col = 3; col <= 14; col++) weights.push(num(row.getCell(col).value));
          const kindMap: Record<string, string> = {
            E: "RICE_FALLBACK",
            F: "SR_HARVEST",
            G: "SR_STAGE_OFFSET",
            H: "SR_TO",
            I: "CF_STAGE",
            J: "RAU",
          };
          seasonProfilesList.push({
            key: `THAM_SO|${section}|${a}`,
            kind: kindMap[section],
            label: str(b) || a,
            weights,
          });
        } else if (section === "K") {
          productPricesRaw.push({
            name: a,
            basePrice: num(b),
            activePrice: num(c),
            priceFactor: num(row.getCell(4).value) || 1,
          });
        }
      }
    } else if (wsName === "LICH_THANG") {
      for await (const row of worksheet) {
        rowIdx++;
        if (rowIdx === 1) continue;
        const key = str(row.getCell(1).value);
        if (!key) continue;
        const weights: number[] = [];
        for (let col = 3; col <= 14; col++) weights.push(num(row.getCell(col).value));
        seasonProfilesList.push({
          key,
          kind: "LICH_THANG",
          label: str(row.getCell(2).value) || null,
          weights,
        });
      }
    } else if (wsName === "LICH_GIEO") {
      for await (const row of worksheet) {
        rowIdx++;
        if (rowIdx === 1) continue;
        const scheduleCode = str(row.getCell(1).value);
        if (!scheduleCode) continue;
        const sow: number[] = [];
        for (let col = 17; col <= 28; col++) sow.push(num(row.getCell(col).value));
        plantingSchedulesList.push({
          scheduleCode,
          regimenCode: str(row.getCell(2).value),
          oldProvince: str(row.getCell(3).value),
          oldDistrict: str(row.getCell(4).value),
          region: str(row.getCell(5).value),
          dxProfileKey: str(row.getCell(6).value),
          dxAreaInput: numOrNull(row.getCell(7).value),
          htAreaInput: numOrNull(row.getCell(8).value),
          htProfileKey: str(row.getCell(9).value),
          v3ProfileKey: str(row.getCell(10).value),
          provinceRiceArea: num(row.getCell(11).value),
          provinceRiceCultivated: num(row.getCell(12).value),
          dxAreaUsed: num(row.getCell(13).value),
          htAreaUsed: num(row.getCell(14).value),
          v3AreaUsed: num(row.getCell(15).value),
          sow,
        });
      }
    } else if (wsName === "QUY_TRINH") {
      for await (const row of worksheet) {
        rowIdx++;
        if (rowIdx === 1) continue;
        const regimenCode = str(row.getCell(1).value);
        const productName = str(row.getCell(13).value);
        if (!regimenCode || !productName) continue;
        const productGroup = str(row.getCell(12).value);
        const packaging = str(row.getCell(14).value) || null;
        if (!productMetaMap.has(productName)) {
          productMetaMap.set(productName, { productGroup, packaging });
        }
        const rawSub = row.getCell(22).value;
        const subIsAuto =
          typeof rawSub === "object" &&
          rawSub !== null &&
          "formula" in (rawSub as unknown as Record<string, unknown>);
        const pThuong: number[] = [];
        const pNep: number[] = [];
        const pNhat: number[] = [];
        for (let c = 37; c <= 42; c++) pThuong.push(num(row.getCell(c).value));
        for (let c = 43; c <= 48; c++) pNep.push(num(row.getCell(c).value));
        for (let c = 49; c <= 54; c++) pNhat.push(num(row.getCell(c).value));

        regimenRowsRaw.push({
          rowOrder: rowIdx - 1,
          regimenCode,
          cropLabel: str(row.getCell(2).value),
          cropGroup: str(row.getCell(3).value),
          region: str(row.getCell(4).value),
          season: str(row.getCell(5).value),
          applyChung: num(row.getCell(6).value) === 1,
          applyXuan: num(row.getCell(7).value) === 1,
          applyMua: num(row.getCell(8).value) === 1,
          applySrTo: num(row.getCell(9).value) === 1,
          stageCode: str(row.getCell(10).value),
          stageName: str(row.getCell(11).value),
          productGroup,
          productName,
          packaging,
          pestTarget: str(row.getCell(15).value) || null,
          treatmentMethod: str(row.getCell(16).value) || null,
          dosage: num(row.getCell(17).value),
          applications: num(row.getCell(18).value),
          cmType: str(row.getCell(19).value),
          specialFactor: numOrNull(row.getCell(20).value),
          ndType: str(row.getCell(21).value),
          substituteCount: Math.max(1, Math.round(num(rawSub) || 1)),
          substituteIsAuto: subIsAuto,
          unitPrice: num(row.getCell(23).value),
          nssFromThuong: numOrNull(row.getCell(24).value),
          nssToThuong: numOrNull(row.getCell(25).value),
          nssFromNep: numOrNull(row.getCell(26).value),
          nssToNep: numOrNull(row.getCell(27).value),
          nssFromNhat: numOrNull(row.getCell(28).value),
          nssToNhat: numOrNull(row.getCell(29).value),
          stageScheduleCode: str(row.getCell(30).value) || null,
          volPerHa: num(row.getCell(34).value),
          valPerHa: num(row.getCell(36).value),
          pThuong,
          pNep,
          pNhat,
        });
      }
    } else if (wsName === "DIEN_TICH") {
      for await (const row of worksheet) {
        rowIdx++;
        if (rowIdx === 1) continue;
        const srcProvince = str(row.getCell(7).value); // Tỉnh mới
        const cropLabel = str(row.getCell(11).value);
        if (!srcProvince || !cropLabel) continue;

        if (isErrorCell(row.getCell(32).value) || isErrorCell(row.getCell(33).value)) {
          errorCells++;
        }

        const cropGroup = str(row.getCell(14).value);
        const masterName = str(row.getCell(12).value) || null;
        const varietyType = str(row.getCell(13).value) || "—";
        const regimenCode = str(row.getCell(15).value);

        if (!cropMetaMap.has(cropLabel)) {
          cropMetaMap.set(cropLabel, {
            label: cropLabel,
            masterName,
            cropGroup,
            varietyType,
            hasRegimen: Boolean(regimenCode && cropGroup !== "Đang cập nhật"),
          });
        }

        const valM: number[] = [];
        const volM: number[] = [];
        for (let c = 36; c <= 47; c++) valM.push(num(row.getCell(c).value));
        for (let c = 48; c <= 59; c++) volM.push(num(row.getCell(c).value));

        landAreaRowsRaw.push({
          wardCropId: Math.round(num(row.getCell(1).value)),
          srcProvince,
          srcWard: str(row.getCell(9).value), // Xã mới (bản đồ)
          oldProvince: str(row.getCell(4).value),
          oldDistrict: str(row.getCell(5).value),
          oldWard: str(row.getCell(6).value),
          region: str(row.getCell(3).value),
          cropLabel,
          regimenCode,
          tpKey: str(row.getCell(16).value),
          regimenKey1: str(row.getCell(17).value),
          scheduleCode1: str(row.getCell(18).value),
          regimenKey2: str(row.getCell(19).value),
          scheduleCode2: str(row.getCell(20).value),
          allocationRatio: num(row.getCell(21).value) || 1,
          cropAreaHa: num(row.getCell(22).value),
          seasons: num(row.getCell(23).value) || 1,
          cultivatedHa: num(row.getCell(24).value),
          base1: num(row.getCell(25).value),
          base2: num(row.getCell(26).value),
          tpPct: num(row.getCell(27).value),
          vol: num(row.getCell(32).value),
          val: num(row.getCell(33).value),
          valM,
          volM,
        });
      }
    } else if (wsName === "XA_CAY") {
      for await (const row of worksheet) {
        rowIdx++;
        if (rowIdx === 1) continue;
        const srcProvince = str(row.getCell(2).value); // Tỉnh mới
        const cropLabel = str(row.getCell(7).value);
        if (!srcProvince || !cropLabel) continue;
        const valM: number[] = [];
        const volM: number[] = [];
        for (let c = 15; c <= 26; c++) valM.push(num(row.getCell(c).value));
        for (let c = 30; c <= 41; c++) volM.push(num(row.getCell(c).value));
        xaCayRowsRaw.push({
          srcProvince,
          srcWard: str(row.getCell(4).value), // Xã mới (bản đồ)
          cropLabel,
          cropGroup: str(row.getCell(8).value),
          cropAreaHa: num(row.getCell(11).value),
          cultivatedHa: num(row.getCell(12).value),
          vol: num(row.getCell(13).value),
          val: num(row.getCell(14).value),
          valM,
          volM,
        });
      }
    } else if (wsName === "TINH_CAY") {
      for await (const row of worksheet) {
        rowIdx++;
        if (rowIdx === 1) continue;
        const srcProvince = str(row.getCell(1).value);
        const cropLabel = str(row.getCell(2).value);
        if (!srcProvince || !cropLabel) continue;
        const valM: number[] = [];
        const volM: number[] = [];
        for (let c = 8; c <= 19; c++) valM.push(num(row.getCell(c).value));
        for (let c = 23; c <= 34; c++) volM.push(num(row.getCell(c).value));
        tinhCayRowsRaw.push({
          srcProvince,
          cropLabel,
          cropGroup: str(row.getCell(3).value),
          cropAreaHa: num(row.getCell(4).value),
          cultivatedHa: num(row.getCell(5).value),
          vol: num(row.getCell(6).value),
          val: num(row.getCell(7).value),
          valM,
          volM,
          wardCount: Math.round(num(row.getCell(20).value)),
        });
      }
    } else if (wsName === "TINH_CAY_SP") {
      for await (const row of worksheet) {
        rowIdx++;
        if (rowIdx === 1) continue;
        const srcProvince = str(row.getCell(1).value);
        const cropLabel = str(row.getCell(3).value);
        const productName = str(row.getCell(6).value);
        if (!srcProvince || !cropLabel || !productName) continue;
        const volM: number[] = [];
        const valM: number[] = [];
        for (let c = 9; c <= 20; c++) volM.push(num(row.getCell(c).value));
        for (let c = 21; c <= 32; c++) valM.push(num(row.getCell(c).value));
        tinhCaySpRowsRaw.push({
          srcProvince,
          cropLabel,
          cropGroup: str(row.getCell(4).value),
          productGroup: str(row.getCell(5).value),
          productName,
          vol: num(row.getCell(7).value),
          val: num(row.getCell(8).value),
          volM,
          valM,
        });
      }
    } else if (wsName === "DAI_LY") {
      for await (const row of worksheet) {
        rowIdx++;
        if (rowIdx === 1) continue;
        const customerCode = str(row.getCell(2).value);
        const lat = numOrNull(row.getCell(8).value);
        const lng = numOrNull(row.getCell(9).value);
        if (!customerCode || lat === null || lng === null) continue;
        agentsRaw.push({
          customerCode,
          name: str(row.getCell(3).value) || "Chưa có tên",
          phone: str(row.getCell(4).value) || null,
          address: str(row.getCell(5).value) || null,
          region: str(row.getCell(6).value) || null,
          salesPerson: str(row.getCell(7).value) || null,
          lat,
          lng,
          rawLocation: str(row.getCell(10).value) || null,
          srcProvince: str(row.getCell(11).value),
          srcWard: str(row.getCell(13).value),
        });
      }
    } else {
      // Drain unread sheets
      for await (const _row of worksheet) {
        void _row;
      }
    }
  }

  // Invariant check BEFORE writing
  const sumVal = (arr: { val: number }[]) => arr.reduce((s, r) => s + r.val, 0);
  const sumVol = (arr: { vol: number }[]) => arr.reduce((s, r) => s + r.vol, 0);
  const sumArea = (arr: { cropAreaHa: number }[]) => arr.reduce((s, r) => s + r.cropAreaHa, 0);

  const vDT = sumVal(landAreaRowsRaw);
  const vXC = sumVal(xaCayRowsRaw);
  const vTC = sumVal(tinhCayRowsRaw);
  const vTCS = sumVal(tinhCaySpRowsRaw);
  const volTC = sumVol(tinhCayRowsRaw);
  const areaTC = sumArea(tinhCayRowsRaw);

  console.log(`[import-excel] Parsed counts:`);
  console.log(`  params=${paramsList.length}, profiles=${seasonProfilesList.length}, schedules=${plantingSchedulesList.length}`);
  console.log(`  regimenItems=${regimenRowsRaw.length}, landAreas=${landAreaRowsRaw.length}, xaCay=${xaCayRowsRaw.length}`);
  console.log(`  tinhCay=${tinhCayRowsRaw.length}, tinhCaySp=${tinhCaySpRowsRaw.length}, agents=${agentsRaw.length}`);
  console.log(`[import-excel] Invariant Val totals:`);
  console.log(`  TONG_HOP    = ${tongHopTotals.val.toFixed(0)}`);
  console.log(`  DIEN_TICH   = ${vDT.toFixed(0)}`);
  console.log(`  XA_CAY      = ${vXC.toFixed(0)}`);
  console.log(`  TINH_CAY    = ${vTC.toFixed(0)}`);
  console.log(`  TINH_CAY_SP = ${vTCS.toFixed(0)}`);

  const relDiff = (a: number, b: number) => (b === 0 ? 0 : Math.abs(a - b) / Math.abs(b));
  if (
    errorCells > 0 ||
    relDiff(vDT, tongHopTotals.val) > 1e-4 ||
    relDiff(vXC, vTC) > 1e-4 ||
    relDiff(vTCS, vTC) > 1e-4
  ) {
    throw new Error(
      `[import-excel] INVARIANT FAILED! errorCells=${errorCells}, diffs=(${relDiff(vDT, tongHopTotals.val)}, ${relDiff(vXC, vTC)}, ${relDiff(vTCS, vTC)})`
    );
  }
  console.log(`[import-excel] Invariant checks PASSED!`);

  if (dryRun) {
    console.log(`[import-excel] Dry-run complete. No DB writes performed.`);
    await prisma.$disconnect();
    return;
  }

  // 1. Upsert Crops
  const cropIdByLabel = new Map<string, string>();
  for (const [label, meta] of cropMetaMap.entries()) {
    const code = slugCropCode(label);
    const isKtcb = label.toLowerCase().includes("sầu riêng tơ");
    const c = await prisma.crop.upsert({
      where: { label },
      create: {
        code,
        label,
        masterName: meta.masterName,
        cropGroup: meta.cropGroup,
        varietyType: meta.varietyType,
        isKtcb,
        hasRegimen: meta.hasRegimen,
        sortOrder: extractSortOrder(label),
      },
      update: {
        masterName: meta.masterName,
        cropGroup: meta.cropGroup,
        varietyType: meta.varietyType,
        isKtcb,
        hasRegimen: meta.hasRegimen,
        sortOrder: extractSortOrder(label),
      },
    });
    cropIdByLabel.set(label, c.id);
  }
  console.log(`[import-excel] Upserted ${cropIdByLabel.size} crops.`);

  // 2. Upsert Products
  const productIdByName = new Map<string, string>();
  const allProductNames = new Set<string>([
    ...productPricesRaw.map((p) => p.name),
    ...productMetaMap.keys(),
    ...tinhCaySpRowsRaw.map((r) => r.productName),
  ]);
  for (const name of allProductNames) {
    const meta = productMetaMap.get(name);
    const img = legacyImgMap.get(name.toLowerCase()) || null;
    const p = await prisma.product.upsert({
      where: { name },
      create: {
        name,
        productGroup: meta?.productGroup || "Khác",
        packaging: meta?.packaging || null,
        imageUrl: img,
      },
      update: {
        productGroup: meta?.productGroup || undefined,
        packaging: meta?.packaging || undefined,
        ...(img ? { imageUrl: img } : {}),
      },
    });
    productIdByName.set(name, p.id);
  }
  console.log(`[import-excel] Upserted ${productIdByName.size} products.`);

  // 3. Upsert Agents (from DAI_LY)
  const existingAgents = await prisma.agent.findMany({
    select: { customerCode: true },
  });
  const existingAgentSet = new Set(existingAgents.map((a) => a.customerCode));
  const agentsToCreate = [];
  for (const a of agentsRaw) {
    if (existingAgentSet.has(a.customerCode)) continue;
    existingAgentSet.add(a.customerCode);
    const resolved = resolveWard(a.srcProvince, a.srcWard);
    agentsToCreate.push({
      customerCode: a.customerCode,
      name: a.name,
      phone: a.phone,
      address: a.address,
      region: a.region,
      salesPerson: a.salesPerson,
      lat: a.lat,
      lng: a.lng,
      rawLocation: a.rawLocation,
      provinceCode: resolved.provinceCode,
      wardCode: resolved.wardCode,
      matchMethod: resolved.method,
    });
  }
  if (agentsToCreate.length > 0) {
    await batchCreateMany(agentsToCreate, 1000, (chunk) =>
      prisma.agent.createMany({ data: chunk, skipDuplicates: true })
    );
  }
  console.log(`[import-excel] Agents inserted=${agentsToCreate.length} (total in sheet=${agentsRaw.length}).`);

  // 4. Create new Dataset (DRAFT)
  const dataset = await prisma.dataset.create({
    data: {
      label: datasetLabel,
      sourceFile: path.basename(xlsxPath),
      sourceSha256: sha256,
      status: "DRAFT",
      totals: {
        cropAreaHa: areaTC,
        vol: volTC,
        val: vTC,
        provinces: new Set(tinhCayRowsRaw.map((r) => r.srcProvince)).size,
        crops: cropIdByLabel.size,
      },
      createdBy: "cli-import",
    },
  });
  console.log(`[import-excel] Created dataset ${dataset.id} (${dataset.label})`);

  // 5. Insert params, productPrices, seasonProfiles, plantingSchedules
  await prisma.samParam.createMany({
    data: paramsList.map((p) => ({ datasetId: dataset.id, ...p })),
    skipDuplicates: true,
  });

  await prisma.productPrice.createMany({
    data: productPricesRaw
      .filter((p) => productIdByName.has(p.name))
      .map((p) => ({
        datasetId: dataset.id,
        productId: productIdByName.get(p.name)!,
        basePrice: p.basePrice,
        activePrice: p.activePrice,
        priceFactor: p.priceFactor,
      })),
    skipDuplicates: true,
  });

  await prisma.seasonProfile.createMany({
    data: seasonProfilesList.map((sp) => ({ datasetId: dataset.id, ...sp })),
    skipDuplicates: true,
  });

  await prisma.plantingSchedule.createMany({
    data: plantingSchedulesList.map((ps) => ({ datasetId: dataset.id, ...ps })),
    skipDuplicates: true,
  });

  // 6. Insert RegimenItems
  await batchCreateMany(
    regimenRowsRaw.map((r) => ({
      datasetId: dataset.id,
      rowOrder: r.rowOrder,
      regimenCode: r.regimenCode,
      cropLabel: r.cropLabel,
      cropGroup: r.cropGroup,
      region: r.region,
      season: r.season,
      applyChung: r.applyChung,
      applyXuan: r.applyXuan,
      applyMua: r.applyMua,
      applySrTo: r.applySrTo,
      stageCode: r.stageCode,
      stageName: r.stageName,
      productGroup: r.productGroup,
      productId: productIdByName.get(r.productName)!,
      packaging: r.packaging,
      pestTarget: r.pestTarget,
      treatmentMethod: r.treatmentMethod,
      dosage: r.dosage,
      applications: r.applications,
      cmType: r.cmType,
      specialFactor: r.specialFactor,
      ndType: r.ndType,
      substituteCount: r.substituteCount,
      substituteIsAuto: r.substituteIsAuto,
      unitPrice: r.unitPrice,
      nssFromThuong: r.nssFromThuong,
      nssToThuong: r.nssToThuong,
      nssFromNep: r.nssFromNep,
      nssToNep: r.nssToNep,
      nssFromNhat: r.nssFromNhat,
      nssToNhat: r.nssToNhat,
      stageScheduleCode: r.stageScheduleCode,
      volPerHa: r.volPerHa,
      valPerHa: r.valPerHa,
      pThuong: r.pThuong,
      pNep: r.pNep,
      pNhat: r.pNhat,
    })),
    1000,
    (chunk) => prisma.regimenItem.createMany({ data: chunk })
  );
  console.log(`[import-excel] Inserted ${regimenRowsRaw.length} regimen_items.`);

  // 7. Insert LandAreas & compute WardRegimenBases
  const baseAgg = new Map<
    string,
    { provinceCode: string; wardCode: string | null; cropId: string; regimenKey: string; tpBaseHa: number }
  >();

  const landAreaPayload = landAreaRowsRaw.map((r) => {
    const resolved = resolveWard(r.srcProvince, r.srcWard);
    const provinceCode = resolved.provinceCode || resolveProvinceCode(r.srcProvince)!;
    const cropId = cropIdByLabel.get(r.cropLabel)!;

    const addBase = (rk: string, baseVal: number) => {
      if (!rk || baseVal === 0 || r.tpPct === 0) return;
      const k = `${provinceCode}|${resolved.wardCode ?? "NULL"}|${cropId}|${rk}`;
      const existing = baseAgg.get(k);
      const contrib = r.tpPct * baseVal;
      if (existing) existing.tpBaseHa += contrib;
      else baseAgg.set(k, { provinceCode, wardCode: resolved.wardCode, cropId, regimenKey: rk, tpBaseHa: contrib });
    };
    addBase(r.regimenKey1, r.base1);
    addBase(r.regimenKey2, r.base2);

    return {
      datasetId: dataset.id,
      wardCropId: r.wardCropId,
      provinceCode,
      wardCode: resolved.wardCode,
      srcProvince: r.srcProvince,
      srcWard: r.srcWard,
      oldProvince: r.oldProvince,
      oldDistrict: r.oldDistrict,
      oldWard: r.oldWard,
      region: r.region,
      cropId,
      regimenCode: r.regimenCode,
      tpKey: r.tpKey,
      regimenKey1: r.regimenKey1,
      scheduleCode1: r.scheduleCode1,
      regimenKey2: r.regimenKey2,
      scheduleCode2: r.scheduleCode2,
      allocationRatio: r.allocationRatio,
      cropAreaHa: r.cropAreaHa,
      seasons: r.seasons,
      cultivatedHa: r.cultivatedHa,
      base1: r.base1,
      base2: r.base2,
      tpPct: r.tpPct,
      vol: r.vol,
      val: r.val,
      volM: r.volM,
      valM: r.valM,
    };
  });

  await batchCreateMany(landAreaPayload, 2000, (chunk) =>
    prisma.landArea.createMany({ data: chunk })
  );
  console.log(`[import-excel] Inserted ${landAreaPayload.length} land_areas.`);

  // Persist new crosswalks discovered during import
  if (newCrosswalks.size > 0) {
    await batchCreateMany(Array.from(newCrosswalks.values()), 1000, (chunk) =>
      prisma.wardCrosswalk.createMany({ data: chunk, skipDuplicates: true })
    );
    console.log(`[import-excel] Saved ${newCrosswalks.size} new ward_crosswalk entries.`);
  }

  // Insert WardRegimenBases
  const baseRows = Array.from(baseAgg.values()).map((b) => ({
    datasetId: dataset.id,
    ...b,
  }));
  await batchCreateMany(baseRows, 2000, (chunk) =>
    prisma.wardRegimenBase.createMany({ data: chunk })
  );
  console.log(`[import-excel] Inserted ${baseRows.length} ward_regimen_bases.`);

  // 8. Aggregate & Insert WardCropStats (merging rows that map to same wardCode or null per province+crop)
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

  for (const r of xaCayRowsRaw) {
    const resolved = resolveWard(r.srcProvince, r.srcWard);
    const provinceCode = resolved.provinceCode || resolveProvinceCode(r.srcProvince)!;
    const cropId = cropIdByLabel.get(r.cropLabel)!;
    const k = `${provinceCode}|${resolved.wardCode ?? "NULL"}|${cropId}`;
    const ex = wardStatAgg.get(k);
    if (!ex) {
      wardStatAgg.set(k, {
        provinceCode,
        wardCode: resolved.wardCode,
        cropId,
        cropGroup: r.cropGroup,
        cropAreaHa: r.cropAreaHa,
        cultivatedHa: r.cultivatedHa,
        vol: r.vol,
        val: r.val,
        volM: [...r.volM],
        valM: [...r.valM],
      });
    } else {
      ex.cropAreaHa += r.cropAreaHa;
      ex.cultivatedHa += r.cultivatedHa;
      ex.vol += r.vol;
      ex.val += r.val;
      for (let m = 0; m < 12; m++) {
        ex.volM[m] += r.volM[m];
        ex.valM[m] += r.valM[m];
      }
    }
  }

  const wardStatRows = Array.from(wardStatAgg.values()).map((w) => ({
    datasetId: dataset.id,
    ...w,
  }));
  await batchCreateMany(wardStatRows, 2000, (chunk) =>
    prisma.wardCropStat.createMany({ data: chunk })
  );
  console.log(`[import-excel] Inserted ${wardStatRows.length} ward_crop_stats.`);

  // 9. Insert ProvinceCropStats
  await prisma.provinceCropStat.createMany({
    data: tinhCayRowsRaw.map((r) => ({
      datasetId: dataset.id,
      provinceCode: resolveProvinceCode(r.srcProvince)!,
      cropId: cropIdByLabel.get(r.cropLabel)!,
      cropGroup: r.cropGroup,
      cropAreaHa: r.cropAreaHa,
      cultivatedHa: r.cultivatedHa,
      vol: r.vol,
      val: r.val,
      volM: r.volM,
      valM: r.valM,
      wardCount: r.wardCount,
    })),
  });
  console.log(`[import-excel] Inserted ${tinhCayRowsRaw.length} province_crop_stats.`);

  // 10. Insert ProvinceCropProductStats
  await batchCreateMany(
    tinhCaySpRowsRaw.map((r) => ({
      datasetId: dataset.id,
      provinceCode: resolveProvinceCode(r.srcProvince)!,
      cropId: cropIdByLabel.get(r.cropLabel)!,
      cropGroup: r.cropGroup,
      productGroup: r.productGroup,
      productId: productIdByName.get(r.productName)!,
      vol: r.vol,
      val: r.val,
      volM: r.volM,
      valM: r.valM,
    })),
    2000,
    (chunk) => prisma.provinceCropProductStat.createMany({ data: chunk })
  );
  console.log(`[import-excel] Inserted ${tinhCaySpRowsRaw.length} province_crop_product_stats.`);

  // 11. Mark VALIDATED (and optionally ACTIVE)
  if (shouldActivate) {
    await prisma.$transaction([
      prisma.dataset.updateMany({
        where: { status: "ACTIVE" },
        data: { status: "ARCHIVED" },
      }),
      prisma.dataset.update({
        where: { id: dataset.id },
        data: { status: "ACTIVE" },
      }),
      prisma.setting.upsert({
        where: { key: "active_dataset_id" },
        create: { key: "active_dataset_id", value: dataset.id },
        update: { value: dataset.id },
      }),
    ]);
    console.log(`[import-excel] Dataset ${dataset.id} marked ACTIVE!`);
  } else {
    await prisma.dataset.update({
      where: { id: dataset.id },
      data: { status: "VALIDATED" },
    });
    console.log(`[import-excel] Dataset ${dataset.id} marked VALIDATED.`);
  }

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
