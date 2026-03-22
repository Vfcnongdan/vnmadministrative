export interface MedicineData {
    name: string;
    volume: string;
    valueMarket: string;
    imageUrl?: string;
    pest?: string;
}

export interface StageData {
    name: string;
    medicines: MedicineData[];
    totalArea?: string;
    opportunity?: string;
    pests: string[];
    solution?: string; // Information about the solution/pests for this stage
}

export interface CropData {
    name: string;
    totalArea: string;
    opportunity?: string;
    totalVolume?: string;
    stages: StageData[];
}

export interface ProcessedLocationData {
    province: string;
    ward: string;
    totalArea: string;
    opportunity: string;
    totalVolume?: string;
    crops: CropData[];
    rawValues?: string[];
}

export interface ProductInfo {
    image: string;
    price: string;
}

export interface AgentPoint {
    id: string;
    customerCode?: string;
    name: string;
    province: string;
    ward: string;
    address: string;
    lat: number;
    lng: number;
    phone: string;
    salesPerson?: string;
    taxId?: string;
    region?: string;
    info?: string;
    note?: string;
    image?: string;
}

export interface SheetResult {
    locations: ProcessedLocationData[];
    productCatalog: Record<string, ProductInfo>;
    agents?: AgentPoint[];
}

export interface SheetData {
    [key: string]: string;
}

