"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  LayoutDashboard,
  Database,
  Sliders,
  FlaskConical,
  MapPin,
  Store,
  Users,
  KeyRound,
  ArrowLeft,
  LogOut,
  Menu,
  X,
} from "lucide-react";

const NAV_ITEMS = [
  { href: "/admin", label: "Tổng hợp (TONG_HOP)", icon: LayoutDashboard, exact: true },
  { href: "/admin/datasets", label: "Phiên bản & Tính lại", icon: Database },
  { href: "/admin/parameters", label: "Tham số, Giá & Ảnh SP", icon: Sliders },
  { href: "/admin/regimens", label: "Quy trình (QUY_TRINH)", icon: FlaskConical },
  { href: "/admin/areas", label: "Diện tích & Khớp xã", icon: MapPin },
  { href: "/admin/agents", label: "Đại lý C2", icon: Store },
  { href: "/admin/users", label: "Người dùng & GPS", icon: Users },
  { href: "/admin/mcp", label: "AI / MCP Tokens", icon: KeyRound, adminOnly: true },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [user, setUser] = useState<{ username: string; fullName: string; role: string } | null>(
    null
  );
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  useEffect(() => {
    fetch("/api/auth/session")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.user) setUser(d.user);
      })
      .catch(() => {});
  }, []);

  const isReadOnly = user?.role === "BGD";

  const renderNavContent = (onNavigate?: () => void) => (
    <>
      <div className="p-4 border-b border-slate-800 flex items-center justify-between">
        <div>
          <div className="text-base font-black tracking-tight text-white">VFC Crops Map</div>
          <div className="text-[11px] text-emerald-400 font-bold uppercase tracking-wider mt-0.5">
            Admin Portal • PostgreSQL
          </div>
        </div>
        {onNavigate && (
          <button
            type="button"
            onClick={onNavigate}
            className="md:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
        {NAV_ITEMS.filter((item) => !item.adminOnly || user?.role === "ADMIN").map((item) => {
          const Icon = item.icon;
          const active = item.exact ? pathname === item.href : pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onNavigate}
              className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-xs font-semibold transition ${
                active
                  ? "bg-emerald-600 text-white shadow-sm"
                  : "text-slate-300 hover:bg-slate-800 hover:text-white"
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-800 space-y-1.5">
        {user && (
          <div className="px-3 py-1.5 text-[11px] text-slate-400">
            <div className="font-bold text-slate-200 truncate">{user.fullName}</div>
            <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-slate-800 text-[9px] font-bold text-emerald-400">
              {user.role} {isReadOnly ? "• Chỉ xem" : ""}
            </span>
          </div>
        )}
        <Link
          href="/"
          onClick={onNavigate}
          className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-slate-300 hover:bg-slate-800 hover:text-white transition"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Quay lại Bản đồ</span>
        </Link>
        <button
          type="button"
          onClick={async () => {
            await fetch("/api/auth/logout", { method: "POST" });
            window.location.href = "/login";
          }}
          className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-rose-400 hover:bg-rose-500/10 transition"
        >
          <LogOut className="w-4 h-4" />
          <span>Đăng xuất</span>
        </button>
      </div>
    </>
  );

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-slate-50 text-slate-900">
      {/* Mobile Top Bar with direct Back-to-Map button */}
      <header className="md:hidden sticky top-0 z-30 bg-slate-900 text-white px-3 py-2.5 flex items-center justify-between gap-2 border-b border-slate-800">
        <button
          type="button"
          onClick={() => setMobileNavOpen(true)}
          className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-slate-800 text-xs font-bold text-slate-100"
        >
          <Menu className="w-4 h-4" />
          <span>Menu Admin</span>
        </button>
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Về Bản đồ</span>
        </Link>
      </header>

      {/* Mobile Slide-Over Drawer */}
      {mobileNavOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] bg-slate-900 text-slate-100 flex flex-col h-full z-10 shadow-2xl">
            {renderNavContent(() => setMobileNavOpen(false))}
          </aside>
        </div>
      )}

      {/* Desktop Sidebar */}
      <aside className="hidden md:flex w-64 bg-slate-900 text-slate-100 flex-col shrink-0">
        {renderNavContent()}
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {isReadOnly && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 md:px-6 py-2 text-xs text-amber-800 font-medium">
            Tài khoản <strong>BGD</strong> đang ở chế độ <strong>Chỉ xem</strong> (không thể chỉnh sửa dữ liệu hoặc kích hoạt dataset).
          </div>
        )}
        <main className="flex-1 p-4 md:p-6 overflow-y-auto">{children}</main>
      </div>
    </div>
  );
}
