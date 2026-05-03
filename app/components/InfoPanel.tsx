"use client";

import { useEffect, useState } from "react";
import { Province, SelectedLocation } from "../types/administrative";
import {
  ProcessedLocationData,
  CropData,
  StageData,
  MedicineData,
  ProductInfo,
  AgentPoint,
} from "../types/sheet-data";
import { normalizeLocationName } from "../utils/location";
import { LocationIcon } from "@/app/components/icons/location";
import { getGoogleDriveDirectLink } from "../utils/drive";
import { formatNumber, formatCurrencyLarge } from "../utils/format";
import { CaretIcon } from "@/app/components/icons/caret";

interface InfoPanelProps {
  selectedLocation: SelectedLocation | null;
  sheetData: ProcessedLocationData[];
  provinces: Province[];
  productCatalog: Record<string, ProductInfo>;
  selectedCrop: string | null;
  agents?: AgentPoint[];
  hoveredAgentId?: string | null;
  onAgentHover?: (id: string | null) => void;
}

export default function InfoPanel({
  selectedLocation,
  sheetData,
  provinces,
  productCatalog,
  selectedCrop,
  agents,
  hoveredAgentId,
  onAgentHover,
}: InfoPanelProps) {
  const [match, setMatch] = useState<ProcessedLocationData | null>(null);
  const [activeCropIndex, setActiveCropIndex] = useState(0);
  const [isAgentsExpanded, setIsAgentsExpanded] = useState(true);

  useEffect(() => {
    if (!selectedLocation || !sheetData.length) {
      setMatch(null);
      return;
    }

    const selectedNameNormalized = normalizeLocationName(selectedLocation.name);
    const parentProvince = provinces.find(
      (p) => p.code === selectedLocation.provinceCode,
    );
    const provinceNameNormalized = parentProvince
      ? normalizeLocationName(parentProvince.name)
      : "";

    let found: ProcessedLocationData | null = null;
    if (selectedLocation.type === "province") {
      const provinceRows = sheetData.filter(
        (row) => normalizeLocationName(row.province) === selectedNameNormalized,
      );

      // 1. Strictly find the Total row for stats (Area, Volume, Opp)
      const totalRow =
        provinceRows.find((row) => row.ward === "Total") ||
        provinceRows.find((row) => {
          const w = (row.ward || "").toLowerCase().trim();
          return (
            w === "total" ||
            w.includes("total") ||
            w.includes("tổng cộng") ||
            w.includes("tong cong") ||
            w === "tc" ||
            w === "cong"
          );
        });

      if (totalRow) {
        found = {
          ...totalRow,
          // Force stats from TotalRow only
          totalArea: totalRow.totalArea,
          totalVolume: totalRow.totalVolume,
          opportunity: totalRow.opportunity,
          // For crops, we still prioritize TotalRow's crops, but empty is okay
          crops:
            totalRow.crops && totalRow.crops.length > 0 ? totalRow.crops : [],
        };
      } else {
        // Default to 0 if province not found in sheet
        found = {
          province: selectedLocation.name,
          ward: "Total",
          totalArea: "0",
          totalVolume: "0",
          opportunity: "0",
          crops: [],
        };
      }
    } else {
      // Find exact ward match
      found =
        sheetData.find((row) => {
          const rowProvince = normalizeLocationName(row.province);
          const rowWard = normalizeLocationName(row.ward);
          return (
            rowWard === selectedNameNormalized &&
            rowProvince === provinceNameNormalized
          );
        }) || null;

      // If still not found, treat as 0 values
      if (!found) {
        found = {
          province: parentProvince?.name || "",
          ward: selectedLocation.name,
          totalArea: "0",
          totalVolume: "0",
          opportunity: "0",
          crops: [],
        };
      }
    }

    if (found && found.crops) {
      found.crops = [...found.crops].sort((a, b) => {
        const numA = parseInt(a.name.match(/^(\d+)/)?.[1] ?? "");
        const numB = parseInt(b.name.match(/^(\d+)/)?.[1] ?? "");

        const hasA = !isNaN(numA);
        const hasB = !isNaN(numB);

        if (hasA && hasB) return numA - numB;
        if (hasA) return -1;
        if (hasB) return 1;
        return a.name.localeCompare(b.name, "vi");
      });
    }

    setMatch(found);

    // If there's a selected crop filter, find its index in the location's crops
    if (found && selectedCrop) {
      const idx = found.crops.findIndex((c) => c.name === selectedCrop);
      if (idx !== -1) {
        setActiveCropIndex(idx);
      } else {
        setActiveCropIndex(0);
      }
    } else {
      setActiveCropIndex(0);
    }
  }, [selectedLocation, sheetData, provinces, selectedCrop]);

  // agents prop is already filtered by parent
  const filteredAgents = agents || [];

  if (!selectedLocation) {
    return (
      <div className="flex flex-1 items-center justify-center p-8 bg-gray-50/50">
        <div className="text-center">
          <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4 text-gray-400">
            <LocationIcon className="w-8 h-8" />
          </div>
          <h3 className="text-gray-900 font-semibold">Chưa chọn địa điểm</h3>
          <p className="text-sm text-gray-500 mt-2 max-w-[240px] mx-auto leading-relaxed">
            Chọn một tỉnh hoặc xã trên bản đồ để xem dữ liệu nông nghiệp chi
            tiết.
          </p>
        </div>
      </div>
    );
  }

  const activeCrop = match?.crops[activeCropIndex];

  // Calculate total market value for active crop
  const totalMarketValue =
    activeCrop?.stages.reduce((acc, stage) => {
      return (
        acc +
        (stage.medicines?.reduce((mAcc, med) => {
          const val =
            typeof med.valueMarket === "string"
              ? parseFloat(med.valueMarket.replace(/[\.\,]/g, "")) || 0
              : med.valueMarket || 0;
          return mAcc + val;
        }, 0) || 0)
      );
    }, 0) || 0;

  return (
    <div className="flex-1 flex flex-col bg-white min-h-0">
      {/* Header */}
      <div className="p-3 border-b border-gray-100 bg-white sticky top-0 z-20 shadow-sm">
        <div className="space-y-1">
          <div className="grid grid-cols-2 gap-2">
            <div className="flex items-center justify-between bg-emerald-50/40 px-2 py-1.5 rounded-lg border border-emerald-100/50">
              <span className="text-[8px] text-emerald-700 font-bold uppercase">
                Diện tích
              </span>
              <div className="flex items-baseline gap-0.5">
                <span className="text-[11px] font-black text-emerald-900">
                  {formatNumber(match?.totalArea)}
                </span>
                <span className="text-[8px] font-bold text-emerald-500 uppercase">
                  ha
                </span>
              </div>
            </div>
            <div className="flex items-center justify-between bg-orange-50/40 px-2 py-1.5 rounded-lg border border-orange-100/50">
              <span className="text-[8px] text-orange-700 font-bold uppercase">
                Volume
              </span>
              <div className="flex items-baseline gap-0.5">
                <span className="text-[11px] font-black text-orange-900">
                  {formatNumber(match?.totalVolume)}
                </span>
                <span className="text-[8px] font-bold text-orange-500 uppercase">
                  l/kg
                </span>
              </div>
            </div>
          </div>
          <div className="flex items-center justify-between bg-blue-600 px-3 py-1.5 rounded-lg shadow-sm shadow-blue-100">
            <span className="text-[8px] text-blue-100 font-bold uppercase tracking-wider">
              Tiềm năng thị trường
            </span>
            <span className="text-sm font-black text-white leading-none">
              {match?.opportunity
                ? formatCurrencyLarge(match.opportunity)
                : "---"}
            </span>
          </div>
        </div>
      </div>

      {/* Crop Tabs */}
      {match && match.crops.length > 1 && (
        <div className="bg-white border-b border-gray-100 px-3 overflow-x-auto no-scrollbar flex items-center gap-2 py-2 sticky top-[header-height] z-10">
          {match.crops.map((crop, idx) => {
            const cleanName = crop.name.replace(/^[\d\s\.]+/, "").trim();
            const displayName =
              cleanName.charAt(0).toUpperCase() + cleanName.slice(1);
            return (
              <button
                key={idx}
                onClick={() => setActiveCropIndex(idx)}
                className={`flex-shrink-0 px-3 py-1.5 rounded-full text-[10px] font-bold transition-all duration-300 ${
                  activeCropIndex === idx
                    ? "bg-emerald-600 text-white shadow-lg shadow-emerald-200"
                    : "bg-gray-50 text-gray-500 hover:bg-gray-100"
                }`}
              >
                {displayName}
              </button>
            );
          })}
        </div>
      )}

      {/* Scrollable Content */}
      <div className="flex-1 overflow-y-auto bg-gray-50/30 overscroll-contain">
        {activeCrop ? (
          <div className="p-4 space-y-6">
            {/* Active Crop Summary */}
            <div className="border-b border-emerald-100 pb-2 space-y-1">
              <div className="flex items-center justify-between gap-4">
                <h3 className="text-sm font-black text-emerald-800 flex items-center gap-1.5">
                  <span className="text-base">🌱</span>{" "}
                  {(() => {
                    const clean = activeCrop.name
                      .replace(/^[\d\s\.]+/, "")
                      .trim();
                    return clean.charAt(0).toUpperCase() + clean.slice(1);
                  })()}
                </h3>
                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-1 text-gray-500">
                    <span className="text-[10px]" title="Tổng diện tích">
                      📐
                    </span>
                    <span className="text-[10px] font-bold">
                      {formatNumber(activeCrop.totalArea)} ha
                    </span>
                  </div>
                  {totalMarketValue > 0 && (
                    <div className="flex items-center gap-1 text-gray-500">
                      <span className="text-[10px]" title="Tổng giá trị">
                        💰
                      </span>
                      <span className="text-[10px] font-bold">
                        {formatCurrencyLarge(totalMarketValue)}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Stages for the active crop */}
            <div className="space-y-8">
              {activeCrop.stages
                .filter(
                  (stage: StageData) =>
                    (stage.solution && stage.solution.trim() !== "") ||
                    (stage.medicines && stage.medicines.length > 0),
                )
                .map((stage: StageData, sIdx: number) => (
                  <div
                    key={sIdx}
                    className="relative pl-4 border-l-2 border-emerald-100/50 space-y-4"
                  >
                    {/* Stage Name Badge */}
                    <div className="absolute -left-[11px] top-[5px] w-5 h-5 bg-emerald-500 rounded-full border-4 border-white shadow-md"></div>

                    <div className="flex items-center justify-between">
                      <h4 className="text-base font-black text-gray-900 uppercase tracking-tight">
                        {stage.name || "Giai đoạn chung"}
                      </h4>
                      {stage.totalArea && stage.totalArea !== "0" && (
                        <div className="text-right">
                          <span className="text-[7px] text-gray-400 font-bold uppercase block">
                            Diện tích
                          </span>
                          <span className="text-[11px] font-bold text-emerald-600">
                            {formatNumber(stage.totalArea)} ha
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Solutions Highlight */}
                    {stage.solution && (
                      <div className="bg-red-50/80 rounded-xl p-3 border border-red-100 shadow-sm">
                        <h5 className="text-[9px] font-black text-red-700 uppercase tracking-widest mb-1.5 flex items-center gap-1.5">
                          <span className="w-1.5 h-1.5 bg-red-500 rounded-full animate-pulse"></span>
                          Thực trạng & Cần giải pháp
                        </h5>
                        <p className="text-[11px] text-gray-800 leading-normal font-medium whitespace-pre-wrap">
                          {stage.solution}
                        </p>
                      </div>
                    )}

                    {/* Products Grid */}
                    {stage.medicines && stage.medicines.length > 0 && (
                      <div className="space-y-2">
                        <h5 className="text-[9px] font-black text-emerald-700 uppercase tracking-widest flex items-center gap-1.5">
                          <span className="w-1 h-2.5 bg-emerald-400 rounded-full"></span>
                          Sản phẩm khuyến nghị
                        </h5>
                        <div className="grid grid-cols-1 gap-2">
                          {[...stage.medicines]
                            .sort((a, b) => {
                              const pestA = a.pest || "";
                              const pestB = b.pest || "";

                              const numA = parseInt(pestA.match(/^(\d+)/)?.[1] || "");
                              const numB = parseInt(pestB.match(/^(\d+)/)?.[1] || "");

                              const hasA = !isNaN(numA);
                              const hasB = !isNaN(numB);

                              if (hasA && hasB) {
                                if (numA !== numB) return numA - numB;
                                return pestA.localeCompare(pestB, "vi");
                              }
                              if (hasA) return -1;
                              if (hasB) return 1;
                              return pestA.localeCompare(pestB, "vi");
                            })
                            .map((med: MedicineData, mIdx: number) => {
                              const prodInfo = productCatalog[med.name];
                              const directUrl = getGoogleDriveDirectLink(
                                prodInfo?.image || med.imageUrl,
                              );

                              return (
                                <div
                                  key={mIdx}
                                  className="bg-white rounded-xl border border-gray-100 shadow-sm hover:shadow-md transition-all duration-300 group overflow-hidden"
                                >
                                  <div className="flex">
                                    <div className="w-16 h-16 bg-gray-50 flex-shrink-0 flex items-center justify-center p-1.5 border-r border-gray-50">
                                      {directUrl ? (
                                        <img
                                          src={directUrl}
                                          alt={med.name}
                                          className="w-full h-full object-contain group-hover:scale-110 transition-transform duration-500"
                                          onError={(e) => {
                                            (e.target as HTMLImageElement).src =
                                              "https://placehold.co/80x80?text=Product";
                                          }}
                                        />
                                      ) : (
                                        <div className="text-xl">📦</div>
                                      )}
                                    </div>

                                    <div className="flex-1 p-2 flex flex-col justify-between">
                                      <div>
                                        <div className="text-[11px] font-black text-gray-900 group-hover:text-emerald-600 transition-colors uppercase leading-tight">
                                          {med.name}
                                        </div>
                                        {med.pest && (
                                          <div className="text-[8px] text-gray-500 font-medium line-clamp-1 italic leading-tight mt-0.5">
                                            {med.pest.replace(/^[\d\s\.]+/, "").trim()}
                                          </div>
                                        )}
                                        <div className="text-[8px] text-gray-400 font-bold mt-1 flex items-center gap-1">
                                          Giá:{" "}
                                          <span className="text-gray-600">
                                            {prodInfo?.price &&
                                            prodInfo.price !== "0"
                                              ? `${formatCurrencyLarge(prodInfo.price)}`
                                              : "L/H"}
                                          </span>
                                        </div>
                                      </div>

                                      <div className="grid grid-cols-2 gap-1 mt-1 font-bold">
                                        <div className="flex items-center justify-between bg-orange-50/50 px-1.5 py-0.5 rounded border border-orange-100/40 text-orange-700">
                                          <span className="text-[7px] uppercase tracking-tighter opacity-70">
                                            Vol
                                          </span>
                                          <span className="text-[9px]">
                                            {formatNumber(med.volume)}
                                          </span>
                                        </div>
                                        <div className="flex items-center justify-between bg-blue-50/50 px-1.5 py-0.5 rounded border border-blue-100/40 text-blue-700">
                                          <span className="text-[7px] uppercase tracking-tighter opacity-70">
                                            Val
                                          </span>
                                          <span className="text-[9px]">
                                            {med.valueMarket
                                              ? formatCurrencyLarge(
                                                  med.valueMarket,
                                                )
                                              : "0"}
                                          </span>
                                        </div>
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              );
                            },
                          )}
                        </div>
                      </div>
                    )}

                    {/* Opportunity Summary for Province/Ward if available */}
                    {stage.opportunity && stage.opportunity !== "0" && (
                      <div className="bg-emerald-900 text-white rounded-xl p-3 shadow-lg shadow-emerald-900/10">
                        <div className="text-[8px] font-black text-emerald-300 uppercase tracking-widest mb-0.5 flex items-center justify-between">
                          <span>Toàn bộ thị trường giai đoạn</span>
                          <span className="bg-emerald-500 px-1.5 py-0.5 rounded text-white text-[7px]">
                            Hot
                          </span>
                        </div>
                        <div className="flex items-baseline gap-1.5">
                          <span className="text-lg font-black">
                            {stage.opportunity
                              ? formatCurrencyLarge(stage.opportunity)
                              : "---"}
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
            <div className="w-24 h-24 bg-gray-50 rounded-3xl flex items-center justify-center mx-auto mb-8 text-5xl grayscale opacity-50">
              🌾
            </div>
            <h4 className="text-gray-900 font-black text-xl mb-3">
              Chưa có dữ liệu giải pháp
            </h4>
            <p className="text-sm text-gray-400 leading-relaxed max-w-[260px] mx-auto">
              Hệ thống chưa ghi nhận giải pháp cụ thể cho{" "}
              <span className="font-bold text-gray-700">
                {selectedLocation.name}
              </span>{" "}
              ở khu vực này.
            </p>
          </div>
        )}
      </div>

      {/* Sticky Agents Footer */}
      {filteredAgents && filteredAgents.length > 0 && (
        <div
          className="bg-white border-t border-gray-200 flex flex-col shrink-0"
          style={{ maxHeight: isAgentsExpanded ? "33.333333%" : "auto" }}
        >
          <div
            className="px-4 py-2 bg-gray-50 border-b border-gray-100 flex items-center justify-between sticky top-0 shadow-sm z-10 cursor-pointer hover:bg-gray-100 transition-colors"
            onClick={() => setIsAgentsExpanded(!isAgentsExpanded)}
          >
            <h4 className="font-bold text-gray-800 text-xs uppercase tracking-wider select-none">
              Đại lý khu vực ({filteredAgents.length})
            </h4>
            <div className="p-1 rounded-md text-gray-500 hover:bg-gray-200 transition-colors">
              <CaretIcon
                className={`w-4 h-4 transition-transform duration-300 ${isAgentsExpanded ? "rotate-180" : ""}`}
              />
            </div>
          </div>
          {isAgentsExpanded && (
            <div className="overflow-y-auto px-5 py-3 no-scrollbar">
              <ol className="list-decimal pl-2 space-y-3 text-[12px]">
                {filteredAgents.map((agent, idx) => (
                  <li
                    key={idx}
                    className={`transition-all cursor-pointer marker:font-bold ${hoveredAgentId === agent.id ? "text-red-600 font-medium" : "text-gray-700 hover:text-red-500"}`}
                    onMouseEnter={() => onAgentHover?.(agent.id)}
                    onMouseLeave={() => onAgentHover?.(null)}
                  >
                    <div className="flex flex-col gap-0.5">
                      <span className="font-bold text-[13px]">
                        {agent.name}
                      </span>
                      <div className="text-[11px] opacity-90 leading-relaxed italic">
                        {agent.address}
                        {agent.phone && (
                          <span className="ml-1 not-italic font-bold text-blue-600">
                            ({agent.phone})
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-1.5 mt-0.5">
                        {agent.ward && (
                          <span className="text-[9px] bg-emerald-50 text-emerald-700 px-1.5 py-0.5 rounded border border-emerald-100/50 font-bold uppercase tracking-tight">
                            {agent.ward}
                          </span>
                        )}
                        {agent.province && (
                          <span className="text-[9px] bg-blue-50 text-blue-700 px-1.5 py-0.5 rounded border border-blue-100/50 font-bold uppercase tracking-tight">
                            {agent.province}
                          </span>
                        )}
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      )}

      {/* Footer */}
      <div className="p-2 bg-gray-50 border-t border-gray-100 shrink-0">
        <p className="text-[8px] text-gray-400 text-center font-bold uppercase tracking-widest italic leading-none">
          &copy; 2026 - VFC-Crops map v2.1
        </p>
      </div>
    </div>
  );
}
