"use client";

import { useEffect, useState } from "react";
import { formatNumber } from "@/app/utils/format";

interface RegimenRow {
  id: string;
  regimenCode: string;
  stageCode: string;
  stageName: string;
  productGroup: string;
  product: { name: string };
  pestTarget: string | null;
  dosage: number;
  applications: number;
  cmType: string;
  unitPrice: number;
  volPerHa: number;
  valPerHa: number;
}

export default function AdminRegimensPage() {
  const [items, setItems] = useState<RegimenRow[]>([]);
  const [codes, setCodes] = useState<{ regimenCode: string; cropLabel: string }[]>([]);
  const [regimenCode, setRegimenCode] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    const qs = new URLSearchParams({ page: String(page) });
    if (regimenCode) qs.set("regimenCode", regimenCode);
    if (search) qs.set("search", search);
    fetch(`/api/admin/regimens?${qs.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) {
          setItems(d.items || []);
          setCodes(d.regimenCodes || []);
          setTotal(d.total || 0);
        }
      });
  }, [regimenCode, search, page]);

  const saveRow = async (r: RegimenRow) => {
    setSavingId(r.id);
    setMsg("");
    const res = await fetch("/api/admin/regimens", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: r.id,
        dosage: r.dosage,
        applications: r.applications,
        cmType: r.cmType,
        unitPrice: r.unitPrice,
        pestTarget: r.pestTarget,
      }),
    });
    setSavingId(null);
    setMsg(res.ok ? `Đã lưu ${r.product.name} (${r.stageCode})` : "Lỗi lưu");
  };

  return (
    <div className="space-y-4 max-w-7xl">
      <div>
        <h1 className="text-2xl font-black text-slate-900">Quy trình (QUY_TRINH)</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Tổng {formatNumber(total)} lượt sản phẩm. Sửa liều, số lần, C/M, đơn giá gốc rồi chạy Tính lại SAM.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <select
          value={regimenCode}
          onChange={(e) => {
            setRegimenCode(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs"
        >
          <option value="">Tất cả Mã QT ({codes.length})</option>
          {codes.map((c) => (
            <option key={c.regimenCode} value={c.regimenCode}>
              {c.regimenCode} — {c.cropLabel}
            </option>
          ))}
        </select>
        <input
          type="text"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          placeholder="Tìm theo sản phẩm, giai đoạn, đối tượng..."
          className="flex-1 min-w-[220px] px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs"
        />
      </div>

      {msg && (
        <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
          {msg}
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 text-slate-500 text-[10px] uppercase">
            <tr>
              <th className="text-left px-3 py-2">Mã QT / GĐ</th>
              <th className="text-left px-3 py-2">Sản phẩm</th>
              <th className="text-left px-3 py-2">Đối tượng</th>
              <th className="text-left px-2 py-2">Liều</th>
              <th className="text-left px-2 py-2">Số lần</th>
              <th className="text-left px-2 py-2">C/M</th>
              <th className="text-left px-2 py-2">Đơn giá (đ)</th>
              <th className="text-right px-3 py-2">Vol/ha</th>
              <th className="text-right px-3 py-2">Lưu</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.map((r) => (
              <tr key={r.id}>
                <td className="px-3 py-2">
                  <div className="font-mono font-bold text-[10px]">{r.regimenCode}</div>
                  <div className="text-[10px] text-slate-500 truncate max-w-[160px]">
                    {r.stageName}
                  </div>
                </td>
                <td className="px-3 py-2 font-semibold">{r.product.name}</td>
                <td className="px-3 py-2">
                  <input
                    type="text"
                    value={r.pestTarget || ""}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((x) => (x.id === r.id ? { ...x, pestTarget: e.target.value } : x))
                      )
                    }
                    className="w-36 px-2 py-1 border rounded text-[11px]"
                  />
                </td>
                <td className="px-2 py-2">
                  <input
                    type="number"
                    step="0.01"
                    value={r.dosage}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((x) =>
                          x.id === r.id ? { ...x, dosage: parseFloat(e.target.value) || 0 } : x
                        )
                      )
                    }
                    className="w-16 px-1.5 py-1 border rounded text-[11px]"
                  />
                </td>
                <td className="px-2 py-2">
                  <input
                    type="number"
                    step="0.5"
                    value={r.applications}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((x) =>
                          x.id === r.id
                            ? { ...x, applications: parseFloat(e.target.value) || 0 }
                            : x
                        )
                      )
                    }
                    className="w-14 px-1.5 py-1 border rounded text-[11px]"
                  />
                </td>
                <td className="px-2 py-2">
                  <input
                    type="text"
                    value={r.cmType}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((x) => (x.id === r.id ? { ...x, cmType: e.target.value } : x))
                      )
                    }
                    className="w-10 px-1.5 py-1 border rounded text-[11px] text-center"
                  />
                </td>
                <td className="px-2 py-2">
                  <input
                    type="number"
                    value={r.unitPrice}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((x) =>
                          x.id === r.id ? { ...x, unitPrice: parseFloat(e.target.value) || 0 } : x
                        )
                      )
                    }
                    className="w-24 px-1.5 py-1 border rounded text-[11px]"
                  />
                </td>
                <td className="px-3 py-2 text-right font-mono text-[11px]">
                  {r.volPerHa.toFixed(3)}
                </td>
                <td className="px-3 py-2 text-right">
                  <button
                    type="button"
                    disabled={savingId === r.id}
                    onClick={() => saveRow(r)}
                    className="px-2.5 py-1 bg-slate-900 hover:bg-slate-700 text-white rounded text-[10px] font-bold"
                  >
                    {savingId === r.id ? "..." : "Lưu"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between text-xs text-slate-500">
        <span>Trang {page} / {Math.max(1, Math.ceil(total / 50))}</span>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
            className="px-3 py-1 bg-white border rounded disabled:opacity-40"
          >
            Trước
          </button>
          <button
            type="button"
            disabled={page * 50 >= total}
            onClick={() => setPage((p) => p + 1)}
            className="px-3 py-1 bg-white border rounded disabled:opacity-40"
          >
            Sau
          </button>
        </div>
      </div>
    </div>
  );
}
