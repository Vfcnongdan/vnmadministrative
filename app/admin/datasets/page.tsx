"use client";

import { useEffect, useState } from "react";
import { formatCurrencyLarge, formatNumber } from "@/app/utils/format";

interface DatasetRow {
  id: string;
  label: string;
  sourceFile: string;
  status: "DRAFT" | "VALIDATED" | "ACTIVE" | "ARCHIVED";
  totals?: { cropAreaHa?: number; vol?: number; val?: number } | null;
  createdBy: string;
  createdAt: string;
}

export default function AdminDatasetsPage() {
  const [datasets, setDatasets] = useState<DatasetRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [newLabel, setNewLabel] = useState("");
  const [message, setMessage] = useState("");

  const load = () => {
    setLoading(true);
    fetch("/api/admin/datasets")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.datasets) setDatasets(d.datasets);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const handleClone = async () => {
    if (!newLabel.trim()) return;
    setBusyId("clone");
    setMessage("");
    try {
      const res = await fetch("/api/admin/datasets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "clone", label: newLabel.trim() }),
      });
      const data = await res.json();
      if (res.ok) {
        setNewLabel("");
        setMessage("Đã tạo bản nháp (DRAFT) thành công!");
        load();
      } else {
        setMessage(data.message || "Lỗi tạo bản nháp");
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleAction = async (id: string, action: "recalculate" | "activate") => {
    setBusyId(`${id}:${action}`);
    setMessage("");
    try {
      const res = await fetch(`/api/admin/datasets/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (res.ok) {
        if (action === "recalculate") {
          setMessage(
            `Tính lại hoàn tất! Tổng Val mới: ${formatCurrencyLarge(data.after?.val || 0)}`
          );
        } else {
          setMessage("Đã kích hoạt dataset thành công! Bản đồ đã nhận dữ liệu mới.");
        }
        load();
      } else {
        setMessage(data.message || "Thao tác thất bại");
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6 max-w-6xl">
      <div>
        <h1 className="text-2xl font-black text-slate-900">
          Quản lý phiên bản dữ liệu (Datasets)
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Mỗi lần sửa tham số/giá/quy trình/diện tích, tạo bản nháp (DRAFT) → sửa → bấm Tính lại (Recalculate SAM) → Kích hoạt. Rollback về bản cũ bất kỳ lúc nào.
        </p>
      </div>

      {/* Clone Draft Bar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-wrap gap-2 items-center">
        <input
          type="text"
          value={newLabel}
          onChange={(e) => setNewLabel(e.target.value)}
          placeholder="Tên bản nháp mới (vd: 2026-12 Điều chỉnh giá Q4)"
          className="flex-1 min-w-[240px] px-3 py-2 border border-slate-300 rounded-lg text-xs"
        />
        <button
          type="button"
          disabled={busyId !== null || !newLabel.trim()}
          onClick={handleClone}
          className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold rounded-lg"
        >
          {busyId === "clone" ? "Đang nhân bản..." : "+ Nhân bản từ bản ACTIVE"}
        </button>
      </div>

      {message && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
          {message}
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-6 text-xs text-slate-500">Đang tải...</div>
        ) : (
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-500 text-[10px] uppercase">
              <tr>
                <th className="text-left px-4 py-2.5">Phiên bản</th>
                <th className="text-left px-3 py-2.5">Trạng thái</th>
                <th className="text-right px-3 py-2.5">DT (ha)</th>
                <th className="text-right px-3 py-2.5">Vol</th>
                <th className="text-right px-3 py-2.5">Val</th>
                <th className="text-right px-4 py-2.5">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {datasets.map((d) => (
                <tr key={d.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3">
                    <div className="font-bold text-slate-900">{d.label}</div>
                    <div className="text-[10px] text-slate-400">
                      {d.sourceFile} • {d.createdBy} •{" "}
                      {new Date(d.createdAt).toLocaleString("vi-VN")}
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        d.status === "ACTIVE"
                          ? "bg-emerald-100 text-emerald-800"
                          : d.status === "VALIDATED"
                            ? "bg-blue-100 text-blue-800"
                            : d.status === "DRAFT"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      {d.status}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-right">
                    {formatNumber(Math.round(d.totals?.cropAreaHa || 0))}
                  </td>
                  <td className="px-3 py-3 text-right">
                    {formatNumber(Math.round(d.totals?.vol || 0))}
                  </td>
                  <td className="px-3 py-3 text-right font-bold text-blue-700">
                    {formatCurrencyLarge(d.totals?.val || 0)}
                  </td>
                  <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                    <button
                      type="button"
                      disabled={busyId !== null}
                      onClick={() => handleAction(d.id, "recalculate")}
                      className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded font-bold text-[11px]"
                    >
                      {busyId === `${d.id}:recalculate` ? "Đang tính..." : "Tính lại SAM"}
                    </button>
                    {d.status !== "ACTIVE" && (
                      <button
                        type="button"
                        disabled={busyId !== null || d.status === "DRAFT"}
                        onClick={() => handleAction(d.id, "activate")}
                        className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white rounded font-bold text-[11px]"
                      >
                        {d.status === "ARCHIVED" ? "Rollback" : "Kích hoạt"}
                      </button>
                    )}
                    <a
                      href={`/api/admin/datasets/${d.id}?export=xlsx`}
                      className="inline-block px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded font-bold text-[11px]"
                    >
                      Excel
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
