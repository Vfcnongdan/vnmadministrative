"use client";

import { useState, useEffect } from "react";
import { LogoutIcon } from "@/public/icon/logout";
import { UsersIcon } from "@/public/icon/users";
import Link from "next/link";

export default function HamburgerMenu() {
  const [isOpen, setIsOpen] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);

  useEffect(() => {
    // Check if on iOS
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) && !(window as any).MSStream;
    setIsIOS(ios);

    // Check if already installed
    const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone;
    setIsStandalone(standalone);

    // Check if user is admin
    fetch("/api/auth/session")
      .then(res => res.json())
      .then(data => {
        if (data.user?.username === "admin") {
          setIsAdmin(true);
        }
      })
      .catch(() => { });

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
          <div className={`w-5 h-0.5 bg-gray-600 transition-all ${isOpen ? 'rotate-45 translate-y-2' : ''}`} />
          <div className={`w-5 h-0.5 bg-gray-600 transition-all ${isOpen ? 'opacity-0' : ''}`} />
          <div className={`w-5 h-0.5 bg-gray-600 transition-all ${isOpen ? '-rotate-45 -translate-y-2' : ''}`} />
        </div>
      </button>

      {isOpen && (
        <div className="absolute top-12 right-0 w-48 bg-white rounded-xl shadow-2xl border border-gray-100 py-2 animate-in fade-in slide-in-from-top-2 duration-200">
          {!isStandalone && (
            <div className="w-full">
              <button
                onClick={handleInstall}
                disabled={!deferredPrompt && !isIOS}
                className={`w-full px-4 py-3 text-left text-sm flex items-center gap-3 transition-colors ${deferredPrompt || isIOS
                  ? 'text-gray-700 hover:bg-blue-50 hover:text-blue-600'
                  : 'text-gray-300 cursor-not-allowed'
                  }`}
              >
                <div className="w-8 h-8 rounded-lg overflow-hidden flex-shrink-0 border border-gray-100">
                  <img src="/icon-512.png" alt="App Icon" className="w-full h-full object-cover" />
                </div>
                <div className="flex flex-col">
                  <span className="font-bold">Cài đặt Ứng dụng</span>
                  {isIOS && !deferredPrompt && (
                    <span className="text-[10px] text-blue-500 font-medium">Nhấn Chia sẻ &gt; Thêm vào màn hình chính</span>
                  )}
                  {!isIOS && !deferredPrompt && (
                    <span className="text-[10px] text-gray-400">Đã cài đặt hoặc không hỗ trợ</span>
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
                href="/admin/users"
                className="w-full px-4 py-3 text-left text-sm text-blue-600 hover:bg-blue-50 flex items-center gap-3 transition-colors"
                onClick={() => setIsOpen(false)}
              >
                <UsersIcon className="w-[18px] h-[18px]" />
                <span className="font-bold">Quản lý User</span>
              </Link>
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
