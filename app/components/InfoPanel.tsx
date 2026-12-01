"use client";

import { useEffect, useState } from "react";
import { SelectedLocation } from "../types/administrative";
import {
  DbAgentPoint,
  LocationCropDetail,
  ProvinceDetailResponse,
  WardDetailResponse,
} from "../types/map-data";
import { LocationIcon } from "@/app/components/icons/location";
import { CaretIcon } from "@/app/components/icons/caret";
import { getGoogleDriveDirectLink } from "../utils/drive";
import { formatCurrencyLarge, formatNumber } from "../utils/format";
import MonthlyChart from "./MonthlyChart";

interface InfoPanelProps {
  selectedLocation: SelectedLocation | null;
  provinceDetail: ProvinceDetailResponse | null;
  wardDetail: WardDetailResponse | null;
  isLoading: boolean;
  selectedCropId: string;
  selectedMonth: number;
  onSelectMonth: (month: number) => void;
  agents: DbAgentPoint[];
  hoveredAgentId?: string | null;
  onAgentHover?: (id: string | null) => void;
}

const PG_COLORS: Record<string, string> = {
  "Trừ bệnh": "bg-emerald-500",
  "Trừ sâu": "bg-rose-500",
  "Dinh dưỡng": "bg-blue-500",
  "Trừ cỏ": "bg-amber-500",
  "Trừ ốc": "bg-purple-500",
};

export default function InfoPanel({
  selectedLocation,
  provinceDetail,
  wardDetail,
  isLoading,
  selectedCropId,
  selectedMonth,
  onSelectMonth,
  agents,
  hoveredAgentId,
  onAgentHover,
}: InfoPanelProps) {
  const [activeCropIndex, setActiveCropIndex] = useState(0);
  const [isAgentsExpanded, setIsAgentsExpanded] = useState(true);

  const isWard = selectedLocation?.type === "ward";
  const detail = isWard ? wardDetail : provinceDetail;
  const crops: LocationCropDetail[] = detail?.crops ?? [];

  useEffect(() => {
    if (selectedCropId && crops.length > 0) {
      const idx = crops.findIndex((c) => c.cropId === selectedCropId);
      setActiveCropIndex(idx !== -1 ? idx : 0);
    } else {
      setActiveCropIndex(0);
    }
  }, [selectedLocation, selectedCropId, crops.length]);

  if (!selectedLocation) {
    return (
      <div className="flex flex-1 items-center justify-center p-8 bg-gray-50/50">
        <div className="text-center">
          <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4 text-gray-400">
            <LocationIcon className="w-8 h-8" />
          </div>
          <h3 className="text-gray-900 font-semibold">Chưa chọn địa điểm</h3>
          <p className="text-sm text-gray-500 mt-2 max-w-[240px] mx-auto leading-relaxed">
            Chọn một tỉnh hoặc xã trên bản đồ để xem dữ liệu nông nghiệp, mùa vụ 12 tháng và sản phẩm khuyến nghị.
          </p>
        </div>
      </div>
    );
  }

  if (isLoading || !detail) {
    return (
      <div className="flex flex-1 items-center justify-center p-8 bg-gray-50/30">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs text-gray-500 font-medium">Đang tải dữ liệu...</p>
        </div>
      </div>
    );
  }

  const activeCrop = crops[activeCropIndex];
  const pgTotalVal = detail.productGroupBreakdown.reduce((s, p) => s + p.val, 0);

  return (
    <div className="flex-1 flex flex-col bg-white min-h-0">
      {/* Header KPIs */}
      <div className="p-3 border-b border-gray-100 bg-white sticky top-0 z-20 shadow-sm space-y-1.5">
        <div className="grid grid-cols-2 gap-1.5">
          <div className="bg-emerald-50/50 px-2.5 py-1.5 rounded-lg border border-emerald-100/60">
            <span className="text-[8px] text-emerald-700 font-bold uppercase block">
              DT cây trồng
            </span>
            <div className="flex items-baseline gap-1">
              <span className="text-[12px] font-black text-emerald-900">
                {formatNumber(Math.round(detail.totals.cropAreaHa))}
              </span>
              <span className="text-[8px] font-bold text-emerald-500">ha</span>
            </div>
            <span className="text-[8px] text-emerald-600/80 block">
              Canh tác: {formatNumber(Math.round(detail.totals.cultivatedHa))} ha
            </span>
          </div>

          <div className="bg-orange-50/50 px-2.5 py-1.5 rounded-lg border border-orange-100/60">
            <span className="text-[8px] text-orange-700 font-bold uppercase block">
              Volume {selectedMonth > 0 ? `(T${selectedMonth})` : "(Năm)"}
            </span>
            <div className="flex items-baseline gap-1">
              <span className="text-[12px] font-black text-orange-900">
                {formatNumber(Math.round(detail.totals.vol))}
              </span>
              <span className="text-[8px] font-bold text-orange-500">l/kg</span>
            </div>
            <span className="text-[8px] text-orange-600/80 block">
              Đại lý C2: {detail.totals.agentCount}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between bg-blue-600 px-3 py-1.5 rounded-lg shadow-sm shadow-blue-100">
          <span className="text-[8px] text-blue-100 font-bold uppercase tracking-wider">
            Tiềm năng thị trường {selectedMonth > 0 ? `• Tháng ${selectedMonth}` : "• Cả năm"}
          </span>
          <span className="text-sm font-black text-white leading-none">
            {formatCurrencyLarge(detail.totals.val)}
          </span>
        </div>
      </div>

      {/* Crop Tabs */}
      {crops.length > 0 && (
        <div className="bg-white border-b border-gray-100 px-3 overflow-x-auto no-scrollbar flex items-center gap-1.5 py-2 shrink-0">
          {crops.map((crop, idx) => {
            const cleanName = crop.name.replace(/^[\d\s.]+/, "").trim();
            return (
              <button
                key={crop.cropId}
                type="button"
                onClick={() => setActiveCropIndex(idx)}
                className={`flex-shrink-0 px-2.5 py-1 rounded-full text-[10px] font-bold transition-all ${
                  activeCropIndex === idx
                    ? "bg-emerald-600 text-white shadow-sm"
                    : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                }`}
              >
                {cleanName}
                {crop.isKtcb ? " (KTCB)" : ""}
              </button>
            );
          })}
        </div>
      )}

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto bg-gray-50/30 overscroll-contain p-3 space-y-4">
        {/* 12-Month Seasonality Chart (Location or Active Crop) */}
        <MonthlyChart
          valM={activeCrop ? activeCrop.valM : detail.totals.valM}
          volM={activeCrop ? activeCrop.volM : detail.totals.volM}
          selectedMonth={selectedMonth}
          onSelectMonth={onSelectMonth}
          title={
            activeCrop
              ? `Mùa vụ 12 tháng • ${activeCrop.name.replace(/^[\d\s.]+/, "").trim()}`
              : "Mùa vụ 12 tháng (Tổng)"
          }
        />

        {/* 5 Product Group Breakdown */}
        {pgTotalVal > 0 && (
          <div className="bg-white rounded-xl border border-gray-100 p-3 shadow-sm space-y-2">
            <span className="text-[10px] font-black text-gray-600 uppercase tracking-wider block">
              Tỷ trọng nhóm sản phẩm
            </span>
            <div className="flex h-2.5 rounded-full overflow-hidden bg-gray-100">
              {detail.productGroupBreakdown.map((pg) => {
                const pct = (pg.val / pgTotalVal) * 100;
                if (pct <= 0) return null;
                return (
                  <div
                    key={pg.productGroup}
                    style={{ width: `${pct}%` }}
                    title={`${pg.productGroup}: ${pct.toFixed(1)}% (${formatCurrencyLarge(pg.val)})`}
                    className={PG_COLORS[pg.productGroup] || "bg-gray-400"}
                  />
                );
              })}
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-1">
              {detail.productGroupBreakdown.map((pg) => {
                const pct = (pg.val / pgTotalVal) * 100;
                return (
                  <div key={pg.productGroup} className="flex items-center gap-1 text-[9px] text-gray-600">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        PG_COLORS[pg.productGroup] || "bg-gray-400"
                      }`}
                    />
                    <span className="font-bold">{pg.productGroup}:</span>
                    <span>{pct.toFixed(0)}%</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Unmapped wards note for Province */}
        {!isWard && provinceDetail?.unmappedSummary && (
          <div className="bg-amber-50 border border-amber-200/70 rounded-xl p-2.5 text-[10px] text-amber-800">
            <strong>Lưu ý địa giới:</strong> Đã cộng gộp{" "}
            <strong>{formatNumber(Math.round(provinceDetail.unmappedSummary.cropAreaHa))} ha</strong>{" "}
            ({formatCurrencyLarge(provinceDetail.unmappedSummary.val)}) từ các xã chưa khớp bản đồ vào tổng tỉnh.
          </div>
        )}

        {/* Active Crop Details */}
        {activeCrop ? (
          <div className="space-y-4">
            <div className="bg-white rounded-xl border border-emerald-100 p-3 shadow-sm space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-black text-emerald-800 flex items-center gap-1.5">
                  <span>🌱</span>
                  {activeCrop.name.replace(/^[\d\s.]+/, "").trim()}
                </h3>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">
                  {activeCrop.cropGroup}
                </span>
              </div>

              {activeCrop.isKtcb && (
                <div className="text-[10px] bg-amber-50 text-amber-800 border border-amber-200 px-2 py-1 rounded-lg font-medium">
                  Sầu riêng tơ (KTCB – chưa cho trái) • Tách riêng khỏi Sầu riêng kinh doanh
                </div>
              )}

              <div className="grid grid-cols-3 gap-1.5 pt-1 text-[10px]">
                <div className="bg-gray-50 rounded px-2 py-1">
                  <span className="text-gray-400 block text-[8px] uppercase">DT cây trồng</span>
                  <span className="font-bold text-gray-800">
                    {formatNumber(Math.round(activeCrop.cropAreaHa))} ha
                  </span>
                </div>
                <div className="bg-gray-50 rounded px-2 py-1">
                  <span className="text-gray-400 block text-[8px] uppercase">DT canh tác</span>
                  <span className="font-bold text-gray-800">
                    {formatNumber(Math.round(activeCrop.cultivatedHa))} ha
                  </span>
                </div>
                <div className="bg-gray-50 rounded px-2 py-1">
                  <span className="text-gray-400 block text-[8px] uppercase">Val</span>
                  <span className="font-bold text-blue-700">
                    {formatCurrencyLarge(activeCrop.val)}
                  </span>
                </div>
              </div>
            </div>

            {/* Ward note when filtering by month */}
            {isWard && wardDetail?.productsAreAnnualNote && activeCrop.stages.length > 0 && (
              <div className="text-[10px] text-blue-700 bg-blue-50 border border-blue-100 rounded-lg px-2.5 py-1.5">
                Chi tiết sản phẩm cấp xã hiển thị tổng <strong>cả năm</strong> (lọc theo tháng áp dụng cho tổng diện tích/Vol/Val của xã và chi tiết cấp tỉnh).
              </div>
            )}

            {/* If no regimen (17 crops "Đang cập nhật") */}
            {!activeCrop.hasRegimen || activeCrop.stages.length === 0 ? (
              <div className="bg-white rounded-xl border border-dashed border-gray-200 p-4 text-center text-xs text-gray-500">
                <p className="font-bold text-gray-700">Đang cập nhật quy trình</p>
                <p className="text-[11px] mt-1">
                  Cây trồng này đã có dữ liệu diện tích ({formatNumber(Math.round(activeCrop.cropAreaHa))} ha), chưa có quy trình sản phẩm.
                </p>
              </div>
            ) : (
              <div className="space-y-5">
                {activeCrop.stages.map((stage) => (
                  <div
                    key={stage.stageCode + stage.stageName}
                    className="relative pl-4 border-l-2 border-emerald-200 space-y-2.5"
                  >
                    <div className="absolute -left-[9px] top-1 w-4 h-4 bg-emerald-500 rounded-full border-2 border-white shadow" />
                    <h4 className="text-xs font-black text-gray-900 uppercase tracking-tight">
                      {stage.stageName}
                    </h4>

                    {/* Pest target chips */}
                    {stage.pests.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {stage.pests.map((pest) => (
                          <span
                            key={pest}
                            className="text-[9px] font-semibold bg-red-50 text-red-700 border border-red-100 px-2 py-0.5 rounded-full"
                          >
                            {pest}
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Medicines */}
                    <div className="space-y-2">
                      {stage.medicines.map((med, mIdx) => {
                        const directUrl = getGoogleDriveDirectLink(med.imageUrl || undefined);
                        return (
                          <div
                            key={`${med.productId}-${mIdx}`}
                            className="bg-white rounded-xl border border-gray-100 shadow-sm hover:shadow transition overflow-hidden"
                          >
                            <div className="flex">
                              <div className="w-16 h-16 bg-gray-50 shrink-0 flex items-center justify-center p-1.5 border-r border-gray-50">
                                {directUrl ? (
                                  <img
                                    src={directUrl}
                                    alt={med.name}
                                    className="w-full h-full object-contain"
                                    onError={(e) => {
                                      (e.target as HTMLImageElement).src =
                                        "https://placehold.co/80x80?text=SP";
                                    }}
                                  />
                                ) : (
                                  <div className="text-xl">📦</div>
                                )}
                              </div>
                              <div className="flex-1 p-2 min-w-0 space-y-1">
                                <div className="flex items-start justify-between gap-1">
                                  <div className="text-[11px] font-black text-gray-900 uppercase leading-tight truncate">
                                    {med.name}
                                  </div>
                                  <span className="text-[8px] font-bold px-1.5 py-0.5 rounded bg-gray-100 text-gray-600 shrink-0">
                                    {med.productGroup}
                                  </span>
                                </div>

                                {med.pest && (
                                  <div className="text-[9px] text-gray-500 italic truncate">
                                    Đối tượng: {med.pest}
                                  </div>
                                )}

                                {/* Technical details from QUY_TRINH */}
                                <div className="flex flex-wrap gap-x-2 gap-y-0.5 text-[8px] text-gray-500">
                                  {med.packaging && <span>QC: {med.packaging}</span>}
                                  <span>Liều: {med.dosage} × {med.applications} lần</span>
                                  {med.nss && <span>{med.nss}</span>}
                                  {med.price > 0 && (
                                    <span className="font-bold text-gray-700">
                                      Giá: {formatNumber(Math.round(med.price))}đ
                                    </span>
                                  )}
                                </div>

                                <div className="grid grid-cols-2 gap-1 pt-0.5 font-bold">
                                  <div className="flex items-center justify-between bg-orange-50/60 px-1.5 py-0.5 rounded text-orange-700">
                                    <span className="text-[7px] uppercase opacity-70">Vol</span>
                                    <span className="text-[9px]">{formatNumber(Math.round(med.vol))}</span>
                                  </div>
                                  <div className="flex items-center justify-between bg-blue-50/60 px-1.5 py-0.5 rounded text-blue-700">
                                    <span className="text-[7px] uppercase opacity-70">Val</span>
                                    <span className="text-[9px]">{formatCurrencyLarge(med.val)}</span>
                                  </div>
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="text-center py-6 text-xs text-gray-400">
            Không có dữ liệu cây trồng tại địa điểm này.
          </div>
        )}

        {/* Agents C2 List */}
        {agents.length > 0 && (
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
            <button
              type="button"
              onClick={() => setIsAgentsExpanded(!isAgentsExpanded)}
              className="w-full px-3 py-2.5 flex items-center justify-between bg-orange-50/40 hover:bg-orange-50 transition"
            >
              <span className="text-[11px] font-black text-orange-900 uppercase tracking-wider">
                Đại lý C2 ({agents.length})
              </span>
              <CaretIcon
                className={`w-4 h-4 text-orange-700 transition-transform ${
                  isAgentsExpanded ? "rotate-180" : ""
                }`}
              />
            </button>
            {isAgentsExpanded && (
              <div className="divide-y divide-gray-100 max-h-64 overflow-y-auto">
                {agents.map((ag) => (
                  <div
                    key={ag.id}
                    onMouseEnter={() => onAgentHover?.(ag.id)}
                    onMouseLeave={() => onAgentHover?.(null)}
                    className={`p-2.5 text-[11px] transition cursor-pointer ${
                      hoveredAgentId === ag.id ? "bg-orange-50" : "hover:bg-gray-50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-gray-900 truncate">{ag.name}</span>
                      <span className="text-[9px] font-mono text-gray-400 shrink-0">
                        {ag.customerCode}
                      </span>
                    </div>
                    {ag.address && (
                      <p className="text-[10px] text-gray-500 mt-0.5 line-clamp-1">
                        {ag.address}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-1 text-[9px] text-gray-500">
                      {ag.phone && <span>📞 {ag.phone}</span>}
                      {ag.region && <span>📍 {ag.region}</span>}
                      {ag.salesPerson && <span>👤 {ag.salesPerson}</span>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
