"use client";

import { Province, SelectedLocation } from "../types/administrative";
import { useState, useEffect, useRef } from "react";
import { ChevronIcon } from "@/app/components/icons/chevron";
import { formatNumber } from "../utils/format";

interface LocationListProps {
  provinces: Province[];
  selectedLocation: SelectedLocation | null;
  onLocationClick: (location: SelectedLocation) => void;
  highlightedProvinceCodes?: string[];
  highlightedWardCodes?: string[];
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
}

export default function LocationList({
  provinces,
  selectedLocation,
  onLocationClick,
  highlightedProvinceCodes = [],
  highlightedWardCodes = [],
  isCollapsed = false,
  onToggleCollapse,
}: LocationListProps) {
  const [toggledProvince, setToggledProvince] = useState<{
    forSelected: string | null;
    code: string | null;
  } | null>(null);
  const provinceRefs = useRef<{ [key: string]: HTMLDivElement | null }>({});

  const selectedProvCode = selectedLocation?.provinceCode ?? null;
  const expandedProvince =
    toggledProvince && toggledProvince.forSelected === selectedProvCode
      ? toggledProvince.code
      : selectedProvCode;

  useEffect(() => {
    if (!selectedProvCode) return;
    const timer = setTimeout(() => {
      const provinceElement = provinceRefs.current[selectedProvCode];
      if (provinceElement) {
        provinceElement.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      }
    }, 100);
    return () => clearTimeout(timer);
  }, [selectedProvCode]);

  const isActive = (
    type: "province" | "ward",
    provinceCode: string,
    wardCode?: string
  ) => {
    if (!selectedLocation) return false;

    if (type === "province") {
      return selectedLocation.provinceCode === provinceCode;
    }
    if (type === "ward") {
      return (
        selectedLocation.provinceCode === provinceCode &&
        selectedLocation.wardCode === wardCode
      );
    }
    return false;
  };

  return (
    <div className="flex flex-col md:h-full md:overflow-y-auto bg-white/50 md:bg-white scrollbar-thin scrollbar-thumb-gray-300 md:overscroll-contain">

      <button
        type="button"
        onClick={onToggleCollapse}
        className={`w-full text-left px-3.5 py-2.5 border-b border-gray-100 sticky top-0 z-10 bg-white md:bg-white backdrop-blur-md flex items-center justify-between gap-2 ${
          onToggleCollapse ? "hover:bg-gray-50 cursor-pointer" : "cursor-default"
        }`}
      >
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-gray-800">Danh sách địa phương</h2>
          <p className="text-[11px] text-gray-500 mt-0.5">
            {formatNumber(provinces.length)} tỉnh/thành • {formatNumber(provinces.reduce((sum, p) => sum + p.wards.length, 0))} xã/phường
          </p>
        </div>
        {onToggleCollapse && (
          <ChevronIcon
            className={`w-4 h-4 text-gray-400 shrink-0 transition-transform ${
              isCollapsed ? "" : "rotate-90"
            }`}
          />
        )}
      </button>

      {!isCollapsed && (
      <div className="divide-y divide-gray-100">
        <div className="pb-12">
          {provinces.map((province) => (
            <div key={province.code} className="border-b border-gray-100">
              {/* Province Level */}
              <div
                ref={(el) => {
                  provinceRefs.current[province.code] = el;
                }}
                className={`flex items-stretch cursor-pointer hover:bg-blue-50 transition-colors ${isActive("province", province.code)
                  ? "bg-blue-100 border-l-4 border-blue-600 font-semibold"
                  : highlightedProvinceCodes.includes(province.code)
                    ? "bg-green-50 border-l-4 border-green-500" // Secondary highlight for filter
                    : ""
                  }`}
              >
                {/* Province Info - Click to select */}
                <div
                  className="flex-1 p-3"
                  onClick={() => {
                    onLocationClick({
                      type: "province",
                      provinceCode: province.code,
                      name: province.name,
                    });
                  }}
                >
                  <span className="text-sm font-medium text-gray-900">
                    {province.name}
                  </span>
                  <span className="ml-2 text-xs text-gray-500">
                    ({province.wards.length})
                  </span>
                </div>

                {/* Caret Icon - Click to toggle wards */}
                <div
                  className="px-4 flex items-center justify-center border-l border-black/5 hover:bg-black/5 transition-colors"
                  onClick={(e) => {
                    e.stopPropagation();
                    setToggledProvince({
                      forSelected: selectedProvCode,
                      code: expandedProvince === province.code ? null : province.code,
                    });
                  }}
                >
                  <ChevronIcon
                    className={`w-4 h-4 text-gray-400 transition-transform ${expandedProvince === province.code ? "rotate-90" : ""
                      }`}
                  />
                </div>
              </div>

              {/* Wards - Collapsed/Expanded */}
              {expandedProvince === province.code && (
                <div className="max-h-96 overflow-y-auto">
                  {province.wards.map((ward) => (
                    <div
                      key={ward.code}
                      className={`pl-8 pr-3 py-2 cursor-pointer hover:bg-blue-50 transition-colors ${isActive("ward", province.code, ward.code)
                        ? "bg-blue-50 border-l-4 border-blue-400 font-medium"
                        : highlightedWardCodes.includes(ward.code)
                          ? "bg-green-50 border-l-4 border-green-400"
                          : ""
                        }`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onLocationClick({
                          type: "ward",
                          provinceCode: province.code,
                          wardCode: ward.code,
                          name: ward.name,
                        });
                      }}
                    >
                      <span className="text-xs text-gray-700">{ward.name}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
      )}
    </div>
  );
}
