import { ProcessedLocationData, CropData, StageData, MedicineData, SheetResult, ProductInfo } from "../types/sheet-data";
import { normalizeLocationName } from "./location";

export function parseGoogleSheetResponse(
  areaValues: string[][],
  volumnValues: string[][],
  valueValues: string[][],
  productValues: string[][]
): SheetResult {
  if (!areaValues || areaValues.length < 2) return { locations: [], productCatalog: {} };

  // 1. Build product catalog
  const productCatalog: Record<string, ProductInfo> = {};
  if (productValues && productValues.length > 1) {
    for (let i = 1; i < productValues.length; i++) {
      const row = productValues[i];
      const name = (row[0] || "").trim();
      const imageDirect = (row[2] || "").trim();
      const imageLegacy = (row[1] || "").trim();
      const price = (row[4] || "").trim();

      if (name) {
        productCatalog[name] = {
          image: imageDirect && imageDirect !== "0" ? imageDirect : (imageLegacy || "0"),
          price: price || "0"
        };
      }
    }
  }

  const normalize = (s: string) => {
    let trimmed = s.trim().replace(/\s+/g, " ");
    if (!trimmed || trimmed.toLowerCase() === "(blank)") return "";
    trimmed = trimmed.replace(/ total/i, "");
    return trimmed.charAt(0).toUpperCase() + trimmed.slice(1).toLowerCase();
  };

  // 2. Map Area Columns (Headers: Row 0, Row 1)
  const areaCols: { colIndex: number, crop: string, stage: string }[] = [];
  let currentCrop = "";
  for (let i = 3; i < areaValues[0]?.length; i++) {
    const cropCell = (areaValues[0][i] || "").trim();
    if (cropCell && cropCell !== "Cây") currentCrop = normalize(cropCell);
    areaCols.push({ colIndex: i, crop: currentCrop, stage: normalize(areaValues[1][i] || "") });
  }

  // 3. Map Volumn/Value Columns (Headers: Row 0, Row 1, Row 2/3)
  // We'll use volumnValues as the base for medicine mappings
  const medCols: { colIndex: number, crop: string, stage: string, medicine: string, solution?: string }[] = [];
  currentCrop = "";
  let currentStage = "";
  for (let i = 3; i < volumnValues[0]?.length; i++) {
    const cropCell = (volumnValues[0][i] || "").trim();
    if (cropCell && cropCell !== "Cây") currentCrop = normalize(cropCell);
    const stageCell = (volumnValues[1][i] || "").trim();
    if (stageCell && stageCell !== "Giai Đoạn") currentStage = normalize(stageCell);

    // In Volumn, Row 2 is Medicine
    const medicine = (volumnValues[2][i] || "").trim();

    // In Value Market, Row 2 is Solution, Row 3 is Medicine
    const solution = (valueValues[2] && valueValues[2][i]) ? valueValues[2][i].trim() : "";

    medCols.push({
      colIndex: i,
      crop: currentCrop,
      stage: currentStage,
      medicine,
      solution
    });
  }

  // 4. Index Data Rows for robust matching
  const areaMap = new Map<string, any[]>();
  for (let i = 2; i < areaValues.length; i++) {
    const row = areaValues[i];
    if (row && row.length >= 2) {
      const key = normalizeLocationName(row[0]) + "|" + normalizeLocationName(row[1]);
      areaMap.set(key, row);
    }
  }

  const volMap = new Map<string, any[]>();
  for (let i = 3; i < volumnValues.length; i++) {
    const row = volumnValues[i];
    if (row && row.length >= 2) {
      const key = normalizeLocationName(row[0]) + "|" + normalizeLocationName(row[1]);
      volMap.set(key, row);
    }
  }

  const valMap = new Map<string, any[]>();
  for (let i = 4; i < valueValues.length; i++) {
    const row = valueValues[i];
    if (row && row.length >= 2) {
      const key = normalizeLocationName(row[0]) + "|" + normalizeLocationName(row[1]);
      valMap.set(key, row);
    }
  }

  const locations: ProcessedLocationData[] = [];

  // Start from row 2 (first data row of Area)
  for (let r = 2; r < areaValues.length; r++) {
    const areaRowRaw = areaValues[r];
    if (!areaRowRaw || areaRowRaw.length < 2) continue;

    const province = (areaRowRaw[0] || "").trim();
    const ward = (areaRowRaw[1] || "").trim();
    const isProvinceLevel = (ward.toLowerCase() === "all" || !ward);
    const wardLower = ward.toLowerCase();

    // 1. Skip "Total" rows from being added as final locations, but capture their data for "All" rows
    if (wardLower === "total") continue;

    const locKey = normalizeLocationName(province) + "|" + normalizeLocationName(ward);

    // If it's a province-level "All" row, we look for matching "Total" row data
    let areaRow = areaRowRaw;
    let currentVolRow = volMap.get(locKey);
    let currentValRow = valMap.get(locKey);

    if (isProvinceLevel) {
      const totalKey = normalizeLocationName(province) + "|total";
      areaRow = areaMap.get(totalKey) || areaRow;
      currentVolRow = volMap.get(totalKey) || currentVolRow;
      currentValRow = valMap.get(totalKey) || currentValRow;
    }

    const location: ProcessedLocationData = {
      province,
      ward: ward,
      totalArea: areaRow[2] || "0",
      opportunity: (currentValRow && currentValRow[2]) || "0",
      totalVolume: (currentVolRow && currentVolRow[2]) || "0",
      crops: []
    };

    const cropsMap: Map<string, CropData> = new Map();

    // Add Area data to stages
    areaCols.forEach(col => {
      const val = (areaRow[col.colIndex] || "").trim();
      if (!val || val === "0") return;

      let crop = cropsMap.get(col.crop);
      if (!crop) {
        crop = { name: col.crop, totalArea: "0", stages: [] };
        cropsMap.set(col.crop, crop);
      }

      let stage = crop.stages.find(s => s.name === col.stage);
      if (!stage) {
        stage = { name: col.stage, medicines: [], totalArea: val, pests: [] };
        crop.stages.push(stage);
      } else {
        stage.totalArea = val;
      }
    });

    // Add Volumn and Value Market data (Medicines)
    medCols.forEach(col => {
      const volVal = (currentVolRow && currentVolRow[col.colIndex] || "").trim();
      const marketVal = (currentValRow && currentValRow[col.colIndex] || "").trim();

      if ((!volVal || volVal === "0") && (!marketVal || marketVal === "0")) return;

      let crop = cropsMap.get(col.crop);
      if (!crop) {
        crop = { name: col.crop, totalArea: "0", stages: [] };
        cropsMap.set(col.crop, crop);
      }

      let stage = crop.stages.find(s => s.name === col.stage);
      if (!stage) {
        stage = { name: col.stage, medicines: [], totalArea: "0", pests: [] };
        crop.stages.push(stage);
      }

      if (col.solution && !stage.solution) {
        stage.solution = col.solution;
        // Also extract pests from solution text if possible (e.g. "Sâu tơ, bọ nhảy")
        // The solution text often has pests listed after stage name or in separate lines.
      }

      stage.medicines.push({
        name: col.medicine,
        volume: volVal || "0",
        valueMarket: marketVal || "0",
        imageUrl: productCatalog[col.medicine]?.image || "0",
        pest: col.solution
      });
    });

    // 5. Finalize crop areas
    location.crops = Array.from(cropsMap.values()).map(crop => {
      // Sum stages for all levels (both Province/All and Ward)
      const sumArea = crop.stages.reduce((sum, stage) => {
        const val = parseFloat((stage.totalArea || "0").replace(/,/g, ""));
        return sum + (isNaN(val) ? 0 : val);
      }, 0);

      return {
        ...crop,
        totalArea: sumArea > 0 ? String(sumArea) : crop.totalArea
      };
    });

    locations.push(location);
  }

  return { locations, productCatalog };
}
