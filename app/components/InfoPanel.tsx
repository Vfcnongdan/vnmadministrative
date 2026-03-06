"use client";

import { useEffect, useState } from "react";
import { Province, SelectedLocation } from "../types/administrative";
import { ProcessedLocationData, CropData, StageData, MedicineData, ProductInfo } from "../types/sheet-data";
import { normalizeLocationName } from "../utils/location";
import { LocationIcon } from "@/public/icon/location";
import { getGoogleDriveDirectLink } from "../utils/drive";
import { formatNumber, formatCurrencyLarge } from "../utils/format";

interface InfoPanelProps {
  selectedLocation: SelectedLocation | null;
  sheetData: ProcessedLocationData[];
  provinces: Province[];
  productCatalog: Record<string, ProductInfo>;
  selectedCrop: string | null;
}

export default function InfoPanel({ selectedLocation, sheetData, provinces, productCatalog, selectedCrop }: InfoPanelProps) {
  const [match, setMatch] = useState<ProcessedLocationData | null>(null);
  const [activeCropIndex, setActiveCropIndex] = useState(0);

  useEffect(() => {
    if (!selectedLocation || !sheetData.length) {
      setMatch(null);
      return;
    }

    const selectedNameNormalized = normalizeLocationName(selectedLocation.name);
    const parentProvince = provinces.find(p => p.code === selectedLocation.provinceCode);
    const provinceNameNormalized = parentProvince ? normalizeLocationName(parentProvince.name) : "";

    let found: ProcessedLocationData | null = null;
    if (selectedLocation.type === "province") {
      const provinceRows = sheetData.filter(
        (row) => normalizeLocationName(row.province) === selectedNameNormalized
      );

      // 1. Strictly find the Total row for stats (Area, Volume, Opp)
      const totalRow = provinceRows.find((row) => row.ward === "Total") ||
        provinceRows.find((row) => {
          const w = (row.ward || "").toLowerCase().trim();
          return w === "total" || w.includes("total") || w.includes("tổng cộng") || w.includes("tong cong") || w === "tc" || w === "cong";
        });

      if (totalRow) {
        found = {
          ...totalRow,
          // Force stats from TotalRow only
          totalArea: totalRow.totalArea,
          totalVolume: totalRow.totalVolume,
          opportunity: totalRow.opportunity,
          // For crops, we still prioritize TotalRow's crops, but empty is okay
          crops: (totalRow.crops && totalRow.crops.length > 0) ? totalRow.crops : []
        };
      } else {
        // Default to 0 if province not found in sheet
        found = {
          province: selectedLocation.name,
          ward: "Total",
          totalArea: "0",
          totalVolume: "0",
          opportunity: "0",
          crops: []
        };
      }
    } else {
      // Find exact ward match
      found = sheetData.find((row) => {
        const rowProvince = normalizeLocationName(row.province);
        const rowWard = normalizeLocationName(row.ward);
        return rowWard === selectedNameNormalized && rowProvince === provinceNameNormalized;
      }) || null;

      // If still not found, treat as 0 values
      if (!found) {
        found = {
          province: parentProvince?.name || "",
          ward: selectedLocation.name,
          totalArea: "0",
          totalVolume: "0",
          opportunity: "0",
          crops: []
        };
      }
    }

    setMatch(found);

    // If there's a selected crop filter, find its index in the location's crops
    if (found && selectedCrop) {
      const idx = found.crops.findIndex(c => c.name === selectedCrop);
      if (idx !== -1) {
        setActiveCropIndex(idx);
      } else {
        setActiveCropIndex(0);
      }
    } else {
      setActiveCropIndex(0);
    }
  }, [selectedLocation, sheetData, provinces, selectedCrop]);

  if (!selectedLocation) {
    return (
      <div className="h-full flex items-center justify-center p-8 bg-gray-50/50">
        <div className="text-center">
          <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4 text-gray-400">
            <LocationIcon className="w-8 h-8" />
          </div>
          <h3 className="text-gray-900 font-semibold">Chưa chọn địa điểm</h3>
          <p className="text-sm text-gray-500 mt-2 max-w-[240px] mx-auto leading-relaxed">Chọn một tỉnh hoặc xã trên bản đồ để xem dữ liệu nông nghiệp chi tiết.</p>
        </div>
      </div>
    );
  }

  const activeCrop = match?.crops[activeCropIndex];

  return (
    <div className="h-full flex flex-col bg-white">
      {/* Header */}
      <div className="p-6 border-b border-gray-100 bg-white sticky top-0 z-20 shadow-sm">
        <div className="inline-flex items-center gap-2 px-2.5 py-1 bg-blue-50 text-blue-700 text-[10px] font-bold uppercase tracking-widest rounded-md mb-3">
          <span className="w-1.5 h-1.5 bg-blue-600 rounded-full"></span>
          Thông tin khu vực
        </div>
        <h2 className="text-2xl font-black text-gray-900 tracking-tight leading-tight mb-4">{selectedLocation.name}</h2>

        <div className="space-y-1.5">
          <div className="grid grid-cols-2 gap-2">
            <div className="flex items-center justify-between bg-emerald-50/40 px-2 py-1.5 rounded-lg border border-emerald-100/50">
              <span className="text-[8px] text-emerald-700 font-bold uppercase">Diện tích</span>
              <div className="flex items-baseline gap-0.5">
                <span className="text-[11px] font-black text-emerald-900">{formatNumber(match?.totalArea)}</span>
                <span className="text-[8px] font-bold text-emerald-500 uppercase">ha</span>
              </div>
            </div>
            <div className="flex items-center justify-between bg-orange-50/40 px-2 py-1.5 rounded-lg border border-orange-100/50">
              <span className="text-[8px] text-orange-700 font-bold uppercase">Volume</span>
              <div className="flex items-baseline gap-0.5">
                <span className="text-[11px] font-black text-orange-900">{formatNumber(match?.totalVolume)}</span>
                <span className="text-[8px] font-bold text-orange-500 uppercase">l/kg</span>
              </div>
            </div>
          </div>
          <div className="flex items-center justify-between bg-blue-600 px-3 py-2 rounded-xl shadow-sm shadow-blue-100">
            <span className="text-[9px] text-blue-100 font-bold uppercase tracking-wider">Tiềm năng thị trường</span>
            <span className="text-sm font-black text-white leading-none">
              {match?.opportunity ? formatCurrencyLarge(match.opportunity) : "---"}
            </span>
          </div>
        </div>
      </div>

      {/* Crop Tabs */}
      {match && match.crops.length > 1 && (
        <div className="bg-white border-b border-gray-100 px-4 overflow-x-auto no-scrollbar flex items-center gap-2 py-3 sticky top-[header-height] z-10">
          {match.crops.map((crop, idx) => (
            <button
              key={idx}
              onClick={() => setActiveCropIndex(idx)}
              className={`flex-shrink-0 px-4 py-2 rounded-full text-xs font-bold transition-all duration-300 ${activeCropIndex === idx
                ? "bg-emerald-600 text-white shadow-lg shadow-emerald-200"
                : "bg-gray-50 text-gray-500 hover:bg-gray-100"
                }`}
            >
              {crop.name}
            </button>
          ))}
        </div>
      )}

      {/* Scrollable Content */}
      <div className="flex-1 overflow-y-auto bg-gray-50/30 overscroll-contain">

        {activeCrop ? (
          <div className="p-6 space-y-10">
            {/* Active Crop Summary */}
            <div className="flex items-center justify-between border-b-2 border-emerald-100 pb-3">
              <h3 className="text-xl font-black text-emerald-800 flex items-center gap-2">
                <span className="text-2xl">🌱</span> {activeCrop.name}
              </h3>
              <div className="text-right">
                <span className="text-[10px] text-gray-400 font-bold uppercase">Tổng diện tích</span>
                <div className="text-sm font-bold text-gray-900">{formatNumber(activeCrop.totalArea)} ha</div>
              </div>
            </div>

            {/* Stages for the active crop */}
            <div className="space-y-12">
              {activeCrop.stages.map((stage: StageData, sIdx: number) => (
                <div key={sIdx} className="relative pl-6 border-l-2 border-emerald-100/50 space-y-6">
                  {/* Stage Name Badge */}
                  <div className="absolute -left-[11px] top-0 w-5 h-5 bg-emerald-500 rounded-full border-4 border-white shadow-md"></div>

                  <div className="flex items-center justify-between">
                    <h4 className="text-lg font-black text-gray-900 uppercase tracking-tight">
                      {stage.name || "Giai đoạn chung"}
                    </h4>
                    <div className="text-right">
                      <span className="text-[8px] text-gray-400 font-bold uppercase block">Diện tích</span>
                      <span className="text-xs font-bold text-emerald-600">{formatNumber(stage.totalArea)} ha</span>
                    </div>
                  </div>

                  {/* Solutions Highlight */}
                  {stage.solution && (
                    <div className="bg-red-50/80 rounded-2xl p-4 border border-red-100 shadow-sm">
                      <h5 className="text-[10px] font-black text-red-700 uppercase tracking-widest mb-2 flex items-center gap-2">
                        <span className="w-1.5 h-1.5 bg-red-500 rounded-full animate-pulse"></span>
                        Thực trạng & Cần giải pháp
                      </h5>
                      <p className="text-xs text-gray-800 leading-relaxed font-medium whitespace-pre-wrap">
                        {stage.solution}
                      </p>
                    </div>
                  )}

                  {/* Products Grid */}
                  <div className="space-y-3">
                    <h5 className="text-[10px] font-black text-emerald-700 uppercase tracking-widest flex items-center gap-2">
                      <span className="w-1 h-3 bg-emerald-400 rounded-full"></span>
                      Sản phẩm khuyến nghị
                    </h5>
                    <div className="grid grid-cols-1 gap-4">
                      {stage.medicines.map((med: MedicineData, mIdx: number) => {
                        const prodInfo = productCatalog[med.name];
                        const directUrl = getGoogleDriveDirectLink(prodInfo?.image || med.imageUrl);

                        return (
                          <div key={mIdx} className="bg-white rounded-2xl border border-gray-100 shadow-sm hover:shadow-xl transition-all duration-300 group overflow-hidden">
                            <div className="flex">
                              <div className="w-24 h-24 bg-gray-50 flex-shrink-0 flex items-center justify-center p-2 border-r border-gray-50">
                                {directUrl ? (
                                  <img
                                    src={directUrl}
                                    alt={med.name}
                                    className="w-full h-full object-contain group-hover:scale-110 transition-transform duration-500"
                                    onError={(e) => {
                                      (e.target as HTMLImageElement).src = "https://placehold.co/120x120?text=Product";
                                    }}
                                  />
                                ) : (
                                  <div className="text-3xl">📦</div>
                                )}
                              </div>

                              <div className="flex-1 p-3 flex flex-col justify-between">
                                <div>
                                  <div className="text-[13px] font-black text-gray-900 group-hover:text-emerald-600 transition-colors uppercase leading-tight mb-1">
                                    {med.name}
                                  </div>
                                  {med.pest && (
                                    <div className="text-[9px] text-gray-500 font-medium line-clamp-2 italic mb-1 leading-tight">
                                      {med.pest}
                                    </div>
                                  )}
                                  <div className="text-[9px] text-gray-400 font-bold mb-2 flex items-center gap-1">
                                    Giá: <span className="text-gray-600">{prodInfo?.price && prodInfo.price !== "0" ? `${formatCurrencyLarge(prodInfo.price)}` : "Liên hệ"}</span>
                                  </div>
                                </div>

                                <div className="space-y-1 mt-auto font-bold">
                                  <div className="flex items-center justify-between bg-orange-50/50 px-2 py-0.5 rounded border border-orange-100/40 text-orange-700">
                                    <span className="text-[8px] uppercase tracking-tighter opacity-70">Volume</span>
                                    <span className="text-[10px]">{formatNumber(med.volume)} <span className="text-[7px]">l/kg</span></span>
                                  </div>
                                  <div className="flex items-center justify-between bg-blue-50/50 px-2 py-0.5 rounded border border-blue-100/40 text-blue-700">
                                    <span className="text-[8px] uppercase tracking-tighter opacity-70">Tiềm năng</span>
                                    <span className="text-[10px]">{med.valueMarket ? formatCurrencyLarge(med.valueMarket) : "0"}</span>
                                  </div>
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Opportunity Summary for Province/Ward if available */}
                  {stage.opportunity && stage.opportunity !== "0" && (
                    <div className="bg-emerald-900 text-white rounded-2xl p-5 shadow-lg shadow-emerald-900/10">
                      <div className="text-[10px] font-black text-emerald-300 uppercase tracking-widest mb-1 flex items-center justify-between">
                        <span>Toàn bộ thị trường giai đoạn</span>
                        <span className="bg-emerald-500 px-2 py-0.5 rounded text-white text-[8px]">Hot</span>
                      </div>
                      <div className="flex items-baseline gap-2">
                        <span className="text-2xl font-black">
                          {stage.opportunity ? formatCurrencyLarge(stage.opportunity) : "---"}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="py-24 px-8 text-center bg-transparent">
            <div className="w-24 h-24 bg-gray-50 rounded-3xl flex items-center justify-center mx-auto mb-8 text-5xl grayscale opacity-50">🌾</div>
            <h4 className="text-gray-900 font-black text-xl mb-3">Chưa có dữ liệu giải pháp</h4>
            <p className="text-sm text-gray-400 leading-relaxed max-w-[260px] mx-auto">
              Hệ thống chưa ghi nhận giải pháp cụ thể cho <span className="font-bold text-gray-700">{selectedLocation.name}</span> ở khu vực này.
            </p>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="p-4 bg-gray-50 border-t border-gray-100">
        <p className="text-[9px] text-gray-400 text-center font-bold uppercase tracking-widest italic leading-none">
          &copy; 2026 - VFC-Crops map v2.1
        </p>
      </div>
    </div>
  );
}
