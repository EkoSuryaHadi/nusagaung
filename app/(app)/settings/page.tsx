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
      <div className="max-w-4xl mx-auto py-16 px-6 text-center space-y-4">
        <div className="w-12 h-12 rounded-full bg-(--clay-dim) border border-(--clay-400) text-(--clay-400) flex items-center justify-center mx-auto">
          <Lock size={24} />
        </div>
        <h2 className="text-xl font-serif text-(--text-primary)">Akses Terbatas</h2>
        <p className="text-xs text-(--text-secondary) max-w-md mx-auto">
          Hanya Administrator sistem yang berwenang untuk mengakses panel konfigurasi dan manajemen pengguna.
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto py-8 px-6 space-y-8">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-(--border-subtle) pb-6">
        <div>
          <span className="text-xs font-mono uppercase tracking-widest text-(--gold-400)">
            PENGATURAN PLATFORM &bull; RBAC
          </span>
          <h1
            className="text-2xl sm:text-3xl font-normal text-(--text-primary) mt-1"
            style={{ fontFamily: "var(--font-display)" }}
          >
            Manajemen Pengguna
          </h1>
          <p className="text-xs text-(--text-secondary) font-light mt-1">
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
            <RefreshCw size={14} className={loading ? "animate-spin text-(--gold-400)" : ""} />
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
        <div className="p-3.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-400 flex items-center gap-2.5">
          <CheckCircle2 size={16} />
          <span>{successNotice}</span>
        </div>
      )}

      {/* Error Notification */}
      {error && (
        <div className="p-3.5 rounded-lg bg-(--clay-dim) border border-(--clay-400) text-xs text-(--clay-400) flex items-center gap-2.5">
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {/* KPI Stats Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="card-raised p-4 space-y-1">
          <span className="text-[10px] font-mono text-(--text-muted) uppercase">TOTAL PENGGUNA</span>
          <div className="text-2xl font-mono font-semibold text-(--text-primary)">{users.length}</div>
          <p className="text-[11px] text-(--text-muted)">Semua peran aktif</p>
        </div>
        <div className="card-raised p-4 space-y-1 border-t-2 border-t-(--gold-400)">
          <span className="text-[10px] font-mono text-(--gold-400) uppercase">ADMINISTRATOR</span>
          <div className="text-2xl font-mono font-semibold text-(--gold-400)">{totalAdmin}</div>
          <p className="text-[11px] text-(--text-muted)">Hak akses penuh</p>
        </div>
        <div className="card-raised p-4 space-y-1 border-t-2 border-t-cyan-400">
          <span className="text-[10px] font-mono text-cyan-400 uppercase">DATA ANALYST</span>
          <div className="text-2xl font-mono font-semibold text-cyan-400">{totalAnalyst}</div>
          <p className="text-[11px] text-(--text-muted)">ETL &amp; visualisasi</p>
        </div>
        <div className="card-raised p-4 space-y-1 border-t-2 border-t-slate-400">
          <span className="text-[10px] font-mono text-slate-400 uppercase">VIEWER</span>
          <div className="text-2xl font-mono font-semibold text-slate-300">{totalViewer}</div>
          <p className="text-[11px] text-(--text-muted)">Hanya membaca laporan</p>
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="card-raised p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search size={14} className="absolute left-3 top-2.5 text-(--text-muted)" />
          <input
            type="text"
            placeholder="Cari berdasarkan nama, email, atau peran..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="input text-xs pl-8 py-1.5 w-full bg-(--bg-root)"
          />
        </div>
        <div className="text-xs font-mono text-(--text-muted)">
          Menampilkan <span className="text-(--text-primary) font-semibold">{filteredUsers.length}</span> dari {users.length} anggota
        </div>
      </div>

      {/* Users Table */}
      <div className="card-raised overflow-hidden border border-(--border-default)">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-(--bg-elevated) text-(--text-muted) font-mono border-b border-(--border-subtle)">
              <tr>
                <th className="p-3.5 font-medium">NAMA LENGKAP</th>
                <th className="p-3.5 font-medium">EMAIL</th>
                <th className="p-3.5 font-medium">PERAN (ROLE)</th>
                <th className="p-3.5 font-medium">TANGGAL BERGABUNG</th>
                <th className="p-3.5 font-medium text-right">STATUS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-(--border-subtle) text-(--text-secondary)">
              {loading ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-(--text-muted) font-mono">
                    Memuat data pengguna...
                  </td>
                </tr>
              ) : filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-(--text-muted)">
                    Tidak ada pengguna yang sesuai dengan pencarian.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((user) => (
                  <tr key={user.id} className="hover:bg-(--bg-surface) transition-colors">
                    <td className="p-3.5">
                      <div className="font-medium text-(--text-primary)">{user.name}</div>
                      <div className="text-[10px] font-mono text-(--text-muted)">ID: #{user.id}</div>
                    </td>
                    <td className="p-3.5 font-mono text-xs">{user.email}</td>
                    <td className="p-3.5">
                      {user.role === "ADMIN" ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded text-[11px] font-mono font-medium bg-(--gold-dim) text-(--gold-400) border border-[rgba(212,168,83,0.3)]">
                          <Shield size={11} />
                          ADMIN
                        </span>
                      ) : user.role === "ANALYST" ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded text-[11px] font-mono font-medium bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
                          <Users size={11} />
                          ANALYST
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded text-[11px] font-mono font-medium bg-slate-500/10 text-slate-300 border border-slate-500/20">
                          VIEWER
                        </span>
                      )}
                    </td>
                    <td className="p-3.5 font-mono text-[11px] text-(--text-muted)">
                      {new Date(user.createdAt).toLocaleDateString("id-ID", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                    </td>
                    <td className="p-3.5 text-right">
                      <span className="inline-flex items-center gap-1 text-[11px] font-mono text-emerald-400">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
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
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
          <div className="card-raised w-full max-w-md p-6 border border-(--border-strong) space-y-5 relative animate-in fade-in zoom-in-95 duration-200">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-(--border-subtle) pb-3">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-(--gold-dim) border border-[rgba(212,168,83,0.3)] flex items-center justify-center text-(--gold-400)">
                  <UserPlus size={15} />
                </div>
                <h3 className="text-base font-serif font-medium text-(--text-primary)">
                  Tambah Pengguna Baru
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="text-(--text-muted) hover:text-(--text-primary) transition-colors p-1"
              >
                <X size={16} />
              </button>
            </div>

            {modalError && (
              <div className="p-3 rounded bg-(--clay-dim) border border-(--clay-400) text-xs text-(--clay-400) flex items-center gap-2">
                <AlertCircle size={14} />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleCreateUser} className="space-y-4 text-xs">
              <div>
                <label className="block text-(--text-secondary) font-medium mb-1.5">
                  Nama Lengkap
                </label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: Rian Pratama"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="input text-xs w-full py-2"
                />
              </div>

              <div>
                <label className="block text-(--text-secondary) font-medium mb-1.5">
                  Alamat Email
                </label>
                <input
                  type="email"
                  required
                  placeholder="rian@perusahaan.com"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  className="input text-xs w-full py-2"
                />
              </div>

              <div>
                <label className="block text-(--text-secondary) font-medium mb-1.5">
                  Kata Sandi Sementara (min. 6 karakter)
                </label>
                <input
                  type="password"
                  required
                  placeholder="••••••••"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="input text-xs w-full py-2"
                />
              </div>

              <div>
                <label className="block text-(--text-secondary) font-medium mb-1.5">
                  Peran Akses (Role)
                </label>
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as any)}
                  className="input text-xs w-full py-2 bg-(--bg-root) font-mono"
                >
                  <option value="ANALYST">ANALYST — Buat Pipeline &amp; Dashboard</option>
                  <option value="ADMIN">ADMIN — Pengaturan Penuh &amp; Tim</option>
                  <option value="VIEWER">VIEWER — Hanya Melihat Laporan</option>
                </select>
                <p className="text-[10px] text-(--text-muted) mt-1 leading-normal">
                  Peran menentukan hak akses kueri lakehouse dan konfigurasi pipeline data.
                </p>
              </div>

              <div className="pt-3 border-t border-(--border-subtle) flex items-center justify-end gap-2.5">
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
