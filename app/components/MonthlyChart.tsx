"use client";

import { useState } from "react";
import { formatCurrencyLarge, formatNumber } from "../utils/format";

interface MonthlyChartProps {
  valM: number[];
  volM: number[];
  selectedMonth: number; // 0 = all year, 1..12 = month
  onSelectMonth?: (month: number) => void;
  title?: string;
}

export default function MonthlyChart({
  valM,
  volM,
  selectedMonth,
  onSelectMonth,
  title = "Phân bổ 12 tháng",
}: MonthlyChartProps) {
  const [mode, setMode] = useState<"val" | "vol">("val");
  const values = mode === "val" ? valM : volM;
  const max = Math.max(...values, 1);
  const total = values.reduce((s, v) => s + v, 0);

  if (total <= 0) return null;

  return (
    <div className="bg-white rounded-xl border border-gray-100 p-3 shadow-sm">
      <div className="flex items-center justify-between mb-2">
        <span className="text-[10px] font-black text-gray-600 uppercase tracking-wider">
          {title}
        </span>
        <div className="flex items-center gap-1 bg-gray-100 rounded-md p-0.5">
          <button
            type="button"
            onClick={() => setMode("val")}
            className={`px-2 py-0.5 rounded text-[9px] font-bold transition ${
              mode === "val"
                ? "bg-blue-600 text-white shadow-sm"
                : "text-gray-500 hover:text-gray-800"
            }`}
          >
            Val
          </button>
          <button
            type="button"
            onClick={() => setMode("vol")}
            className={`px-2 py-0.5 rounded text-[9px] font-bold transition ${
              mode === "vol"
                ? "bg-orange-500 text-white shadow-sm"
                : "text-gray-500 hover:text-gray-800"
            }`}
          >
            Vol
          </button>
        </div>
      </div>

      <div className="grid grid-cols-12 gap-1 items-end h-20 pt-2">
        {values.map((v, idx) => {
          const m = idx + 1;
          const pct = max > 0 ? Math.max(v > 0 ? 6 : 0, (v / max) * 100) : 0;
          const isSelected = selectedMonth === m;
          const tooltipText = `T${m}: ${
            mode === "val" ? formatCurrencyLarge(v) : `${formatNumber(v)} l/kg`
          }`;

          return (
            <button
              key={m}
              type="button"
              title={tooltipText}
              onClick={() => onSelectMonth?.(isSelected ? 0 : m)}
              className="flex flex-col items-center justify-end h-full group focus:outline-none"
            >
              <div className="w-full flex-1 flex items-end justify-center">
                <div
                  style={{ height: `${pct}%` }}
                  className={`w-full rounded-t transition-all duration-200 ${
                    isSelected
                      ? mode === "val"
                        ? "bg-blue-600 ring-2 ring-blue-300"
                        : "bg-orange-600 ring-2 ring-orange-300"
                      : mode === "val"
                        ? "bg-blue-300/80 group-hover:bg-blue-500"
                        : "bg-orange-300/80 group-hover:bg-orange-500"
                  }`}
                />
              </div>
              <span
                className={`text-[8px] mt-1 font-bold ${
                  isSelected ? "text-blue-700" : "text-gray-400"
                }`}
              >
                T{m}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
