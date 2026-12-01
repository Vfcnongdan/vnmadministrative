"use client";

import { HeatmapMetric, MapFilterCrop, MapFilterProduct } from "../types/map-data";

interface CropFilterProps {
  crops: MapFilterCrop[];
  productGroups: string[];
  products: MapFilterProduct[];
  regions: string[];
  salesPersons: string[];
  selectedCropId: string;
  selectedProductGroup: string;
  selectedProductId: string;
  selectedMonth: number;
  heatmapMetric: HeatmapMetric;
  selectedRegion: string;
  selectedSalesPerson: string;
  onCropChange: (cropId: string) => void;
  onProductGroupChange: (pg: string) => void;
  onProductChange: (pid: string) => void;
  onMonthChange: (m: number) => void;
  onHeatmapMetricChange: (metric: HeatmapMetric) => void;
  onRegionChange: (region: string) => void;
  onSalesPersonChange: (sp: string) => void;
  onResetAll: () => void;
}

export default function CropFilter({
  crops,
  productGroups,
  products,
  regions,
  salesPersons,
  selectedCropId,
  selectedProductGroup,
  selectedProductId,
  selectedMonth,
  heatmapMetric,
  selectedRegion,
  selectedSalesPerson,
  onCropChange,
  onProductGroupChange,
  onProductChange,
  onMonthChange,
  onHeatmapMetricChange,
  onRegionChange,
  onSalesPersonChange,
  onResetAll,
}: CropFilterProps) {
  const hasActiveFilter =
    Boolean(selectedCropId) ||
    Boolean(selectedProductGroup) ||
    Boolean(selectedProductId) ||
    selectedMonth > 0 ||
    Boolean(selectedRegion) ||
    Boolean(selectedSalesPerson);

  const visibleProducts = selectedProductGroup
    ? products.filter((p) => p.productGroup === selectedProductGroup)
    : products;

  return (
    <div className="space-y-2.5 text-xs">
      {/* Row 1: Crop + Month */}
      <div className="grid grid-cols-1 gap-2">
        <div>
          <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">
            Cây trồng
          </label>
          <select
            value={selectedCropId}
            onChange={(e) => onCropChange(e.target.value)}
            className="w-full px-2.5 py-2 bg-white border border-gray-200 rounded-lg text-gray-800 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/30"
          >
            <option value="">Tất cả cây trồng ({crops.length})</option>
            {crops.map((c) => {
              const clean = c.label.replace(/^[\d\s.]+/, "").trim();
              const suffix = c.isKtcb
                ? " (KTCB)"
                : !c.hasRegimen
                  ? " (Đang cập nhật)"
                  : "";
              return (
                <option key={c.id} value={c.id}>
                  {clean}
                  {suffix}
                </option>
              );
            })}
          </select>
        </div>

        {/* Month Selector */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">
              Thời gian (Mùa vụ)
            </label>
            {selectedMonth > 0 && (
              <button
                type="button"
                onClick={() => onMonthChange(0)}
                className="text-[10px] text-blue-600 font-bold hover:underline"
              >
                Cả năm
              </button>
            )}
          </div>
          <div className="grid grid-cols-7 gap-1">
            <button
              type="button"
              onClick={() => onMonthChange(0)}
              className={`col-span-2 py-1 rounded text-[10px] font-bold border transition ${
                selectedMonth === 0
                  ? "bg-blue-600 text-white border-blue-600"
                  : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50"
              }`}
            >
              Cả năm
            </button>
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => onMonthChange(selectedMonth === m ? 0 : m)}
                className={`py-1 rounded text-[10px] font-bold border transition ${
                  selectedMonth === m
                    ? "bg-blue-600 text-white border-blue-600"
                    : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50"
                }`}
              >
                T{m}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Row 2: Product Group + Product (Province-level reverse lookup) */}
      <div className="grid grid-cols-2 gap-1.5">
        <div>
          <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">
            Nhóm SP (Tỉnh)
          </label>
          <select
            value={selectedProductGroup}
            onChange={(e) => {
              onProductGroupChange(e.target.value);
              onProductChange("");
            }}
            className="w-full px-2 py-1.5 bg-white border border-gray-200 rounded-lg text-[11px] text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
          >
            <option value="">Tất cả nhóm</option>
            {productGroups.map((pg) => (
              <option key={pg} value={pg}>
                {pg}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">
            Sản phẩm (Tỉnh)
          </label>
          <select
            value={selectedProductId}
            onChange={(e) => onProductChange(e.target.value)}
            className="w-full px-2 py-1.5 bg-white border border-gray-200 rounded-lg text-[11px] text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
          >
            <option value="">Tất cả SP</option>
            {visibleProducts.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Row 3: Heatmap Metric */}
      <div>
        <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">
          Lớp bản đồ nhiệt
        </label>
        <div className="grid grid-cols-3 gap-1">
          {(
            [
              { id: "val", label: "Val (Tiền)" },
              { id: "vol", label: "Vol (L/Kg)" },
              { id: "area", label: "Diện tích" },
              { id: "valPerHa", label: "Tr đ/ha" },
              { id: "whitespace", label: "Vùng trắng C2" },
            ] as { id: HeatmapMetric; label: string }[]
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onHeatmapMetricChange(item.id)}
              className={`px-1.5 py-1 rounded text-[10px] font-bold border transition truncate ${
                heatmapMetric === item.id
                  ? item.id === "whitespace"
                    ? "bg-rose-600 text-white border-rose-600"
                    : "bg-emerald-600 text-white border-emerald-600"
                  : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Row 4: C2 Agent Filters */}
      <div className="grid grid-cols-2 gap-1.5">
        <div>
          <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">
            Khu vực C2
          </label>
          <select
            value={selectedRegion}
            onChange={(e) => onRegionChange(e.target.value)}
            className="w-full px-2 py-1.5 bg-white border border-gray-200 rounded-lg text-[11px] text-gray-800"
          >
            <option value="">Tất cả KV</option>
            {regions.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">
            NV bán hàng
          </label>
          <select
            value={selectedSalesPerson}
            onChange={(e) => onSalesPersonChange(e.target.value)}
            className="w-full px-2 py-1.5 bg-white border border-gray-200 rounded-lg text-[11px] text-gray-800"
          >
            <option value="">Tất cả NVBH</option>
            {salesPersons.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
      </div>

      {hasActiveFilter && (
        <button
          type="button"
          onClick={onResetAll}
          className="w-full py-1.5 text-[11px] font-bold text-red-600 bg-red-50 hover:bg-red-100 rounded-lg transition"
        >
          Xóa toàn bộ bộ lọc
        </button>
      )}
    </div>
  );
}
