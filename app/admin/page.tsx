"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { formatCurrencyLarge, formatNumber } from "@/app/utils/format";
import MonthlyChart from "@/app/components/MonthlyChart";

interface DashboardData {
  activeDataset: {
    id: string;
    label: string;
    sourceFile: string;
    updatedAt: string;
  } | null;
  kpis: {
    cropAreaHa: number;
    cultivatedHa: number;
    vol: number;
    val: number;
    agentCount: number;
    userCount: number;
    unmatchedCrosswalks: number;
  };
  monthly: { volM: number[]; valM: number[] };
  cropGroups: {
    cropGroup: string;
    cropAreaHa: number;
    cultivatedHa: number;
    vol: number;
    val: number;
  }[];
  productGroups: { productGroup: string; vol: number; val: number }[];
  crops: {
    cropId: string;
    label: string;
    cropGroup: string;
    cropAreaHa: number;
    vol: number;
    val: number;
    valPerHaMillion: number;
  }[];
  recentAudits: {
    id: string;
    username: string;
    action: string;
    entity: string;
    createdAt: string;
  }[];
}

export default function AdminDashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/admin/dashboard")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setData(d))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <div className="p-8 text-sm text-slate-500">Đang tải tổng hợp...</div>;
  }

  if (!data || !data.activeDataset) {
    return (
      <div className="p-8 bg-white rounded-xl border border-slate-200 text-center">
        <p className="text-slate-600 font-medium">Chưa có dataset nào được kích hoạt.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-7xl">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-slate-900">
            Tổng hợp toàn quốc (TONG_HOP)
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Dataset đang kích hoạt:{" "}
            <strong className="text-emerald-700">{data.activeDataset.label}</strong> (
            {data.activeDataset.sourceFile})
          </p>
        </div>
        <div className="flex gap-2">
          <Link
            href="/admin/datasets"
            className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg transition"
          >
            Quản lý phiên bản & Tính lại
          </Link>
          <a
            href={`/api/admin/datasets/${data.activeDataset.id}?export=xlsx`}
            className="px-3.5 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-bold rounded-lg transition"
          >
            Xuất Excel (.xlsx)
          </a>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <div className="text-[10px] font-bold text-slate-400 uppercase">DT cây trồng</div>
          <div className="text-xl font-black text-emerald-700 mt-1">
            {formatNumber(Math.round(data.kpis.cropAreaHa))} ha
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">
            Canh tác: {formatNumber(Math.round(data.kpis.cultivatedHa))} ha
          </div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <div className="text-[10px] font-bold text-slate-400 uppercase">Tổng Volume</div>
          <div className="text-xl font-black text-orange-600 mt-1">
            {formatNumber(Math.round(data.kpis.vol))}
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">lít / kg cả năm</div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <div className="text-[10px] font-bold text-slate-400 uppercase">Tổng Tiềm năng (Val)</div>
          <div className="text-xl font-black text-blue-700 mt-1">
            {formatCurrencyLarge(data.kpis.val)}
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">
            {(data.kpis.val / 1e9).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} tỷ đ
          </div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <div className="text-[10px] font-bold text-slate-400 uppercase">Đại lý C2 / Users</div>
          <div className="text-xl font-black text-slate-800 mt-1">
            {formatNumber(data.kpis.agentCount)} / {data.kpis.userCount}
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">Đại lý • Tài khoản</div>
        </div>
        <Link
          href="/admin/areas?tab=crosswalk"
          className="bg-white p-4 rounded-xl border border-amber-200 hover:border-amber-400 shadow-sm transition"
        >
          <div className="text-[10px] font-bold text-amber-600 uppercase">Xã chưa khớp map</div>
          <div className="text-xl font-black text-amber-700 mt-1">
            {data.kpis.unmatchedCrosswalks}
          </div>
          <div className="text-[10px] text-amber-600 mt-0.5">Bấm để rà soát →</div>
        </Link>
      </div>

      {/* 12-Month National Chart */}
      <MonthlyChart
        valM={data.monthly.valM}
        volM={data.monthly.volM}
        selectedMonth={0}
        title="Phân bổ tiềm năng & sản lượng 12 tháng (Toàn quốc)"
      />

      {/* Crop Groups & Product Groups */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 font-bold text-sm">
            Theo Nhóm cây
          </div>
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-500 text-[10px] uppercase">
              <tr>
                <th className="text-left px-4 py-2">Nhóm cây</th>
                <th className="text-right px-3 py-2">DT (ha)</th>
                <th className="text-right px-3 py-2">Vol (lít-kg)</th>
                <th className="text-right px-4 py-2">Val (tỷ đ)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.cropGroups.map((g) => (
                <tr key={g.cropGroup} className="hover:bg-slate-50">
                  <td className="px-4 py-2 font-semibold">{g.cropGroup}</td>
                  <td className="px-3 py-2 text-right">{formatNumber(Math.round(g.cropAreaHa))}</td>
                  <td className="px-3 py-2 text-right">{formatNumber(Math.round(g.vol))}</td>
                  <td className="px-4 py-2 text-right font-bold text-blue-700">
                    {(g.val / 1e9).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 font-bold text-sm">
            Theo Nhóm sản phẩm
          </div>
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-500 text-[10px] uppercase">
              <tr>
                <th className="text-left px-4 py-2">Nhóm SP</th>
                <th className="text-right px-3 py-2">Vol (lít-kg)</th>
                <th className="text-right px-4 py-2">Val (tỷ đ)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.productGroups.map((pg) => (
                <tr key={pg.productGroup} className="hover:bg-slate-50">
                  <td className="px-4 py-2 font-semibold">{pg.productGroup}</td>
                  <td className="px-3 py-2 text-right">{formatNumber(Math.round(pg.vol))}</td>
                  <td className="px-4 py-2 text-right font-bold text-emerald-700">
                    {(pg.val / 1e9).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 34 Crops Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 font-bold text-sm">
          Chi tiết 34 cây trồng
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-500 text-[10px] uppercase">
              <tr>
                <th className="text-left px-4 py-2">Cây</th>
                <th className="text-left px-3 py-2">Nhóm</th>
                <th className="text-right px-3 py-2">DT (ha)</th>
                <th className="text-right px-3 py-2">Vol (lít-kg)</th>
                <th className="text-right px-3 py-2">Val (tỷ đ)</th>
                <th className="text-right px-4 py-2">Tr đ/ha</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.crops.map((c) => (
                <tr key={c.cropId} className="hover:bg-slate-50">
                  <td className="px-4 py-2 font-semibold">{c.label}</td>
                  <td className="px-3 py-2 text-slate-500">{c.cropGroup}</td>
                  <td className="px-3 py-2 text-right">{formatNumber(Math.round(c.cropAreaHa))}</td>
                  <td className="px-3 py-2 text-right">{formatNumber(Math.round(c.vol))}</td>
                  <td className="px-3 py-2 text-right font-bold text-blue-700">
                    {(c.val / 1e9).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}
                  </td>
                  <td className="px-4 py-2 text-right text-slate-600">
                    {c.valPerHaMillion.toFixed(1)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Recent Audit Logs */}
      {data.recentAudits.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 font-bold text-sm">
            Nhật ký thao tác gần đây
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {data.recentAudits.map((a) => (
              <div key={a.id} className="px-4 py-2 flex items-center justify-between">
                <div>
                  <span className="font-bold text-slate-800">{a.username}</span>{" "}
                  <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-mono">
                    {a.action}
                  </span>{" "}
                  <span className="text-slate-500">({a.entity})</span>
                </div>
                <span className="text-[10px] text-slate-400">
                  {new Date(a.createdAt).toLocaleString("vi-VN")}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
