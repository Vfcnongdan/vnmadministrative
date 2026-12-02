"use client";

import { useEffect, useState } from "react";
import { KeyRound, Plus, Copy, Check, Trash2, ShieldAlert, Terminal } from "lucide-react";

interface McpTokenRecord {
  id: string;
  name: string;
  tokenPrefix: string;
  scope: string;
  lastUsedAt: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  createdBy: { id: string; username: string; fullName: string };
}

const TOOL_SUMMARY = [
  { name: "get_overview", desc: "Tổng hợp toàn quốc (TONG_HOP): DT, Vol, Val, 12 tháng, nhóm cây/SP", rw: false },
  { name: "list_filters", desc: "Danh sách cây trồng, sản phẩm, vùng, NVBH", rw: false },
  { name: "list_provinces", desc: "Số liệu SAM 34 tỉnh/thành (lọc theo cây, nhóm SP, tháng)", rw: false },
  { name: "get_province_detail", desc: "Chi tiết 1 tỉnh + toàn bộ xã/phường trong tỉnh", rw: false },
  { name: "get_ward_detail", desc: "Chi tiết 1 xã/phường + quy trình + diện tích đất trồng", rw: false },
  { name: "search_agents", desc: "Tìm kiếm & lọc đại lý C2 (tên, mã KH, SĐT, vùng, NVBH)", rw: false },
  { name: "list_regimens", desc: "Tra cứu công thức quy trình (QUY_TRINH)", rw: false },
  { name: "list_land_areas", desc: "Tra cứu diện tích đất trồng (DIEN_TICH)", rw: false },
  { name: "list_parameters", desc: "Tham số SAM, bảng giá SP, mùa vụ, danh sách Dataset", rw: false },
  { name: "list_users_and_locations", desc: "Danh sách người dùng & vị trí GPS mới nhất", rw: false },
  { name: "list_audit_logs", desc: "Nhật ký thao tác hệ thống", rw: false },
  { name: "upsert_agent", desc: "Thêm / cập nhật đại lý C2 theo customerCode", rw: true },
  { name: "update_product_price", desc: "Cập nhật giá sản phẩm trong dataset active", rw: true },
  { name: "recalculate_dataset", desc: "Chạy tính lại SAM & làm mới cache bản đồ", rw: true },
];

export default function McpTokensPage() {
  const [role, setRole] = useState<string | null>(null);
  const [tokens, setTokens] = useState<McpTokenRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Create form
  const [name, setName] = useState("");
  const [scope, setScope] = useState<"read" | "read_write">("read");
  const [expiresInDays, setExpiresInDays] = useState<string>("90");
  const [creating, setCreating] = useState(false);

  // Newly created raw token (shown once)
  const [newRawToken, setNewRawToken] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const origin =
    typeof window !== "undefined" ? window.location.origin : "https://map.vfcnongdan.com";
  const mcpUrl = `${origin}/api/mcp`;

  const loadData = async () => {
    setLoading(true);
    setError("");
    try {
      const sRes = await fetch("/api/auth/session");
      const sData = sRes.ok ? await sRes.json() : null;
      const userRole = sData?.user?.role || null;
      setRole(userRole);
      if (userRole !== "ADMIN") {
        setLoading(false);
        return;
      }

      const res = await fetch("/api/admin/mcp-tokens");
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Không tải được danh sách token");
      setTokens(data.tokens || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi tải dữ liệu");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const sRes = await fetch("/api/auth/session");
        const sData = sRes.ok ? await sRes.json() : null;
        const userRole = sData?.user?.role || null;
        if (cancelled) return;
        setRole(userRole);
        if (userRole === "ADMIN") {
          const res = await fetch("/api/admin/mcp-tokens");
          const data = await res.json();
          if (cancelled) return;
          if (!res.ok) throw new Error(data.message || "Không tải được danh sách token");
          setTokens(data.tokens || []);
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Lỗi tải dữ liệu");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleCopy = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    setError("");
    setNewRawToken(null);
    try {
      const res = await fetch("/api/admin/mcp-tokens", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          scope,
          expiresInDays: expiresInDays === "never" ? null : Number(expiresInDays),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Không tạo được token");
      setNewRawToken(data.token);
      setName("");
      await loadData();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi tạo token");
    } finally {
      setCreating(false);
    }
  };

  const handleRevoke = async (id: string, permanent = false) => {
    const msg = permanent
      ? "Xóa vĩnh viễn token này khỏi danh sách?"
      : "Thu hồi token này? Claude / AI Agent đang dùng token này sẽ bị ngắt kết nối ngay.";
    if (!confirm(msg)) return;
    const res = await fetch(`/api/admin/mcp-tokens/${id}${permanent ? "?permanent=1" : ""}`, {
      method: "DELETE",
    });
    if (res.ok) await loadData();
  };

  if (loading) {
    return <div className="text-sm text-slate-500">Đang kiểm tra quyền và tải MCP Tokens...</div>;
  }

  if (role !== "ADMIN") {
    return (
      <div className="max-w-xl mx-auto mt-12 bg-white border border-rose-200 rounded-xl p-6 shadow-sm flex items-start gap-3">
        <ShieldAlert className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
        <div>
          <h1 className="text-base font-bold text-slate-900">Không có quyền truy cập</h1>
          <p className="text-sm text-slate-600 mt-1">
            Chỉ tài khoản <strong>ADMIN</strong> mới được phép xem và tạo MCP Token kết nối Claude / AI Agent.
          </p>
        </div>
      </div>
    );
  }

  const claudeCliCmd = newRawToken
    ? `claude mcp add --transport http vfc-crops-map ${mcpUrl} --header "Authorization: Bearer ${newRawToken}"`
    : "";

  const mcpJsonConfig = newRawToken
    ? JSON.stringify(
        {
          mcpServers: {
            "vfc-crops-map": {
              url: mcpUrl,
              headers: {
                Authorization: `Bearer ${newRawToken}`,
              },
            },
          },
        },
        null,
        2
      )
    : "";

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-black text-slate-900 flex items-center gap-2">
            <KeyRound className="w-5 h-5 text-emerald-600" />
            AI / MCP Tokens (Claude & AI Agents)
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Endpoint Streamable HTTP MCP: <code className="bg-slate-200/70 px-1.5 py-0.5 rounded font-mono text-slate-800">{mcpUrl}</code>
          </p>
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium px-4 py-3 rounded-xl">
          {error}
        </div>
      )}

      {/* Create Form */}
      <form
        onSubmit={handleCreate}
        className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4"
      >
        <h2 className="text-sm font-bold text-slate-800">Tạo MCP Token mới</h2>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
          <div className="md:col-span-2">
            <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
              Tên gợi nhớ (vd: Claude Desktop - Sếp, Cursor Dev)
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Claude Code - Admin"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
              Quyền hạn
            </label>
            <select
              value={scope}
              onChange={(e) => setScope(e.target.value as "read" | "read_write")}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="read">Chỉ đọc (An toàn)</option>
              <option value="read_write">Đọc &amp; Ghi (Cập nhật SP/Đại lý)</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
              Thời hạn
            </label>
            <select
              value={expiresInDays}
              onChange={(e) => setExpiresInDays(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="30">30 ngày</option>
              <option value="90">90 ngày</option>
              <option value="365">1 năm</option>
              <option value="never">Không hết hạn</option>
            </select>
          </div>
        </div>
        <button
          type="submit"
          disabled={creating}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition disabled:opacity-60 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>{creating ? "Đang tạo..." : "Tạo Token mới"}</span>
        </button>
      </form>

      {/* One-time reveal box */}
      {newRawToken && (
        <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-black text-emerald-900">
                Token đã được tạo! Hãy copy ngay bây giờ (chỉ hiển thị 1 lần duy nhất)
              </h3>
              <p className="text-xs text-emerald-700 mt-0.5">
                Hệ thống chỉ lưu mã băm SHA-256 trong cơ sở dữ liệu để bảo mật.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleCopy("raw", newRawToken)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800 cursor-pointer shrink-0"
            >
              {copiedKey === "raw" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedKey === "raw" ? "Đã copy Token" : "Copy Token"}</span>
            </button>
          </div>

          <div className="bg-white border border-emerald-200 rounded-lg p-2.5 font-mono text-xs text-slate-900 break-all select-all">
            {newRawToken}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-slate-900 text-slate-100 rounded-lg p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-emerald-400 flex items-center gap-1.5">
                  <Terminal className="w-3.5 h-3.5" />
                  Claude Code CLI (1 lệnh)
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy("cli", claudeCliCmd)}
                  className="text-[11px] px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                >
                  {copiedKey === "cli" ? "Đã copy" : "Copy"}
                </button>
              </div>
              <pre className="text-[11px] font-mono whitespace-pre-wrap break-all text-slate-200">
                {claudeCliCmd}
              </pre>
            </div>

            <div className="bg-slate-900 text-slate-100 rounded-lg p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-emerald-400">
                  JSON Config (Claude Desktop / Cursor / Antigravity)
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy("json", mcpJsonConfig)}
                  className="text-[11px] px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                >
                  {copiedKey === "json" ? "Đã copy" : "Copy"}
                </button>
              </div>
              <pre className="text-[11px] font-mono whitespace-pre-wrap break-all text-slate-200">
                {mcpJsonConfig}
              </pre>
            </div>
          </div>
        </div>
      )}

      {/* Token List */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-800">Danh sách MCP Tokens ({tokens.length})</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-500 uppercase text-[10px]">
              <tr>
                <th className="px-4 py-2.5">Tên</th>
                <th className="px-4 py-2.5">Prefix</th>
                <th className="px-4 py-2.5">Quyền</th>
                <th className="px-4 py-2.5">Người tạo</th>
                <th className="px-4 py-2.5">Lần dùng cuối</th>
                <th className="px-4 py-2.5">Hết hạn</th>
                <th className="px-4 py-2.5">Trạng thái</th>
                <th className="px-4 py-2.5 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {tokens.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-400">
                    Chưa có MCP token nào. Tạo token đầu tiên ở phía trên để kết nối Claude.
                  </td>
                </tr>
              ) : (
                tokens.map((t) => {
                  const expired = Boolean(t.expiresAt && new Date(t.expiresAt) <= new Date());
                  const revoked = Boolean(t.revokedAt);
                  return (
                    <tr key={t.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 font-semibold text-slate-900">{t.name}</td>
                      <td className="px-4 py-2.5 font-mono text-slate-600">{t.tokenPrefix}</td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            t.scope === "read_write"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-blue-100 text-blue-800"
                          }`}
                        >
                          {t.scope === "read_write" ? "Đọc & Ghi" : "Chỉ đọc"}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">{t.createdBy.username}</td>
                      <td className="px-4 py-2.5 text-slate-500">
                        {t.lastUsedAt ? new Date(t.lastUsedAt).toLocaleString("vi-VN") : "Chưa dùng"}
                      </td>
                      <td className="px-4 py-2.5 text-slate-500">
                        {t.expiresAt ? new Date(t.expiresAt).toLocaleDateString("vi-VN") : "Vĩnh viễn"}
                      </td>
                      <td className="px-4 py-2.5">
                        {revoked ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700">
                            Đã thu hồi
                          </span>
                        ) : expired ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 text-slate-700">
                            Hết hạn
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700">
                            Đang hoạt động
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right space-x-2">
                        {!revoked && (
                          <button
                            type="button"
                            onClick={() => handleRevoke(t.id, false)}
                            className="text-rose-600 hover:underline font-semibold cursor-pointer"
                          >
                            Thu hồi
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleRevoke(t.id, true)}
                          className="text-slate-400 hover:text-rose-600 inline-flex items-center cursor-pointer"
                          title="Xóa vĩnh viễn"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Supported MCP Tools reference */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
        <h2 className="text-sm font-bold text-slate-800 mb-3">
          Danh sách Tools MCP cung cấp cho Claude / AI Agent ({TOOL_SUMMARY.length} tools)
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
          {TOOL_SUMMARY.map((tool) => (
            <div
              key={tool.name}
              className="flex items-start justify-between gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-100"
            >
              <div>
                <code className="font-mono font-bold text-slate-900">{tool.name}</code>
                <p className="text-[11px] text-slate-600 mt-0.5">{tool.desc}</p>
              </div>
              <span
                className={`shrink-0 px-1.5 py-0.5 rounded text-[9px] font-bold ${
                  tool.rw ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"
                }`}
              >
                {tool.rw ? "READ/WRITE" : "READ"}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
