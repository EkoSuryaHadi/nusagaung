"use client";

import { useState, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import { Lock, CheckCircle2, ArrowRight, ArrowLeft, Eye, EyeOff } from "lucide-react";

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

    if (score <= 2) return { label: "Lemah", color: "var(--clay-400)", percent: 33 };
    if (score <= 3) return { label: "Cukup", color: "var(--gold-400)", percent: 66 };
    return { label: "Kuat & Aman", color: "#10b981", percent: 100 };
  }

  const strength = getPasswordStrength(password);

  async function handleReset(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (!token) {
      setError("Token verifikasi tidak ditemukan dalam tautan ini.");
      return;
    }

    if (password.length < 6) {
      setError("Kata sandi baru minimal harus 6 karakter.");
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
    <div style={{ display: "flex", minHeight: "100vh" }}>
      {/* ═══════════ LEFT: BRANDING ═══════════ */}
      <div
        style={{
          width: "45%",
          background: "var(--bg-root)",
          position: "relative",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
        }}
      >
        {/* Concentric echo rings */}
        <div
          style={{
            position: "absolute",
            width: 420,
            height: 420,
            borderRadius: "50%",
            border: "1px solid rgba(168, 154, 132, 0.04)",
            pointerEvents: "none",
          }}
        />
        <div
          style={{
            position: "absolute",
            width: 320,
            height: 320,
            borderRadius: "50%",
            border: "1px solid rgba(168, 154, 132, 0.07)",
            pointerEvents: "none",
          }}
        />
        <div
          style={{
            position: "absolute",
            width: 230,
            height: 230,
            borderRadius: "50%",
            border: "1px solid rgba(168, 154, 132, 0.10)",
            pointerEvents: "none",
          }}
        />
        <div
          style={{
            position: "absolute",
            width: 140,
            height: 140,
            borderRadius: "50%",
            border: "1px solid var(--border-default)",
            pointerEvents: "none",
          }}
        />

        {/* Brand text */}
        <div style={{ position: "relative", textAlign: "center", zIndex: 1 }}>
          <img
            src="/logo-emblem.png"
            alt="GaungNusa Emblem"
            style={{
              width: 140,
              height: 140,
              objectFit: "contain",
              margin: "0 auto 20px",
              filter: "drop-shadow(0 14px 32px rgba(0, 0, 0, 0.55))",
            }}
          />
          <h1
            style={{
              fontFamily: "var(--font-display)",
              fontSize: "clamp(46px, 6vw, 76px)",
              fontWeight: 400,
              fontStyle: "italic",
              color: "var(--gold-400)",
              lineHeight: 1,
              margin: 0,
              letterSpacing: "-0.02em",
              textShadow: "0 0 48px rgba(212, 168, 83, 0.12)",
            }}
          >
            GaungNusa
          </h1>
          <p
            style={{
              fontFamily: "var(--font-body)",
              fontSize: 15,
              fontWeight: 300,
              fontStyle: "italic",
              color: "var(--text-secondary)",
              marginTop: 16,
              letterSpacing: "0.05em",
            }}
          >
            Atur Kata Sandi Baru
          </p>
        </div>
      </div>

      {/* ═══════════ RIGHT: FORM / SUCCESS ═══════════ */}
      <div
        style={{
          width: "55%",
          background: "var(--bg-surface)",
          display: "flex",
          alignItems: "center",
        }}
      >
        <div
          style={{
            maxWidth: 400,
            width: "100%",
            paddingLeft: "clamp(40px, 7vw, 96px)",
            paddingRight: "clamp(24px, 5vw, 56px)",
          }}
        >
          {success ? (
            <div className="space-y-6">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
                  <CheckCircle2 size={20} />
                </div>
                <div>
                  <h2
                    style={{
                      fontFamily: "var(--font-display)",
                      fontSize: 24,
                      color: "var(--text-primary)",
                      margin: 0,
                    }}
                  >
                    Kata Sandi Diperbarui
                  </h2>
                  <p className="text-xs text-(--text-muted) font-mono mt-0.5">
                    AKUN SIAP DIGUNAKAN
                  </p>
                </div>
              </div>

              <div className="card-raised p-4 text-xs leading-relaxed text-(--text-secondary) space-y-3">
                <p>
                  Kata sandi baru Anda telah berhasil disimpan dan dienkripsi. Anda sekarang dapat masuk kembali ke sistem Gaung menggunakan kata sandi baru.
                </p>
                <div className="pt-2">
                  <Link
                    href="/login"
                    className="btn btn-primary w-full text-xs font-semibold py-2.5 inline-flex items-center justify-center gap-2 shadow-sm"
                  >
                    <span>Masuk ke Konsol Sekarang</span>
                    <ArrowRight size={14} />
                  </Link>
                </div>
              </div>
            </div>
          ) : (
            <div>
              <div style={{ marginBottom: 28 }}>
                <h2
                  style={{
                    fontFamily: "var(--font-display)",
                    fontSize: 28,
                    fontWeight: 400,
                    color: "var(--text-primary)",
                    margin: 0,
                    marginBottom: 6,
                  }}
                >
                  Setel Kata Sandi Baru
                </h2>
                <p
                  style={{
                    fontFamily: "var(--font-body)",
                    fontSize: 13,
                    color: "var(--text-secondary)",
                    margin: 0,
                  }}
                >
                  Masukkan kata sandi baru Anda yang aman untuk melanjutkan.
                </p>
              </div>

              {!token && (
                <div className="p-3 mb-5 rounded bg-(--clay-dim) border border-(--clay-400) text-xs text-(--clay-400) flex items-center gap-2">
                  <span>Peringatan: Token reset tidak ditemukan di tautan URL.</span>
                </div>
              )}

              <form onSubmit={handleReset}>
                <div style={{ marginBottom: 18 }}>
                  <label
                    style={{
                      display: "block",
                      fontFamily: "var(--font-body)",
                      fontSize: 13,
                      fontWeight: 500,
                      color: "var(--text-secondary)",
                      marginBottom: 7,
                      letterSpacing: "0.02em",
                    }}
                  >
                    Kata Sandi Baru (min. 6 karakter)
                  </label>
                  <div style={{ position: "relative" }}>
                    <input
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
                      style={{
                        position: "absolute",
                        right: 12,
                        top: "50%",
                        transform: "translateY(-50%)",
                        background: "none",
                        border: "none",
                        color: "var(--text-muted)",
                        cursor: "pointer",
                        padding: 0,
                        display: "flex",
                        alignItems: "center",
                      }}
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>

                  {/* Password Strength Meter */}
                  {password && (
                    <div style={{ marginTop: 6 }}>
                      <div
                        style={{
                          height: 3,
                          width: "100%",
                          background: "rgba(255, 255, 255, 0.08)",
                          borderRadius: 2,
                          overflow: "hidden",
                        }}
                      >
                        <div
                          style={{
                            height: "100%",
                            width: `${strength.percent}%`,
                            background: strength.color,
                            transition: "width 0.3s ease, background 0.3s ease",
                          }}
                        />
                      </div>
                      <span style={{ fontSize: 11, color: strength.color, marginTop: 4, display: "inline-block" }}>
                        Kekuatan: {strength.label}
                      </span>
                    </div>
                  )}
                </div>

                <div style={{ marginBottom: error ? 14 : 26 }}>
                  <label
                    style={{
                      display: "block",
                      fontFamily: "var(--font-body)",
                      fontSize: 13,
                      fontWeight: 500,
                      color: "var(--text-secondary)",
                      marginBottom: 7,
                      letterSpacing: "0.02em",
                    }}
                  >
                    Konfirmasi Kata Sandi Baru
                  </label>
                  <div style={{ position: "relative" }}>
                    <input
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
                      style={{
                        position: "absolute",
                        right: 12,
                        top: "50%",
                        transform: "translateY(-50%)",
                        background: "none",
                        border: "none",
                        color: "var(--text-muted)",
                        cursor: "pointer",
                        padding: 0,
                        display: "flex",
                        alignItems: "center",
                      }}
                    >
                      {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                {error && (
                  <p
                    style={{
                      fontFamily: "var(--font-body)",
                      fontSize: 13,
                      fontWeight: 400,
                      color: "var(--clay-400)",
                      marginTop: 0,
                      marginBottom: 20,
                    }}
                  >
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={loading || !token}
                  className="btn btn-primary"
                  style={{ width: "100%", justifyContent: "center" }}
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

                <div style={{ marginTop: 24, textAlign: "center" }}>
                  <Link
                    href="/login"
                    style={{
                      fontFamily: "var(--font-body)",
                      fontSize: 13,
                      color: "var(--text-muted)",
                      textDecoration: "none",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                    }}
                  >
                    <ArrowLeft size={14} />
                    <span>Kembali ke Halaman Masuk</span>
                  </Link>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>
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
