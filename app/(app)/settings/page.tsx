"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Users,
  UserPlus,
  Shield,
  Search,
  CheckCircle2,
  AlertCircle,
  X,
  Lock,
  RefreshCw,
} from "lucide-react";
import { authFetch, getStoredAuth } from "@/lib/auth-client";
import { MIN_PASSWORD_LENGTH } from "@/lib/password-policy";

interface UserItem {
  id: number;
  name: string;
  email: string;
  role: "ADMIN" | "ANALYST" | "VIEWER";
  createdAt: string;
  tenant?: {
    id: number;
    name: string;
    slug: string;
  };
}

export default function SettingsPage() {
  const [users, setUsers] = useState<UserItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newRole, setNewRole] = useState<"ADMIN" | "ANALYST" | "VIEWER">("ANALYST");
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState("");
  const [successNotice, setSuccessNotice] = useState("");

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await authFetch("/api/users");
      const data = await res.json();
      if (res.status === 403 || res.status === 401) {
        setIsAdmin(false);
        setError("Hanya Administrator yang memiliki akses ke halaman ini.");
        return;
      }
      if (!res.ok) throw new Error(data.error || "Gagal memuat daftar pengguna");
      setIsAdmin(true);
      setUsers(data.users || []);
    } catch (err: any) {
      setError(err.message || "Terjadi kesalahan saat memuat data pengguna");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const auth = getStoredAuth();
    if (auth?.session?.role?.toUpperCase() === "ADMIN") {
      setIsAdmin(true);
    }
    loadUsers();
  }, [loadUsers]);

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setModalError("");
    setSubmitting(true);

    try {
      const res = await authFetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newName,
          email: newEmail,
          password: newPassword,
          role: newRole,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal membuat pengguna baru");

      setSuccessNotice(`Pengguna ${data.user.name} (${data.user.email}) berhasil ditambahkan sebagai ${data.user.role}.`);
      setIsModalOpen(false);
      setNewName("");
      setNewEmail("");
      setNewPassword("");
      setNewRole("ANALYST");
      loadUsers();

      setTimeout(() => setSuccessNotice(""), 5000);
    } catch (err: any) {
      setModalError(err.message || "Gagal menyimpan pengguna baru");
    } finally {
      setSubmitting(false);
    }
  }

  const filteredUsers = users.filter((u) => {
    const q = search.toLowerCase();
    return u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q) || u.role.toLowerCase().includes(q);
  });

  const totalAdmin = users.filter((u) => u.role === "ADMIN").length;
  const totalAnalyst = users.filter((u) => u.role === "ANALYST").length;
  const totalViewer = users.filter((u) => u.role === "VIEWER").length;

  if (!isAdmin && !loading) {
    return (
      <div className="max-w-4xl mx-auto py-16 px-6 text-center space-y-4 page-enter">
        <div className="w-12 h-12 rounded-full bg-[#FEF3F2] border border-[#FECDCA] text-[#B42318] flex items-center justify-center mx-auto">
          <Lock size={24} />
        </div>
        <h2
          className="text-2xl text-[#1C1B18]"
          style={{ fontFamily: "var(--font-display)" }}
        >
          Akses Terbatas
        </h2>
        <p className="text-sm text-[#57534A] max-w-md mx-auto">
          Hanya Administrator sistem yang berwenang untuk mengakses panel konfigurasi dan manajemen pengguna.
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto py-8 px-6 space-y-8 page-enter">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#EAE5DA] pb-6">
        <div>
          <span className="text-xs font-mono uppercase tracking-widest text-[#0D5C46] font-semibold">
            PENGATURAN PLATFORM &bull; RBAC
          </span>
          <h1
            className="text-2xl sm:text-3xl font-medium text-[#1C1B18] mt-1"
            style={{ fontFamily: "var(--font-display)" }}
          >
            Manajemen Pengguna
          </h1>
          <p className="text-sm text-[#57534A] mt-1">
            Kelola hak akses akun tim organisasi, peran analis, dan konfigurasi keamanan tenant.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={loadUsers}
            disabled={loading}
            className="btn btn-secondary text-xs py-2 px-3 inline-flex items-center gap-1.5"
            title="Muat Ulang"
          >
            <RefreshCw size={14} className={loading ? "animate-spin text-[#0D5C46]" : ""} />
            <span>Segarkan</span>
          </button>

          <button
            onClick={() => {
              setModalError("");
              setIsModalOpen(true);
            }}
            className="btn btn-primary text-xs uppercase tracking-wider font-semibold py-2 px-4 shadow-sm inline-flex items-center gap-2"
          >
            <UserPlus size={14} />
            <span>Tambah Pengguna</span>
          </button>
        </div>
      </div>

      {/* Success Notification */}
      {successNotice && (
        <div className="p-3.5 rounded-lg bg-[#E6F2EE] border border-[#BCE3D6] text-xs text-[#0D5C46] flex items-center gap-2.5 font-medium">
          <CheckCircle2 size={16} />
          <span>{successNotice}</span>
        </div>
      )}

      {/* Error Notification */}
      {error && (
        <div className="p-3.5 rounded-lg bg-[#FEF3F2] border border-[#FECDCA] text-xs text-[#B42318] flex items-center gap-2.5 font-medium">
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {/* KPI Stats Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-[#FFFFFF] border border-[#EAE5DA] rounded-xl p-4 space-y-1 shadow-xs">
          <span className="text-xs font-mono text-[#6E685C] uppercase font-medium">TOTAL PENGGUNA</span>
          <div className="text-2xl font-mono font-semibold text-[#1C1B18]">{users.length}</div>
          <p className="text-xs text-[#6E685C]">Semua peran aktif</p>
        </div>
        <div className="bg-[#FFFFFF] border border-[#EAE5DA] border-t-2 border-t-[#8F5B14] rounded-xl p-4 space-y-1 shadow-xs">
          <span className="text-xs font-mono text-[#8F5B14] uppercase font-medium">ADMINISTRATOR</span>
          <div className="text-2xl font-mono font-semibold text-[#8F5B14]">{totalAdmin}</div>
          <p className="text-xs text-[#6E685C]">Hak akses penuh</p>
        </div>
        <div className="bg-[#FFFFFF] border border-[#EAE5DA] border-t-2 border-t-[#0D5C46] rounded-xl p-4 space-y-1 shadow-xs">
          <span className="text-xs font-mono text-[#0D5C46] uppercase font-medium">DATA ANALYST</span>
          <div className="text-2xl font-mono font-semibold text-[#0D5C46]">{totalAnalyst}</div>
          <p className="text-xs text-[#6E685C]">ETL &amp; visualisasi</p>
        </div>
        <div className="bg-[#FFFFFF] border border-[#EAE5DA] border-t-2 border-t-[#3F4E63] rounded-xl p-4 space-y-1 shadow-xs">
          <span className="text-xs font-mono text-[#3F4E63] uppercase font-medium">VIEWER</span>
          <div className="text-2xl font-mono font-semibold text-[#3F4E63]">{totalViewer}</div>
          <p className="text-xs text-[#6E685C]">Hanya membaca laporan</p>
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="bg-[#FFFFFF] border border-[#EAE5DA] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
        <div className="relative flex-1 max-w-sm">
          <Search size={14} className="absolute left-3 top-2.5 text-[#6E685C]" />
          <input aria-label="Cari pengguna"
            type="text"
            placeholder="Cari berdasarkan nama, email, atau peran..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="input text-xs pl-8 py-1.5 w-full bg-[#FFFFFF]"
          />
        </div>
        <div className="text-xs font-mono text-[#6E685C]">
          Menampilkan <span className="text-[#1C1B18] font-semibold">{filteredUsers.length}</span> dari {users.length} anggota
        </div>
      </div>

      {/* Users Table */}
      <div className="bg-[#FFFFFF] rounded-xl overflow-hidden border border-[#EAE5DA] shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F4F0E8] text-[#57534A] font-mono border-b border-[#EAE5DA]">
              <tr>
                <th className="p-3.5 font-semibold">NAMA LENGKAP</th>
                <th className="p-3.5 font-semibold">EMAIL</th>
                <th className="p-3.5 font-semibold">PERAN (ROLE)</th>
                <th className="p-3.5 font-semibold">TANGGAL BERGABUNG</th>
                <th className="p-3.5 font-semibold text-right">STATUS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAE5DA] text-[#57534A]">
              {loading ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-[#6E685C] font-mono">
                    Memuat data pengguna...
                  </td>
                </tr>
              ) : filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-[#6E685C]">
                    Tidak ada pengguna yang sesuai dengan pencarian.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((user) => (
                  <tr key={user.id} className="hover:bg-[#FAF8F5] transition-colors">
                    <td className="p-3.5">
                      <div className="font-medium text-[#1C1B18]">{user.name}</div>
                      <div className="text-xs font-mono text-[#6E685C]">ID: #{user.id}</div>
                    </td>
                    <td className="p-3.5 font-mono text-xs text-[#1C1B18]">{user.email}</td>
                    <td className="p-3.5">
                      {user.role === "ADMIN" ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-mono font-semibold bg-[#FCF5E3] text-[#8F5B14] border border-[#EAD096]">
                          <Shield size={11} />
                          ADMIN
                        </span>
                      ) : user.role === "ANALYST" ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-mono font-semibold bg-[#E6F2EE] text-[#0D5C46] border border-[#BCE3D6]">
                          <Users size={11} />
                          ANALYST
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-mono font-semibold bg-[#EEF2F6] text-[#3F4E63] border border-[#CFD8E3]">
                          VIEWER
                        </span>
                      )}
                    </td>
                    <td className="p-3.5 font-mono text-xs text-[#6E685C]">
                      {new Date(user.createdAt).toLocaleDateString("id-ID", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                    </td>
                    <td className="p-3.5 text-right">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-mono font-semibold bg-[#E6F2EE] text-[#0D5C46] border border-[#BCE3D6]">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#0D5C46]" />
                        Aktif
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ── Modal Tambah Pengguna Baru ── */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-xs"
          style={{ background: "var(--bg-overlay)" }}
        >
          <div className="bg-[#FFFFFF] w-full max-w-md p-6 rounded-xl border border-[#EAE5DA] shadow-lg space-y-5 relative animate-in fade-in zoom-in-95 duration-200">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-[#EAE5DA] pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#E6F2EE] border border-[#BCE3D6] flex items-center justify-center text-[#0D5C46]">
                  <UserPlus size={15} />
                </div>
                <h3
                  className="text-lg font-medium text-[#1C1B18]"
                  style={{ fontFamily: "var(--font-display)" }}
                >
                  Tambah Pengguna Baru
                </h3>
              </div>
              <button aria-label="Tutup"
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="text-[#6E685C] hover:text-[#1C1B18] transition-colors p-1"
              >
                <X size={16} />
              </button>
            </div>

            {modalError && (
              <div className="p-3 rounded-lg bg-[#FEF3F2] border border-[#FECDCA] text-xs text-[#B42318] flex items-center gap-2">
                <AlertCircle size={14} />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleCreateUser} className="space-y-4 text-xs">
              <div>
                <label className="block text-[#57534A] font-medium mb-1.5">
                  Nama Lengkap
                </label>
                <input aria-label="Nama Lengkap"
                  type="text"
                  required
                  placeholder="Contoh: Rian Pratama"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="input text-xs w-full py-2"
                />
              </div>

              <div>
                <label className="block text-[#57534A] font-medium mb-1.5">
                  Alamat Email
                </label>
                <input aria-label="Alamat Email"
                  type="email"
                  required
                  placeholder="rian@perusahaan.com"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  className="input text-xs w-full py-2"
                />
              </div>

              <div>
                <label className="block text-[#57534A] font-medium mb-1.5">
                  Kata Sandi Sementara (min. {MIN_PASSWORD_LENGTH} karakter)
                </label>
                <input aria-label="Kata Sandi Sementara"
                  type="password"
                  required
                  placeholder="••••••••"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="input text-xs w-full py-2"
                />
              </div>

              <div>
                <label className="block text-[#57534A] font-medium mb-1.5">
                  Peran Akses (Role)
                </label>
                <select aria-label="Peran Akses"
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as any)}
                  className="input text-xs w-full py-2 font-mono"
                >
                  <option value="ANALYST">ANALYST — Buat Pipeline &amp; Dashboard</option>
                  <option value="ADMIN">ADMIN — Pengaturan Penuh &amp; Tim</option>
                  <option value="VIEWER">VIEWER — Hanya Melihat Laporan</option>
                </select>
                <p className="text-xs text-[#6E685C] mt-1 leading-normal">
                  Peran menentukan hak akses kueri lakehouse dan konfigurasi pipeline data.
                </p>
              </div>

              <div className="pt-3 border-t border-[#EAE5DA] flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="btn btn-secondary text-xs py-2 px-3"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="btn btn-primary text-xs py-2 px-4 inline-flex items-center gap-1.5 font-semibold"
                >
                  {submitting ? (
                    "Menyimpan..."
                  ) : (
                    <>
                      <CheckCircle2 size={13} />
                      <span>Simpan Pengguna</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
