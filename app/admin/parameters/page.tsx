"use client";

import { useEffect, useState } from "react";
import { getGoogleDriveDirectLink } from "@/app/utils/drive";
import { formatNumber } from "@/app/utils/format";

interface ParamRow {
  id: string;
  category: string;
  key: string;
  value: number;
  description: string | null;
}

interface ProductRow {
  id: string;
  name: string;
  productGroup: string;
  packaging: string | null;
  imageUrl: string | null;
  basePrice: number;
  activePrice: number;
  priceFactor: number;
}

export default function AdminParametersPage() {
  const [datasetId, setDatasetId] = useState("");
  const [params, setParams] = useState<ParamRow[]>([]);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [msg, setMsg] = useState("");

  const load = () => {
    fetch("/api/admin/parameters")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) {
          setDatasetId(d.datasetId || "");
          setParams(d.params || []);
          setProducts(d.products || []);
        }
      });
  };

  useEffect(() => {
    load();
  }, []);

  const saveParam = async (p: ParamRow) => {
    setSavingId(p.id);
    setMsg("");
    const res = await fetch("/api/admin/parameters", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "param", id: p.id, value: p.value }),
    });
    setSavingId(null);
    setMsg(res.ok ? `Đã lưu tham số "${p.key}"` : "Lỗi lưu tham số");
  };

  const saveProduct = async (p: ProductRow) => {
    setSavingId(p.id);
    setMsg("");
    const res = await fetch("/api/admin/parameters", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "product",
        id: p.id,
        datasetId,
        imageUrl: p.imageUrl,
        packaging: p.packaging,
        activePrice: p.activePrice,
      }),
    });
    setSavingId(null);
    setMsg(res.ok ? `Đã lưu sản phẩm "${p.name}"` : "Lỗi lưu sản phẩm");
  };

  return (
    <div className="space-y-6 max-w-6xl">
      <div>
        <h1 className="text-2xl font-black text-slate-900">
          Tham số SAM, Bảng giá & Ảnh sản phẩm
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Sau khi sửa tham số hoặc giá, vào mục <strong>Phiên bản & Tính lại</strong> để chạy lại SAM Engine cập nhật toàn bộ bản đồ.
        </p>
      </div>

      {msg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
          {msg}
        </div>
      )}

      {/* Parameters Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 font-bold text-sm">
          Tham số mô hình (THAM_SO A–D)
        </div>
        <table className="w-full text-xs">
          <thead className="bg-slate-50 text-slate-500 text-[10px] uppercase">
            <tr>
              <th className="text-left px-4 py-2">Nhóm</th>
              <th className="text-left px-3 py-2">Tên tham số</th>
              <th className="text-left px-3 py-2">Giá trị</th>
              <th className="text-right px-4 py-2">Lưu</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {params.map((p) => (
              <tr key={p.id}>
                <td className="px-4 py-2 font-mono text-[10px] text-slate-500">{p.category}</td>
                <td className="px-3 py-2 font-semibold">{p.key}</td>
                <td className="px-3 py-2">
                  <input
                    type="number"
                    step="0.05"
                    value={p.value}
                    onChange={(e) =>
                      setParams((prev) =>
                        prev.map((x) =>
                          x.id === p.id ? { ...x, value: parseFloat(e.target.value) || 0 } : x
                        )
                      )
                    }
                    className="w-28 px-2 py-1 border border-slate-300 rounded text-xs"
                  />
                </td>
                <td className="px-4 py-2 text-right">
                  <button
                    type="button"
                    disabled={savingId === p.id}
                    onClick={() => saveParam(p)}
                    className="px-3 py-1 bg-slate-900 hover:bg-slate-700 text-white rounded text-[11px] font-bold"
                  >
                    {savingId === p.id ? "..." : "Lưu"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Products Price + Image Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 font-bold text-sm">
          31 Sản phẩm (Giá SAM chưa VAT & Link ảnh)
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-500 text-[10px] uppercase">
              <tr>
                <th className="text-left px-3 py-2">Ảnh</th>
                <th className="text-left px-3 py-2">Sản phẩm</th>
                <th className="text-left px-3 py-2">Quy cách</th>
                <th className="text-left px-3 py-2">Giá dùng (đ)</th>
                <th className="text-left px-3 py-2">Link ảnh</th>
                <th className="text-right px-3 py-2">Lưu</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {products.map((p) => {
                const imgSrc = getGoogleDriveDirectLink(p.imageUrl || undefined);
                return (
                  <tr key={p.id}>
                    <td className="px-3 py-2">
                      <div className="w-10 h-10 bg-slate-50 border rounded flex items-center justify-center overflow-hidden">
                        {imgSrc ? (
                          <img src={imgSrc} alt={p.name} className="w-full h-full object-contain" />
                        ) : (
                          <span>📦</span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <div className="font-bold">{p.name}</div>
                      <div className="text-[10px] text-slate-400">
                        {p.productGroup} • Gốc: {formatNumber(Math.round(p.basePrice))}đ
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="text"
                        value={p.packaging || ""}
                        onChange={(e) =>
                          setProducts((prev) =>
                            prev.map((x) =>
                              x.id === p.id ? { ...x, packaging: e.target.value } : x
                            )
                          )
                        }
                        className="w-32 px-2 py-1 border border-slate-300 rounded text-xs"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="number"
                        value={p.activePrice}
                        onChange={(e) =>
                          setProducts((prev) =>
                            prev.map((x) =>
                              x.id === p.id
                                ? { ...x, activePrice: parseFloat(e.target.value) || 0 }
                                : x
                            )
                          )
                        }
                        className="w-28 px-2 py-1 border border-slate-300 rounded text-xs"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="text"
                        value={p.imageUrl || ""}
                        onChange={(e) =>
                          setProducts((prev) =>
                            prev.map((x) =>
                              x.id === p.id ? { ...x, imageUrl: e.target.value } : x
                            )
                          )
                        }
                        placeholder="https://drive.google.com/..."
                        className="w-56 px-2 py-1 border border-slate-300 rounded text-[11px]"
                      />
                    </td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        disabled={savingId === p.id}
                        onClick={() => saveProduct(p)}
                        className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[11px] font-bold"
                      >
                        {savingId === p.id ? "..." : "Lưu"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
