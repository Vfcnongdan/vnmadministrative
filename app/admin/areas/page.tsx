"use client";

import { useEffect, useState } from "react";
import { formatCurrencyLarge, formatNumber } from "@/app/utils/format";

interface AreaRow {
  id: string;
  srcProvince: string;
  srcWard: string;
  oldDistrict: string;
  oldWard: string;
  wardCode: string | null;
  province: { name: string };
  ward: { name: string } | null;
  crop: { label: string };
  cropAreaHa: number;
  seasons: number;
  cultivatedHa: number;
  val: number;
}

interface CrosswalkRow {
  id: string;
  srcProvince: string;
  srcWard: string;
  provinceCode: string | null;
  wardCode: string | null;
  method: string;
  note: string | null;
  province: { name: string } | null;
  ward: { code: string; name: string } | null;
}

export default function AdminAreasPage() {
  const [tab, setTab] = useState<"areas" | "crosswalk">("areas");
  const [areas, setAreas] = useState<AreaRow[]>([]);
  const [provinces, setProvinces] = useState<{ code: string; name: string }[]>([]);
  const [crops, setCrops] = useState<{ id: string; label: string }[]>([]);
  const [provinceCode, setProvinceCode] = useState("");
  const [cropId, setCropId] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);

  // Crosswalk tab state
  const [cwItems, setCwItems] = useState<CrosswalkRow[]>([]);
  const [cwProv, setCwProv] = useState("");
  const [cwWards, setCwWards] = useState<{ code: string; name: string }[]>([]);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    if (tab !== "areas") return;
    const qs = new URLSearchParams({ page: String(page) });
    if (provinceCode) qs.set("provinceCode", provinceCode);
    if (cropId) qs.set("cropId", cropId);
    if (search) qs.set("search", search);
    fetch(`/api/admin/areas?${qs.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) {
          setAreas(d.items || []);
          setTotal(d.total || 0);
          if (d.provinces) setProvinces(d.provinces);
          if (d.crops) setCrops(d.crops);
        }
      });
  }, [tab, provinceCode, cropId, search, page]);

  useEffect(() => {
    if (tab !== "crosswalk") return;
    const qs = new URLSearchParams({ method: "UNMATCHED" });
    if (cwProv) qs.set("provinceCode", cwProv);
    fetch(`/api/admin/crosswalk?${qs.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) {
          setCwItems(d.items || []);
          if (d.provinces) setProvinces(d.provinces);
          setCwWards(d.wards || []);
        }
      });
  }, [tab, cwProv]);

  const saveArea = async (a: AreaRow) => {
    setMsg("");
    const res = await fetch("/api/admin/areas", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: a.id,
        cropAreaHa: a.cropAreaHa,
        seasons: a.seasons,
        cultivatedHa: a.cultivatedHa,
      }),
    });
    setMsg(res.ok ? `Đã lưu diện tích ${a.srcWard} (${a.crop.label})` : "Lỗi lưu");
  };

  const assignCrosswalk = async (cwId: string, wardCode: string) => {
    if (!wardCode) return;
    setMsg("");
    const res = await fetch("/api/admin/crosswalk", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: cwId, wardCode }),
    });
    if (res.ok) {
      setMsg("Đã ghép xã thành công! Chạy Tính lại SAM để cập nhật tổng hợp bản đồ.");
      setCwItems((prev) => prev.filter((x) => x.id !== cwId));
    }
  };

  return (
    <div className="space-y-4 max-w-7xl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-black text-slate-900">
            Diện tích (DIEN_TICH) & Khớp xã bản đồ
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Chỉnh sửa diện tích canh tác cấp xã hoặc rà soát ghép mã xã GeoJSON cho các dòng chưa định vị.
          </p>
        </div>
        <div className="flex bg-slate-200 p-1 rounded-lg text-xs font-bold">
          <button
            type="button"
            onClick={() => setTab("areas")}
            className={`px-3 py-1.5 rounded-md transition ${
              tab === "areas" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"
            }`}
          >
            Diện tích ({formatNumber(total)})
          </button>
          <button
            type="button"
            onClick={() => setTab("crosswalk")}
            className={`px-3 py-1.5 rounded-md transition ${
              tab === "crosswalk" ? "bg-white text-amber-800 shadow-sm" : "text-slate-600"
            }`}
          >
            Khớp xã bản đồ
          </button>
        </div>
      </div>

      {msg && (
        <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
          {msg}
        </div>
      )}

      {tab === "areas" ? (
        <>
          <div className="flex flex-wrap gap-2">
            <select
              value={provinceCode}
              onChange={(e) => {
                setProvinceCode(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs"
            >
              <option value="">Tất cả 34 tỉnh</option>
              {provinces.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.name}
                </option>
              ))}
            </select>
            <select
              value={cropId}
              onChange={(e) => {
                setCropId(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs"
            >
              <option value="">Tất cả cây trồng</option>
              {crops.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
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
              placeholder="Tìm tên xã/huyện..."
              className="flex-1 min-w-[200px] px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs"
            />
          </div>

          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 text-[10px] uppercase">
                <tr>
                  <th className="text-left px-3 py-2">Tỉnh / Xã mới</th>
                  <th className="text-left px-3 py-2">Huyện / Xã cũ</th>
                  <th className="text-left px-3 py-2">Cây</th>
                  <th className="text-left px-2 py-2">DT cây (ha)</th>
                  <th className="text-left px-2 py-2">Số vụ</th>
                  <th className="text-left px-2 py-2">DT canh tác</th>
                  <th className="text-right px-3 py-2">Val</th>
                  <th className="text-right px-3 py-2">Lưu</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {areas.map((a) => (
                  <tr key={a.id}>
                    <td className="px-3 py-2">
                      <div className="font-bold">{a.province.name}</div>
                      <div className="text-[10px] text-slate-500">
                        {a.ward?.name || a.srcWard}{" "}
                        {!a.wardCode && (
                          <span className="text-amber-600 font-bold">(Chưa khớp)</span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-[11px] text-slate-500">
                      {a.oldDistrict} / {a.oldWard}
                    </td>
                    <td className="px-3 py-2 font-medium">{a.crop.label}</td>
                    <td className="px-2 py-2">
                      <input
                        type="number"
                        value={a.cropAreaHa}
                        onChange={(e) =>
                          setAreas((prev) =>
                            prev.map((x) =>
                              x.id === a.id
                                ? { ...x, cropAreaHa: parseFloat(e.target.value) || 0 }
                                : x
                            )
                          )
                        }
                        className="w-20 px-1.5 py-1 border rounded text-[11px]"
                      />
                    </td>
                    <td className="px-2 py-2">
                      <input
                        type="number"
                        value={a.seasons}
                        onChange={(e) =>
                          setAreas((prev) =>
                            prev.map((x) =>
                              x.id === a.id
                                ? { ...x, seasons: parseFloat(e.target.value) || 1 }
                                : x
                            )
                          )
                        }
                        className="w-14 px-1.5 py-1 border rounded text-[11px]"
                      />
                    </td>
                    <td className="px-2 py-2">
                      <input
                        type="number"
                        value={a.cultivatedHa}
                        onChange={(e) =>
                          setAreas((prev) =>
                            prev.map((x) =>
                              x.id === a.id
                                ? { ...x, cultivatedHa: parseFloat(e.target.value) || 0 }
                                : x
                            )
                          )
                        }
                        className="w-20 px-1.5 py-1 border rounded text-[11px]"
                      />
                    </td>
                    <td className="px-3 py-2 text-right font-bold text-blue-700">
                      {formatCurrencyLarge(a.val)}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => saveArea(a)}
                        className="px-2.5 py-1 bg-slate-900 text-white rounded text-[10px] font-bold"
                      >
                        Lưu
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
        </>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <select
              value={cwProv}
              onChange={(e) => setCwProv(e.target.value)}
              className="px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs"
            >
              <option value="">Chọn tỉnh để ghép xã ({cwItems.length} chưa khớp)</option>
              {provinces.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.name}
                </option>
              ))}
            </select>
            {!cwProv && (
              <span className="text-xs text-amber-700">
                Chọn 1 tỉnh cụ thể để hiện danh sách xã chuẩn GeoJSON và ghép 1 click.
              </span>
            )}
          </div>

          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 text-[10px] uppercase">
                <tr>
                  <th className="text-left px-4 py-2">Tỉnh nguồn</th>
                  <th className="text-left px-3 py-2">Xã nguồn (Excel)</th>
                  <th className="text-left px-3 py-2">Ghi chú</th>
                  <th className="text-left px-4 py-2">Ghép vào xã GeoJSON</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {cwItems.map((cw) => (
                  <tr key={cw.id}>
                    <td className="px-4 py-2 font-semibold">{cw.srcProvince}</td>
                    <td className="px-3 py-2">{cw.srcWard}</td>
                    <td className="px-3 py-2 text-[10px] text-amber-700">{cw.note || "—"}</td>
                    <td className="px-4 py-2">
                      {cwProv && cwWards.length > 0 ? (
                        <select
                          defaultValue=""
                          onChange={(e) => assignCrosswalk(cw.id, e.target.value)}
                          className="px-2 py-1 border border-slate-300 rounded text-xs"
                        >
                          <option value="">-- Chọn xã chuẩn --</option>
                          {cwWards.map((w) => (
                            <option key={w.code} value={w.code}>
                              {w.name} ({w.code})
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-[10px] text-slate-400">Chọn tỉnh ở trên</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
