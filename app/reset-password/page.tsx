"use client";

import { useState, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import { Lock, CheckCircle2, ArrowRight, ArrowLeft, Eye, EyeOff } from "lucide-react";
import { isPasswordTooShort, PASSWORD_TOO_SHORT_MESSAGE, MIN_PASSWORD_LENGTH } from "@/lib/password-policy";

function ResetPasswordContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token") || "";

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);

  function getPasswordStrength(p: string): { label: string; color: string; percent: number } {
    if (!p) return { label: "", color: "", percent: 0 };
    let score = 0;
    if (p.length >= 6) score += 1;
    if (p.length >= 10) score += 1;
    if (/[A-Z]/.test(p) && /[a-z]/.test(p)) score += 1;
    if (/\d/.test(p)) score += 1;
    if (/[^A-Za-z0-9]/.test(p)) score += 1;

    if (score <= 2) return { label: "Lemah", color: "var(--danger-700)", percent: 33 };
    if (score <= 3) return { label: "Cukup", color: "var(--gold-700)", percent: 66 };
    return { label: "Kuat & Aman", color: "var(--emerald-700)", percent: 100 };
  }

  const strength = getPasswordStrength(password);

  async function handleReset(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (!token) {
      setError("Token verifikasi tidak ditemukan dalam tautan ini.");
      return;
    }

    if (isPasswordTooShort(password)) {
      setError(PASSWORD_TOO_SHORT_MESSAGE);
      return;
    }

    if (password !== confirmPassword) {
      setError("Konfirmasi kata sandi tidak cocok.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal memperbarui kata sandi");

      setSuccess(true);
    } catch (err: any) {
      setError(err.message || "Terjadi kesalahan saat mengatur ulang kata sandi");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-(--bg-root) text-(--text-primary) flex flex-col items-center justify-center p-6">
      {/* Brand Header */}
      <Link href="/" className="inline-flex items-center gap-2.5 mb-8 group no-underline">
        <img src="/logo-emblem.png" alt="" className="w-8 h-8 object-contain" />
        <span
          className="text-lg font-medium tracking-wide text-(--text-primary) group-hover:text-(--emerald-700) transition-colors"
          style={{ fontFamily: "var(--font-display)" }}
        >
          GaungNusa
        </span>
      </Link>

      {/* Centered Editorial Card */}
      <div className="w-full max-w-md bg-white border border-(--border-subtle) rounded-2xl shadow-sm p-7 sm:p-9">
        {success ? (
          <div className="space-y-6">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-(--emerald-tint) border border-(--emerald-border) flex items-center justify-center text-(--emerald-700)">
                <CheckCircle2 size={20} />
              </div>
              <div>
                <h2
                  className="text-2xl font-normal text-(--text-primary) m-0"
                  style={{ fontFamily: "var(--font-display)" }}
                >
                  Kata Sandi Diperbarui
                </h2>
                <p className="text-xs text-(--text-muted) font-mono mt-0.5 m-0">
                  AKUN SIAP DIGUNAKAN
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-(--bg-root) border border-(--border-subtle) p-4 text-xs leading-relaxed text-(--text-secondary) space-y-3">
              <p className="m-0">
                Kata sandi baru Anda telah berhasil disimpan dan dienkripsi. Anda sekarang dapat masuk kembali ke sistem Gaung menggunakan kata sandi baru.
              </p>
              <div className="pt-2">
                <Link
                  href="/login"
                  className="btn btn-primary w-full text-xs font-semibold py-2.5 inline-flex items-center justify-center gap-2"
                >
                  <span>Masuk ke Konsol Sekarang</span>
                  <ArrowRight size={14} />
                </Link>
              </div>
            </div>
          </div>
        ) : (
          <div>
            <div className="mb-6">
              <h2
                className="text-[28px] font-normal text-(--text-primary) m-0 mb-1.5 leading-tight"
                style={{ fontFamily: "var(--font-display)" }}
              >
                Setel Kata Sandi Baru
              </h2>
              <p className="text-[13px] text-(--text-secondary) m-0">
                Masukkan kata sandi baru Anda yang aman untuk melanjutkan.
              </p>
            </div>

            {!token && (
              <div className="p-3 mb-5 rounded-lg bg-(--gold-tint) border border-(--gold-border) text-xs text-(--gold-700) flex items-center gap-2">
                <span>Peringatan: Token reset tidak ditemukan di tautan URL.</span>
              </div>
            )}

            <form onSubmit={handleReset}>
              <div className="mb-4">
                <label className="block text-[13px] font-medium text-(--text-secondary) mb-1.5">
                  Kata Sandi Baru (min. {MIN_PASSWORD_LENGTH} karakter)
                </label>
                <div className="relative">
                  <input aria-label="Kata Sandi Baru"
                    type={showPassword ? "text" : "password"}
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      setError("");
                    }}
                    required
                    className="input"
                    style={{ paddingRight: 40 }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                    className="absolute right-3 top-1/2 -translate-y-1/2 bg-transparent border-0 text-(--text-muted) hover:text-(--text-primary) cursor-pointer p-0 flex items-center"
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>

                {/* Password Strength Meter */}
                {password && (
                  <div className="mt-1.5">
                    <div className="h-1 w-full bg-(--bg-subtle) rounded-full overflow-hidden">
                      <div
                        className="h-full transition-all duration-300"
                        style={{
                          width: `${strength.percent}%`,
                          background: strength.color,
                        }}
                      />
                    </div>
                    <span
                      className="text-xs font-medium mt-1 inline-block"
                      style={{ color: strength.color }}
                    >
                      Kekuatan: {strength.label}
                    </span>
                  </div>
                )}
              </div>

              <div className={error ? "mb-3.5" : "mb-6"}>
                <label className="block text-[13px] font-medium text-(--text-secondary) mb-1.5">
                  Konfirmasi Kata Sandi Baru
                </label>
                <div className="relative">
                  <input aria-label="Konfirmasi Kata Sandi Baru"
                    type={showConfirmPassword ? "text" : "password"}
                    placeholder="••••••••"
                    value={confirmPassword}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value);
                      setError("");
                    }}
                    required
                    className="input"
                    style={{ paddingRight: 40 }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    aria-label={showConfirmPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                    className="absolute right-3 top-1/2 -translate-y-1/2 bg-transparent border-0 text-(--text-muted) hover:text-(--text-primary) cursor-pointer p-0 flex items-center"
                  >
                    {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="mb-5 rounded-lg px-3.5 py-2.5 text-xs bg-(--danger-tint) border border-(--danger-border) text-(--danger-700)"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading || !token}
                className="btn btn-primary w-full justify-center"
              >
                {loading ? (
                  "Menyimpan Kata Sandi..."
                ) : (
                  <>
                    <Lock size={16} />
                    Simpan Kata Sandi Baru
                  </>
                )}
              </button>

              <div className="mt-6 text-center">
                <Link
                  href="/login"
                  className="inline-flex items-center gap-1.5 text-[13px] text-(--text-muted) hover:text-(--emerald-700) transition-colors no-underline"
                >
                  <ArrowLeft size={14} />
                  <span>Kembali ke Halaman Masuk</span>
                </Link>
              </div>
            </form>
          </div>
        )}
      </div>

      <p className="mt-6 text-xs text-(--text-muted)">
        Atur Kata Sandi Baru &bull; GaungNusa Data Lakehouse
      </p>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-(--bg-root) flex items-center justify-center text-xs font-mono text-(--text-muted)">
          Memuat halaman pemulihan kata sandi...
        </div>
      }
    >
      <ResetPasswordContent />
    </Suspense>
  );
}
