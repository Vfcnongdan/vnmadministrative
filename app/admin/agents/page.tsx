"use client";

import { useEffect, useState } from "react";
import { formatNumber } from "@/app/utils/format";

interface AgentRow {
  id: string;
  customerCode: string;
  name: string;
  phone: string | null;
  address: string | null;
  region: string | null;
  salesPerson: string | null;
  lat: number;
  lng: number;
  province: { name: string } | null;
  ward: { name: string } | null;
}

export default function AdminAgentsPage() {
  const [items, setItems] = useState<AgentRow[]>([]);
  const [provinces, setProvinces] = useState<{ code: string; name: string }[]>([]);
  const [provinceCode, setProvinceCode] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);

  const load = () => {
    const qs = new URLSearchParams({ page: String(page) });
    if (provinceCode) qs.set("provinceCode", provinceCode);
    if (search) qs.set("search", search);
    fetch(`/api/admin/agents?${qs.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) {
          setItems(d.items || []);
          setTotal(d.total || 0);
          if (d.provinces) setProvinces(d.provinces);
        }
      });
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [provinceCode, search, page]);

  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`Xóa đại lý "${name}"?`)) return;
    const res = await fetch(`/api/admin/agents?id=${id}`, { method: "DELETE" });
    if (res.ok) load();
  };

  return (
    <div className="space-y-4 max-w-7xl">
      <div>
        <h1 className="text-2xl font-black text-slate-900">Đại lý C2 ({formatNumber(total)})</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Danh sách đại lý C2 đã đồng bộ từ sheet DAI_LY vào PostgreSQL.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <select
          value={provinceCode}
          onChange={(e) => {
            setProvinceCode(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs"
        >
          <option value="">Tất cả tỉnh</option>
          {provinces.map((p) => (
            <option key={p.code} value={p.code}>
              {p.name}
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
          placeholder="Tìm theo mã KH, tên đại lý, NV bán hàng, khu vực, SĐT..."
          className="flex-1 min-w-[240px] px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs"
        />
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 text-slate-500 text-[10px] uppercase">
            <tr>
              <th className="text-left px-3 py-2">Mã KH / Tên C2</th>
              <th className="text-left px-3 py-2">Khu vực / NVBH</th>
              <th className="text-left px-3 py-2">Địa bàn (Bản đồ)</th>
              <th className="text-left px-3 py-2">SĐT / Tọa độ</th>
              <th className="text-right px-3 py-2">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.map((a) => (
              <tr key={a.id} className="hover:bg-slate-50">
                <td className="px-3 py-2">
                  <div className="font-bold text-slate-900">{a.name}</div>
                  <div className="text-[10px] font-mono text-slate-400">{a.customerCode}</div>
                </td>
                <td className="px-3 py-2">
                  <div className="font-medium">{a.region || "—"}</div>
                  <div className="text-[10px] text-blue-700">{a.salesPerson || "—"}</div>
                </td>
                <td className="px-3 py-2">
                  <div>{a.province?.name || "—"}</div>
                  <div className="text-[10px] text-slate-500">{a.ward?.name || "Chưa khớp xã"}</div>
                </td>
                <td className="px-3 py-2 text-[11px]">
                  <div>{a.phone || "—"}</div>
                  <div className="text-[10px] text-slate-400 font-mono">
                    {a.lat.toFixed(4)}, {a.lng.toFixed(4)}
                  </div>
                </td>
                <td className="px-3 py-2 text-right">
                  <button
                    type="button"
                    onClick={() => handleDelete(a.id, a.name)}
                    className="px-2 py-1 text-[10px] font-bold text-rose-600 hover:bg-rose-50 rounded"
                  >
                    Xóa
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
