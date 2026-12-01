export type HeatmapMetric = "val" | "vol" | "area" | "valPerHa" | "whitespace";

export interface MapFilterCrop {
  id: string;
  code: string;
  label: string;
  cropGroup: string;
  isKtcb: boolean;
  hasRegimen: boolean;
  sortOrder: number;
}

export interface MapFilterProduct {
  id: string;
  name: string;
  productGroup: string;
  packaging: string | null;
  imageUrl: string | null;
  price: number;
}

export interface MapFiltersResponse {
  dataset: {
    id: string;
    label: string;
    updatedAt: string;
    totals?: {
      cropAreaHa: number;
      vol: number;
      val: number;
    };
  } | null;
  cropGroups: string[];
  crops: MapFilterCrop[];
  productGroups: string[];
  products: MapFilterProduct[];
  regions: string[];
  salesPersons: string[];
}

export interface ProvinceSummaryItem {
  code: string;
  name: string;
  cropAreaHa: number;
  cultivatedHa: number;
  vol: number;
  val: number;
  valPerHa: number;
  wardCount: number;
  agentCount: number;
}

export interface MapSummaryResponse {
  month: number;
  isProductFiltered: boolean;
  totals: {
    cropAreaHa: number;
    cultivatedHa: number;
    vol: number;
    val: number;
    volM: number[];
    valM: number[];
  };
  provinces: ProvinceSummaryItem[];
}

export interface StageMedicineItem {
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

export interface CropStageDetail {
  stageCode: string;
  stageName: string;
  pests: string[];
  medicines: StageMedicineItem[];
}

export interface LocationCropDetail {
  cropId: string;
  code: string;
  name: string;
  cropGroup: string;
  isKtcb: boolean;
  hasRegimen: boolean;
  cropAreaHa: number;
  cultivatedHa: number;
  vol: number;
  val: number;
  volM: number[];
  valM: number[];
  wardCount?: number;
  stages: CropStageDetail[];
  products?: {
    productId: string;
    name: string;
    productGroup: string;
    packaging: string | null;
    imageUrl: string | null;
    price: number;
    vol: number;
    val: number;
    volM: number[];
    valM: number[];
  }[];
}

export interface WardSummaryItem {
  code: string;
  name: string;
  cropAreaHa: number;
  cultivatedHa: number;
  vol: number;
  val: number;
  valPerHa: number;
  agentCount: number;
}

export interface ProductGroupStat {
  productGroup: string;
  vol: number;
  val: number;
}

export interface ProvinceDetailResponse {
  province: { code: string; name: string };
  month: number;
  totals: {
    cropAreaHa: number;
    cultivatedHa: number;
    vol: number;
    val: number;
    volM: number[];
    valM: number[];
    agentCount: number;
    wardCount: number;
  };
  productGroupBreakdown: ProductGroupStat[];
  crops: LocationCropDetail[];
  wards: WardSummaryItem[];
  unmappedSummary: { cropAreaHa: number; vol: number; val: number } | null;
}

export interface WardDetailResponse {
  ward: {
    code: string;
    name: string;
    provinceCode: string;
    provinceName: string;
  };
  month: number;
  productsAreAnnualNote: boolean;
  totals: {
    cropAreaHa: number;
    cultivatedHa: number;
    vol: number;
    val: number;
    volM: number[];
    valM: number[];
    agentCount: number;
  };
  productGroupBreakdown: ProductGroupStat[];
  crops: LocationCropDetail[];
}

export interface DbAgentPoint {
  id: string;
  customerCode: string;
  name: string;
  phone: string;
  address: string;
  region: string;
  salesPerson: string;
  lat: number;
  lng: number;
  provinceCode: string | null;
  wardCode: string | null;
  province: string;
  ward: string;
}
