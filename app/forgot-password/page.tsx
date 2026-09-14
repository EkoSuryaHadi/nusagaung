"use client";

import { useState } from "react";
import Link from "next/link";
import { KeyRound, ArrowLeft, CheckCircle2, Copy, Check, ArrowRight } from "lucide-react";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [resetData, setResetData] = useState<{ message: string; resetUrl?: string } | null>(null);
  const [copied, setCopied] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal memproses permohonan");

      setResetData({
        message: data.message,
        resetUrl: data.resetUrl,
      });
    } catch (err: any) {
      setError(err.message || "Terjadi kesalahan saat memproses permohonan");
    } finally {
      setLoading(false);
    }
  }

  function handleCopy() {
    if (!resetData?.resetUrl) return;
    const fullUrl = window.location.origin + resetData.resetUrl;
    navigator.clipboard.writeText(fullUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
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
            Pemulihan Akses Akun
          </p>
        </div>
      </div>

      {/* ═══════════ RIGHT: FORM / RESULT ═══════════ */}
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
            maxWidth: 420,
            width: "100%",
            paddingLeft: "clamp(40px, 7vw, 96px)",
            paddingRight: "clamp(24px, 5vw, 56px)",
          }}
        >
          {resetData ? (
            /* Success & Reset Link Preview State */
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
                    Permintaan Berhasil
                  </h2>
                  <p className="text-xs text-(--text-muted) font-mono mt-0.5">
                    TOKEN KATA SANDI AKTIF (1 JAM)
                  </p>
                </div>
              </div>

              <div className="card-raised p-4 space-y-3 text-xs leading-relaxed text-(--text-secondary)">
                <p>{resetData.message}</p>
                {resetData.resetUrl && (
                  <div className="pt-2 border-t border-(--border-subtle) space-y-3">
                    <p className="text-[11px] text-(--text-muted)">
                      Pada sistem mandiri (Self-Hosted), Anda dapat langsung membuka tautan verifikasi reset di bawah ini:
                    </p>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        readOnly
                        value={typeof window !== "undefined" ? window.location.origin + resetData.resetUrl : resetData.resetUrl}
                        className="input text-xs font-mono py-1.5 px-2 bg-(--bg-root) flex-1 select-all"
                      />
                      <button
                        type="button"
                        onClick={handleCopy}
                        className="btn btn-secondary py-1.5 px-2.5 text-xs inline-flex items-center gap-1"
                        title="Salin Tautan"
                      >
                        {copied ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
                        <span>{copied ? "Tersalin" : "Salin"}</span>
                      </button>
                    </div>

                    <Link
                      href={resetData.resetUrl}
                      className="btn btn-primary w-full text-xs font-semibold py-2.5 inline-flex items-center justify-center gap-2 shadow-sm"
                    >
                      <span>Buka Form Reset Sandi</span>
                      <ArrowRight size={14} />
                    </Link>
                  </div>
                )}
              </div>

              <div className="pt-2">
                <Link
                  href="/login"
                  className="inline-flex items-center gap-2 text-xs text-(--text-secondary) hover:text-(--gold-400) transition-colors"
                >
                  <ArrowLeft size={14} />
                  <span>Kembali ke Halaman Masuk</span>
                </Link>
              </div>
            </div>
          ) : (
            /* Input Form State */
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
                  Lupa Kata Sandi?
                </h2>
                <p
                  style={{
                    fontFamily: "var(--font-body)",
                    fontSize: 13,
                    color: "var(--text-secondary)",
                    margin: 0,
                    lineHeight: 1.5,
                  }}
                >
                  Masukkan alamat email yang terdaftar pada akun Gaung Anda untuk mendapatkan tautan pemulihan kata sandi.
                </p>
              </div>

              <form onSubmit={handleSubmit}>
                <div style={{ marginBottom: error ? 14 : 24 }}>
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
                    Email Akun
                  </label>
                  <input
                    type="email"
                    placeholder="nama@perusahaan.com"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setError("");
                    }}
                    required
                    className="input"
                  />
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
                  disabled={loading}
                  className="btn btn-primary"
                  style={{ width: "100%", justifyContent: "center" }}
                >
                  {loading ? (
                    "Mengirim Permintaan..."
                  ) : (
                    <>
                      <KeyRound size={16} />
                      Kirim Tautan Reset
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
