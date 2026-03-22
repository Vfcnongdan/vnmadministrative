import { ProcessedLocationData, CropData, StageData, MedicineData, SheetResult, ProductInfo, AgentPoint } from "../types/sheet-data";
import { normalizeLocationName } from "./location";

export function parseGoogleSheetResponse(
  areaValues: string[][],
  volumnValues: string[][],
  valueValues: string[][],
  productValues: string[][],
  agentValues: string[][] = []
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

  // Helper to accurately identify if a row is a "Total" summary row
  const isTotalLabel = (ward: string, province: string) => {
    const w = (ward || "").toLowerCase().trim();
    const p = (province || "").toLowerCase().trim();

    // EXPLICITLY exclude "all" and "xã mới" variations
    if (w === "all" || w === "xa moi" || w === "xã mới" || w.includes("xã mới")) {
      return false;
    }

    // Summary row is either labeled Total, IS the province name, or is empty
    return !w ||
      w === "total" ||
      w.includes("total") ||
      w.includes("tong cong") ||
      w.includes("tổng cộng") ||
      w.includes("tông cộng") ||
      w.includes("tổng số") ||
      w.includes("tong so") ||
      w === p ||
      w === "tc" ||
      w === "tc " ||
      w === "cong" ||
      w === "cộng";
  };

  // Helper to generate a standardized key for indexing and lookup
  const getStandardizedKey = (provinceRaw: string, wardRaw: string) => {
    const provNorm = normalizeLocationName(provinceRaw);
    let wardNorm = normalizeLocationName(wardRaw);

    if (isTotalLabel(wardRaw, provinceRaw)) {
      wardNorm = "total";
    }

    return provNorm + "|" + wardNorm;
  };

  // 4. Index Data Rows
  // Strategy: Index everything by province|ward
  const areaMap = new Map<string, any[]>();
  const volMap = new Map<string, any[]>();
  const valMap = new Map<string, any[]>();

  // Index Area
  for (let i = 2; i < areaValues.length; i++) {
    const row = areaValues[i];
    if (row && row.length >= 2) {
      areaMap.set(getStandardizedKey(row[0], row[1]), row);
    }
  }

  // Index Volume
  for (let i = 3; i < volumnValues.length; i++) {
    const row = volumnValues[i];
    if (row && row.length >= 2) {
      volMap.set(getStandardizedKey(row[0], row[1]), row);
    }
  }

  // Index Value
  for (let i = 4; i < valueValues.length; i++) {
    const row = valueValues[i];
    if (row && row.length >= 2) {
      valMap.set(getStandardizedKey(row[0], row[1]), row);
    }
  }

  const locations: ProcessedLocationData[] = [];

  // Start from row 2 (first data row of Area)
  for (let r = 2; r < areaValues.length; r++) {
    const areaRow = areaValues[r];
    if (!areaRow || areaRow.length < 2) continue;

    const province = (areaRow[0] || "").trim();
    const wardRaw = (areaRow[1] || "").trim();

    const isTotal = isTotalLabel(wardRaw, province);
    const ward = isTotal ? "Total" : wardRaw;

    const locKey = getStandardizedKey(province, wardRaw);
    const currentVolRow = volMap.get(locKey);
    const currentValRow = valMap.get(locKey);

    const location: ProcessedLocationData = {
      province,
      ward,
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

  const agents: AgentPoint[] = [];
  if (agentValues && agentValues.length > 1) {
    // New Header structure: STT, Id, Mã KH, Tên, Điện thoại, Mã Số Thuế, Nhân viên bán hàng, Khu vực, Địa chỉ, Vĩ Độ, Kinh Độ, Tỉnh mới, Xã mới
    for (let i = 1; i < agentValues.length; i++) {
      const row = agentValues[i];
      if (row && row.length >= 11) {
        const id = (row[1] || "").trim();
        const customerCode = (row[2] || "").trim();
        const name = (row[3] || "").trim() || "Chưa có tên";
        const phone = (row[4] || "").trim();
        const address = (row[8] || "").trim();
        const latStr = (row[9] || "").trim().replace(",", ".");
        const lngStr = (row[10] || "").trim().replace(",", ".");

        const lat = parseFloat(latStr);
        const lng = parseFloat(lngStr);

        // User defined location: Xã/Tỉnh mới (11) "Xã ...,Tỉnh ..."
        const locVal = (row[11] || "").trim();
        let ward = "";
        let province = "";
        if (locVal) {
          const parts = locVal.split(",");
          if (parts.length >= 1) ward = parts[0].trim();
          if (parts.length >= 2) province = parts[1].trim();
        }

        // Handle "khác", "chưa xác định" or empty
        const invalidTerms = ["khác", "khac", "chưa xác định", "chua xac dinh", "trống", ""];
        if (invalidTerms.includes(province.toLowerCase())) province = "";
        if (invalidTerms.includes(ward.toLowerCase())) ward = "";

        if (!isNaN(lat) && !isNaN(lng)) {
          agents.push({
            id,
            customerCode,
            name,
            province,
            ward,
            address,
            lat,
            lng,
            phone,
            info: "",
            note: "",
            image: ""
          });
        }
      }
    }
  }

  return { locations, productCatalog, agents };
}
