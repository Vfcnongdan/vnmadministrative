"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { UsersIcon } from "@/app/components/icons/users";
import { ShieldIcon } from "@/app/components/icons/shield";
import { LoadingSpinner } from "@/app/components/icons/spinner";
import { User } from "@/app/types/user";

export default function AdminUsersPage() {
  const [users, setUsers] = useState<User[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [passwordToHash, setPasswordToHash] = useState("");
  const [hashedOutput, setHashedOutput] = useState("");
  const router = useRouter();

  useEffect(() => {
    fetchUsers();
  }, []);

  const fetchUsers = async () => {
    try {
      const res = await fetch("/api/admin/users");
      if (res.status === 401) {
        router.push("/");
        return;
      }
      const data = await res.json();
      if (data.success) {
        setUsers(data.users);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleHashPassword = async () => {
    if (!passwordToHash) return;

    // Web Crypto API for SHA-256
    const msgUint8 = new TextEncoder().encode(passwordToHash);
    const hashBuffer = await crypto.subtle.digest('SHA-256', msgUint8);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');

    setHashedOutput(hashHex);
  };

  const matchedUserState: Record<string, string> = {
    active: "Hoạt động",
    blocked: "Khóa",
  };

  return (
    <div className="min-h-screen bg-slate-50 font-sans">
      {/* Header */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button onClick={() => router.push("/")} className="p-2 hover:bg-slate-100 rounded-lg transition-colors">
              <ShieldIcon className="w-6 h-6 text-blue-600" />
            </button>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">Quản lý người dùng</h1>
          </div>
          <button
            onClick={() => router.push("/")}
            className="text-sm font-medium text-slate-500 hover:text-slate-900"
          >
            Quay lại bản đồ
          </button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">

        {/* User Table Section */}
        <section className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="p-6 border-b border-slate-100 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <UsersIcon className="w-5 h-5 text-blue-600" />
              <h2 className="font-bold text-slate-800">Danh sách tài khoản</h2>
            </div>
            <span className="bg-blue-50 text-blue-600 text-xs font-bold px-2.5 py-1 rounded-full border border-blue-100">
              {users.length} Users
            </span>
          </div>

          <div className="overflow-x-auto">
            {isLoading ? (
              <div className="p-12 flex flex-col items-center justify-center text-slate-400 gap-3">
                <LoadingSpinner className="text-blue-500 w-8 h-8" />
                <p className="text-sm">Đang tải danh sách...</p>
              </div>
            ) : (
              <table className="w-full text-left">
                <thead className="bg-slate-50 text-slate-500 text-[10px] font-bold uppercase tracking-widest">
                  <tr>
                    <th className="px-6 py-4">Tên đăng nhập</th>
                    <th className="px-6 py-4">Vai trò/Tên</th>
                    <th className="px-6 py-4">Trạng thái</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map((user, idx) => (
                    <tr key={idx} className="hover:bg-slate-50/50 transition-colors">
                      <td className="px-6 py-4">
                        <span className="font-mono text-sm text-slate-700 font-bold">{user.username}</span>
                      </td>
                      <td className="px-6 py-4">
                        <span className="text-sm text-slate-600">{user.name}</span>
                      </td>
                      <td className="px-6 py-4">
                        <span className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[10px] font-bold border ${user.status === 'active'
                          ? 'bg-green-50 text-green-600 border-green-100'
                          : 'bg-red-50 text-red-600 border-red-100'
                          }`}>
                          <span className={`w-1 h-1 rounded-full ${user.status === 'active' ? 'bg-green-500' : 'bg-red-500'}`}></span>
                          {matchedUserState[`${user.status}`] || user.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>

        {/* Password Hasher Section */}
        <section className="grid md:grid-cols-2 gap-8">
          <div className="bg-gradient-to-br from-slate-900 to-indigo-950 rounded-2xl p-8 text-white shadow-xl shadow-indigo-200">
            <h2 className="text-xl font-bold mb-4 flex items-center gap-2">
              <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3y-3.5-3.5-3z" /></svg>
              Công cụ Hash mật khẩu
            </h2>
            <p className="text-slate-300 text-sm mb-6 leading-relaxed">
              Nhập mật khẩu văn bản thô để nhận mã băm SHA-256. Sử dụng mã này để cập nhật trực tiếp vào cột <code className="bg-white/10 px-1.5 py-0.5 rounded text-blue-300">hashed_password</code> trên Google Sheet.
            </p>

            <div className="space-y-4">
              <input
                type="text"
                value={passwordToHash}
                onChange={(e) => setPasswordToHash(e.target.value)}
                placeholder="Nhập password muốn hash..."
                className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
              />
              <button
                onClick={handleHashPassword}
                className="w-full bg-blue-600 hover:bg-blue-500 text-white font-bold py-3 rounded-xl transition-all active:scale-[0.98]"
              >
                Generate SHA-256
              </button>
            </div>
          </div>

          <div className="bg-white rounded-2xl p-8 border border-slate-200 flex flex-col justify-center">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-2 block">Kết quả băm</span>
            <div className="bg-slate-50 border border-slate-100 rounded-xl p-4 break-all min-h-[80px] flex items-center justify-center">
              {hashedOutput ? (
                <div className="w-full">
                  <p className="text-sm font-mono text-slate-700 font-bold leading-relaxed">{hashedOutput}</p>
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(hashedOutput);
                      alert("Đã copy!");
                    }}
                    className="mt-3 text-[10px] text-blue-600 font-bold uppercase hover:underline"
                  >
                    Copy to clipboard
                  </button>
                </div>
              ) : (
                <p className="text-sm text-slate-400 italic font-medium">Kết quả sẽ hiển thị ở đây</p>
              )}
            </div>
          </div>
        </section>

      </main>
    </div>
  );
}
