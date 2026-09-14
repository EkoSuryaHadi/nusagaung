"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { UserPlus, Eye, EyeOff } from "lucide-react";
import { storeAuth } from "@/lib/auth-client";

export default function RegisterPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // Compute simple password strength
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

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (password.length < 6) {
      setError("Kata sandi minimal harus terdiri dari 6 karakter.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Konfirmasi kata sandi tidak cocok.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, name }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Pendaftaran gagal");

      storeAuth(data.token, data.session);
      window.location.href = data.redirectTo || "/dashboard";
    } catch (err: any) {
      setError(err.message || "Gagal membuat akun");
    } finally {
      setLoading(false);
    }
  }

  const inputErrorStyle = error
    ? {
        borderColor: "var(--clay-400)",
        boxShadow: "0 0 0 3px var(--clay-dim)",
      }
    : undefined;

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
            Platform Lakehouse &amp; Visual Analytics
          </p>
        </div>
      </div>

      {/* ═══════════ RIGHT: FORM ═══════════ */}
      <div
        style={{
          width: "55%",
          background: "var(--bg-surface)",
          display: "flex",
          alignItems: "center",
          paddingTop: 32,
          paddingBottom: 32,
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
          <div style={{ marginBottom: 20 }}>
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
              Buat Akun Baru
            </h2>
            <p
              style={{
                fontFamily: "var(--font-body)",
                fontSize: 13,
                color: "var(--text-secondary)",
                margin: 0,
              }}
            >
              Daftarkan diri Anda untuk mulai mengorkestrasi data lakehouse.
            </p>
          </div>

          {/* ════════ Google Sign-Up Button ════════ */}
          <div style={{ marginBottom: 20 }}>
            <a
              href="/api/auth/google"
              className="w-full flex items-center justify-center gap-3 px-4 py-2.5 rounded-lg border transition-all no-underline text-sm font-medium"
              style={{
                background: "rgba(255, 255, 255, 0.03)",
                borderColor: "var(--border-default)",
                color: "var(--text-primary)",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = "rgba(255, 255, 255, 0.08)";
                e.currentTarget.style.borderColor = "var(--gold-400)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = "rgba(255, 255, 255, 0.03)";
                e.currentTarget.style.borderColor = "var(--border-default)";
              }}
            >
              <svg style={{ width: 18, height: 18 }} viewBox="0 0 24 24">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                />
              </svg>
              <span>Daftar dengan Google</span>
            </a>
          </div>

          {/* ════════ Divider ════════ */}
          <div
            style={{
              position: "relative",
              textAlign: "center",
              margin: "18px 0",
            }}
          >
            <div
              style={{
                position: "absolute",
                top: "50%",
                left: 0,
                right: 0,
                borderTop: "1px solid var(--border-subtle)",
              }}
            />
            <span
              style={{
                position: "relative",
                padding: "0 12px",
                background: "var(--bg-surface)",
                fontSize: 11,
                fontFamily: "var(--font-mono)",
                color: "var(--text-muted)",
                letterSpacing: "0.08em",
                textTransform: "uppercase",
              }}
            >
              atau pendaftaran email
            </span>
          </div>

          <form onSubmit={handleRegister}>
            {/* Name field */}
            <div style={{ marginBottom: 14 }}>
              <label
                style={{
                  display: "block",
                  fontFamily: "var(--font-body)",
                  fontSize: 13,
                  fontWeight: 500,
                  color: "var(--text-secondary)",
                  marginBottom: 6,
                  letterSpacing: "0.02em",
                }}
              >
                Nama Lengkap
              </label>
              <input
                type="text"
                placeholder="Nama Anda"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setError("");
                }}
                required
                className="input"
                style={inputErrorStyle}
              />
            </div>

            {/* Email field */}
            <div style={{ marginBottom: 14 }}>
              <label
                style={{
                  display: "block",
                  fontFamily: "var(--font-body)",
                  fontSize: 13,
                  fontWeight: 500,
                  color: "var(--text-secondary)",
                  marginBottom: 6,
                  letterSpacing: "0.02em",
                }}
              >
                Email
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
                style={inputErrorStyle}
              />
            </div>

            {/* Password field */}
            <div style={{ marginBottom: 14 }}>
              <label
                style={{
                  display: "block",
                  fontFamily: "var(--font-body)",
                  fontSize: 13,
                  fontWeight: 500,
                  color: "var(--text-secondary)",
                  marginBottom: 6,
                  letterSpacing: "0.02em",
                }}
              >
                Kata sandi (min. 6 karakter)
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
                  style={{
                    ...inputErrorStyle,
                    paddingRight: 40,
                  }}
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

            {/* Confirm Password field */}
            <div style={{ marginBottom: error ? 14 : 22 }}>
              <label
                style={{
                  display: "block",
                  fontFamily: "var(--font-body)",
                  fontSize: 13,
                  fontWeight: 500,
                  color: "var(--text-secondary)",
                  marginBottom: 6,
                  letterSpacing: "0.02em",
                }}
              >
                Konfirmasi Kata sandi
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
                  style={{
                    ...inputErrorStyle,
                    paddingRight: 40,
                  }}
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

            {/* Error message */}
            {error && (
              <p
                style={{
                  fontFamily: "var(--font-body)",
                  fontSize: 13,
                  fontWeight: 400,
                  color: "var(--clay-400)",
                  marginTop: 0,
                  marginBottom: 18,
                }}
              >
                {error}
              </p>
            )}

            {/* Submit button */}
            <button
              type="submit"
              disabled={loading}
              className="btn btn-primary"
              style={{ width: "100%", justifyContent: "center" }}
            >
              {loading ? (
                "Memproses..."
              ) : (
                <>
                  <UserPlus size={16} />
                  Daftar Akun
                </>
              )}
            </button>

            {/* Login link */}
            <div style={{ marginTop: 20, textAlign: "center", fontSize: 13, color: "var(--text-muted)" }}>
              Sudah memiliki akun?{" "}
              <Link
                href="/login"
                style={{ color: "var(--gold-400)", textDecoration: "none", fontWeight: 500 }}
              >
                Masuk di sini
              </Link>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
