"use client";

import { useEffect, useState } from "react";

interface AdminUserRow {
  id: string;
  username: string;
  fullName: string;
  role: string;
  legacyRole: string | null;
  isActive: boolean;
  passwordAlgo: string;
  mustChangePassword: boolean;
  loginCount: number;
  zaloPhone: string | null;
  lastLoginAt: string | null;
  isWatched: boolean;
  lat?: number;
  lng?: number;
  lastUpdate?: string;
}

const ROLES = ["ADMIN", "BGD", "KD", "MAR", "CT", "BRANDING"] as const;

export default function AdminUsersPage() {
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentRole, setCurrentRole] = useState<string>("");
  const [msg, setMsg] = useState("");
  const [search, setSearch] = useState("");

  // Create user modal form
  const [showCreate, setShowCreate] = useState(false);
  const [newUsername, setNewUsername] = useState("");
  const [newFullName, setNewFullName] = useState("");
  const [newRole, setNewRole] = useState<string>("KD");
  const [newPassword, setNewPassword] = useState("");
  const [newZalo, setNewZalo] = useState("");

  const load = async () => {
    setLoading(true);
    try {
      const [sRes, uRes] = await Promise.all([
        fetch("/api/auth/session"),
        fetch("/api/admin/users"),
      ]);
      if (sRes.ok) {
        const sd = await sRes.json();
        setCurrentRole(sd.user?.role || "");
      }
      if (uRes.ok) {
        const ud = await uRes.json();
        setUsers(ud.users || []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const isAdmin = currentRole === "ADMIN";

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg("");
    const res = await fetch("/api/admin/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: newUsername,
        fullName: newFullName,
        role: newRole,
        password: newPassword,
        zaloPhone: newZalo || null,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      setShowCreate(false);
      setNewUsername("");
      setNewFullName("");
      setNewPassword("");
      setNewZalo("");
      setMsg(`Đã tạo tài khoản "${data.user.username}" (bắt buộc đổi MK lần đầu).`);
      load();
    } else {
      setMsg(data.message || "Lỗi tạo user");
    }
  };

  const patchUser = async (id: string, payload: Record<string, unknown>, label: string) => {
    setMsg("");
    const res = await fetch(`/api/admin/users/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (res.ok) {
      if (data.tempPassword) {
        setMsg(`Đã reset mật khẩu (${label}). Mật khẩu tạm: ${data.tempPassword}`);
      } else {
        setMsg(`Thành công: ${label}`);
      }
      load();
    } else {
      setMsg(data.message || "Thao tác thất bại");
    }
  };

  const toggleWatch = async (targetId: string) => {
    const nextUsers = users.map((u) =>
      u.id === targetId ? { ...u, isWatched: !u.isWatched } : u
    );
    setUsers(nextUsers);
    const trackedUserIds = nextUsers.filter((u) => u.isWatched).map((u) => u.id);
    await fetch("/api/admin/users/watchlist", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ trackedUserIds }),
    });
  };

  const filtered = users.filter((u) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      u.username.toLowerCase().includes(q) ||
      u.fullName.toLowerCase().includes(q) ||
      u.role.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4 max-w-7xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-slate-900">
            Quản lý Người dùng & GPS Tracking ({users.length})
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Quản trị tài khoản trực tiếp trên PostgreSQL + Redis (không còn dùng Google Sheet/GAS).
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={() => setShowCreate(!showCreate)}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-lg"
          >
            + Tạo tài khoản mới
          </button>
        )}
      </div>

      {showCreate && isAdmin && (
        <form
          onSubmit={handleCreate}
          className="bg-white p-4 rounded-xl border border-blue-200 shadow-sm grid grid-cols-1 md:grid-cols-6 gap-2 items-end"
        >
          <div>
            <label className="block text-[10px] font-bold text-slate-500 mb-1">Username</label>
            <input
              required
              value={newUsername}
              onChange={(e) => setNewUsername(e.target.value)}
              className="w-full px-2.5 py-1.5 border rounded text-xs"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold text-slate-500 mb-1">Họ tên</label>
            <input
              required
              value={newFullName}
              onChange={(e) => setNewFullName(e.target.value)}
              className="w-full px-2.5 py-1.5 border rounded text-xs"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold text-slate-500 mb-1">Role</label>
            <select
              value={newRole}
              onChange={(e) => setNewRole(e.target.value)}
              className="w-full px-2.5 py-1.5 border rounded text-xs"
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-bold text-slate-500 mb-1">Mật khẩu tạm</label>
            <input
              required
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full px-2.5 py-1.5 border rounded text-xs"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold text-slate-500 mb-1">SĐT Zalo</label>
            <input
              value={newZalo}
              onChange={(e) => setNewZalo(e.target.value)}
              className="w-full px-2.5 py-1.5 border rounded text-xs"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded"
          >
            Tạo user
          </button>
        </form>
      )}

      {msg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
          {msg}
        </div>
      )}

      <input
        type="text"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Tìm theo username, họ tên, role..."
        className="w-full max-w-md px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs"
      />

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
        {loading ? (
          <div className="p-6 text-xs text-slate-500">Đang tải...</div>
        ) : (
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-500 text-[10px] uppercase">
              <tr>
                <th className="text-left px-3 py-2">Theo dõi GPS</th>
                <th className="text-left px-3 py-2">Tài khoản</th>
                <th className="text-left px-3 py-2">Role</th>
                <th className="text-left px-3 py-2">Trạng thái / Bảo mật</th>
                <th className="text-left px-3 py-2">Vị trí gần nhất</th>
                {isAdmin && <th className="text-right px-3 py-2">Thao tác</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((u) => {
                const trackable = u.role !== "ADMIN" && u.role !== "BGD";
                return (
                  <tr key={u.id} className={!u.isActive ? "bg-slate-50/70 opacity-60" : ""}>
                    <td className="px-3 py-2">
                      {trackable ? (
                        <input
                          type="checkbox"
                          checked={u.isWatched}
                          onChange={() => toggleWatch(u.id)}
                          className="w-4 h-4 accent-blue-600 cursor-pointer"
                        />
                      ) : (
                        <span className="text-[10px] text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <div className="font-bold text-slate-900">{u.fullName}</div>
                      <div className="text-[10px] text-slate-500 font-mono">
                        @{u.username} • {u.loginCount} lần ĐN
                        {u.zaloPhone ? ` • Zalo: ${u.zaloPhone}` : ""}
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      {isAdmin ? (
                        <select
                          value={u.role}
                          onChange={(e) =>
                            patchUser(u.id, { role: e.target.value }, `Đổi role ${u.username}`)
                          }
                          className="px-2 py-1 border rounded text-[11px] font-bold"
                        >
                          {ROLES.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="px-2 py-0.5 rounded bg-slate-100 font-bold text-[10px]">
                          {u.role}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 space-x-1">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                          u.isActive
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-rose-100 text-rose-700"
                        }`}
                      >
                        {u.isActive ? "Active" : "Khóa"}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-mono">
                        {u.passwordAlgo}
                      </span>
                      {u.mustChangePassword && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                          Đổi MK
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-[10px] text-slate-500">
                      {u.lat && u.lng ? (
                        <div>
                          <div className="font-mono text-slate-700">
                            {u.lat.toFixed(4)}, {u.lng.toFixed(4)}
                          </div>
                          {u.lastUpdate && (
                            <div>{new Date(u.lastUpdate).toLocaleString("vi-VN")}</div>
                          )}
                        </div>
                      ) : (
                        "—"
                      )}
                    </td>
                    {isAdmin && (
                      <td className="px-3 py-2 text-right space-x-1 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() =>
                            patchUser(
                              u.id,
                              { isActive: !u.isActive },
                              `${u.isActive ? "Khóa" : "Mở khóa"} ${u.username}`
                            )
                          }
                          className="px-2 py-1 border rounded text-[10px] font-bold hover:bg-slate-50"
                        >
                          {u.isActive ? "Khóa" : "Mở"}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            patchUser(
                              u.id,
                              { action: "reset_password" },
                              `Reset MK ${u.username}`
                            )
                          }
                          className="px-2 py-1 bg-amber-50 border border-amber-200 text-amber-800 rounded text-[10px] font-bold"
                        >
                          Reset MK
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            patchUser(
                              u.id,
                              { action: "force_logout" },
                              `Buộc đăng xuất ${u.username}`
                            )
                          }
                          className="px-2 py-1 bg-rose-50 border border-rose-200 text-rose-700 rounded text-[10px] font-bold"
                        >
                          Đá phiên
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
