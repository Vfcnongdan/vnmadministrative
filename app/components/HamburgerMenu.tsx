"use client";

import { useState, useEffect } from "react";
import { LogoutIcon } from "@/app/components/icons/logout";
import { UsersIcon } from "@/app/components/icons/users";
import { User } from "@/app/types/user";
import Link from "next/link";

interface HamburgerMenuProps {
  trackedUsers?: User[];
  onUserClick?: (user: User) => void;
}

export default function HamburgerMenu({
  trackedUsers = [],
  onUserClick,
}: HamburgerMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [isTrackingOpen, setIsTrackingOpen] = useState(false);
  const [username, setUsername] = useState<string | null>(null);
  const [userRole, setUserRole] = useState<string | null>(null);

  useEffect(() => {
    // Check if on iOS
    const ios =
      /iPad|iPhone|iPod/.test(navigator.userAgent) && !(window as any).MSStream;
    setIsIOS(ios);

    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as any).standalone;
    setIsStandalone(standalone);

    fetch("/api/auth/session")
      .then((res) => res.json())
      .then((data) => {
        if (data.user) {
          setUsername(data.user.name || data.user.username);
          const roleUpper = String(data.user.role || "").toUpperCase();
          setUserRole(roleUpper);
          if (roleUpper === "ADMIN" || roleUpper === "BGD") {
            setIsAdmin(true);
          }
        }
      })
      .catch(() => {});

    const handler = (e: any) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  useEffect(() => {
    if (isOpen) {
      document.body.classList.add("no-scroll");
    } else {
      document.body.classList.remove("no-scroll");
    }
    return () => {
      document.body.classList.remove("no-scroll");
    };
  }, [isOpen]);

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === "accepted") {
      setDeferredPrompt(null);
    }
    setIsOpen(false);
  };

  return (
    <div className="absolute top-[62px] right-[12px] z-[1000]">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="w-10 h-10 bg-white rounded-lg shadow-lg flex items-center justify-center hover:bg-gray-50 transition-colors border border-gray-100"
      >
        <div className="space-y-1.5">
          <div
            className={`w-5 h-0.5 bg-gray-600 transition-all ${isOpen ? "rotate-45 translate-y-2" : ""}`}
          />
          <div
            className={`w-5 h-0.5 bg-gray-600 transition-all ${isOpen ? "opacity-0" : ""}`}
          />
          <div
            className={`w-5 h-0.5 bg-gray-600 transition-all ${isOpen ? "-rotate-45 -translate-y-2" : ""}`}
          />
        </div>
      </button>

      {isOpen && (
        <div className="absolute top-12 right-0 w-64 bg-white rounded-xl shadow-2xl border border-gray-100 py-2 animate-in fade-in slide-in-from-top-2 duration-200">
          {username && (
            <div className="px-4 py-1.5 text-[10px] text-gray-400 border-b border-gray-50 mb-1">
              Hello, <span className="text-gray-600 font-bold">{username}</span>
            </div>
          )}
          {!isStandalone && (
            <div className="w-full">
              <button
                onClick={handleInstall}
                disabled={!deferredPrompt && !isIOS}
                className={`w-full px-4 py-3 text-left text-sm flex items-center gap-3 transition-colors ${
                  deferredPrompt || isIOS
                    ? "text-gray-700 hover:bg-blue-50 hover:text-blue-600"
                    : "text-gray-300 cursor-not-allowed"
                }`}
              >
                <div className="w-8 h-8 rounded-lg overflow-hidden flex-shrink-0 border border-gray-100">
                  <img
                    src="/icon-512.png"
                    alt="App Icon"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="flex flex-col">
                  <span className="font-bold">Cài đặt Ứng dụng</span>
                  {isIOS && !deferredPrompt && (
                    <span className="text-[10px] text-blue-500 font-medium">
                      Nhấn Chia sẻ &gt; Thêm vào màn hình chính
                    </span>
                  )}
                  {!isIOS && !deferredPrompt && (
                    <span className="text-[10px] text-gray-400">
                      Đã cài đặt hoặc không hỗ trợ
                    </span>
                  )}
                </div>
              </button>
              <div className="h-px bg-gray-100 my-1"></div>
            </div>
          )}

          <button
            onClick={async () => {
              await fetch("/api/logout", { method: "POST" });
              window.location.href = "/login";
            }}
            className="w-full px-4 py-3 text-left text-sm text-red-600 hover:bg-red-50 flex items-center gap-3 transition-colors"
          >
            <LogoutIcon className="w-[18px] h-[18px]" />
            <span className="font-bold">Đăng xuất</span>
          </button>

          {isAdmin && (
            <>
              <div className="h-px bg-gray-100 my-1"></div>
              <Link
                href="/admin"
                className="w-full px-4 py-3 text-left text-sm text-emerald-700 hover:bg-emerald-50 flex items-center gap-3 transition-colors"
                onClick={() => setIsOpen(false)}
              >
                <span className="text-base">⚙️</span>
                <span className="font-bold">Quản trị Crops Map</span>
              </Link>
              <Link
                href="/admin/users"
                className="w-full px-4 py-2.5 text-left text-sm text-blue-600 hover:bg-blue-50 flex items-center gap-3 transition-colors"
                onClick={() => setIsOpen(false)}
              >
                <UsersIcon className="w-[18px] h-[18px]" />
                <span className="font-bold">Quản lý User & GPS</span>
              </Link>
              
              {(userRole === "ADMIN" || userRole === "BGD") && (
                <div className="px-2 pb-2">
                  <button
                    onClick={() => setIsTrackingOpen(!isTrackingOpen)}
                    className={`w-full px-4 py-2 text-left text-xs font-bold uppercase tracking-wider flex items-center justify-between transition-colors rounded-lg ${isTrackingOpen ? "text-blue-600 bg-blue-50" : "text-gray-500 hover:bg-gray-50"}`}
                  >
                    <div className="flex items-center gap-2">
                      <div className="w-1.5 h-1.5 rounded-full bg-yellow-400 animate-pulse"></div>
                      <span>Đang theo dõi ({trackedUsers.length})</span>
                    </div>
                    <svg
                      className={`w-4 h-4 transition-transform duration-300 ${isTrackingOpen ? "rotate-180" : ""}`}
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M19 9l-7 7-7-7"
                      />
                    </svg>
                  </button>

                  <div
                    className={`overflow-hidden transition-all duration-300 ${isTrackingOpen ? "max-h-[300px] mt-1" : "max-h-0"}`}
                  >
                    <div className="space-y-0.5 max-h-[300px] overflow-y-auto px-1 py-1">
                      {trackedUsers.length > 0 ? (
                        trackedUsers.map((user) => (
                          <button
                            key={`menu-track-${user.username}`}
                            onClick={() => {
                              onUserClick?.(user);
                              setIsOpen(false);
                            }}
                            className="w-full px-3 py-2.5 text-left hover:bg-gray-50 rounded-md transition-colors flex flex-col group border border-transparent hover:border-gray-100"
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-sm font-semibold text-gray-700 group-hover:text-blue-600 transition-colors">
                                {user.name || user.username}
                              </span>
                              {user.lat && user.lng ? (
                                <span className="text-[9px] bg-green-100 text-green-700 px-1.5 py-0.5 rounded-full font-bold">
                                  LIVE
                                </span>
                              ) : (
                                <span className="text-[9px] bg-gray-100 text-gray-400 px-1.5 py-0.5 rounded-full">
                                  OFFLINE
                                </span>
                              )}
                            </div>
                            {user.lastActive && (
                              <span className="text-[10px] text-gray-400 mt-0.5">
                                Cập nhật:{" "}
                                {new Date(user.lastActive).toLocaleTimeString(
                                  "vi-VN",
                                  { hour: "2-digit", minute: "2-digit" },
                                )}
                              </span>
                            )}
                          </button>
                        ))
                      ) : (
                        <div className="px-3 py-4 text-center">
                          <p className="text-xs text-gray-400 italic">
                            Chưa có user nào được đánh dấu theo dõi
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}

          <div className="h-px bg-gray-100 my-1"></div>

          <div className="px-4 py-2 text-[10px] text-gray-400 font-medium uppercase tracking-wider">
            Phiên bản v2.1.0
          </div>
        </div>
      )}
    </div>
  );
}
