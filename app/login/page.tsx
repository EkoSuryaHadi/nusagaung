"use client";

import { useState, useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { LogIn, Eye, EyeOff, Sparkles, HelpCircle, X, Check, ArrowRight } from "lucide-react";
import { storeAuth } from "@/lib/auth-client";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [showGoogleSetup, setShowGoogleSetup] = useState(false);

  useEffect(() => {
    const errParam = searchParams.get("error");
    if (errParam) {
      setError(decodeURIComponent(errParam));
    }
    if (searchParams.get("google_modal") === "setup") {
      setShowGoogleSetup(true);
    }
  }, [searchParams]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, rememberMe }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      // Store auth in localStorage and cookie
      storeAuth(data.token, data.session);

      window.location.href = data.redirectTo || "/dashboard";
    } catch (err: any) {
      setError(err.message);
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
            Echo dari data Anda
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
          <div style={{ marginBottom: 24 }}>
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
              Selamat Datang
            </h2>
            <p
              style={{
                fontFamily: "var(--font-body)",
                fontSize: 13,
                color: "var(--text-secondary)",
                margin: 0,
              }}
            >
              Akses konsol Lakehouse &amp; Visual Analytics GaungNusa.
            </p>
          </div>

          {/* ════════ Google Sign-In Button ════════ */}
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
              {/* Google G Logo SVG */}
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
              <span>Lanjutkan dengan Google</span>
            </a>
          </div>

          {/* ════════ Divider ════════ */}
          <div
            style={{
              position: "relative",
              textAlign: "center",
              margin: "20px 0",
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
              atau email &amp; kata sandi
            </span>
          </div>

          <form onSubmit={handleLogin}>
            {/* Email field */}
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
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 7 }}>
                <label
                  style={{
                    display: "block",
                    fontFamily: "var(--font-body)",
                    fontSize: 13,
                    fontWeight: 500,
                    color: "var(--text-secondary)",
                    letterSpacing: "0.02em",
                  }}
                >
                  Kata sandi
                </label>
                <Link
                  href="/forgot-password"
                  style={{
                    fontFamily: "var(--font-body)",
                    fontSize: 12,
                    color: "var(--gold-400)",
                    textDecoration: "none",
                    fontWeight: 400,
                  }}
                >
                  Lupa kata sandi?
                </Link>
              </div>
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
            </div>

            {/* Remember Me */}
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: error ? 14 : 22 }}>
              <input
                type="checkbox"
                id="rememberMe"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                style={{
                  accentColor: "var(--gold-400)",
                  cursor: "pointer",
                }}
              />
              <label
                htmlFor="rememberMe"
                style={{
                  fontFamily: "var(--font-body)",
                  fontSize: 12,
                  color: "var(--text-secondary)",
                  cursor: "pointer",
                  userSelect: "none",
                }}
              >
                Ingat saya selama 30 hari
              </label>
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
                  marginBottom: 20,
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
                "Menunggu..."
              ) : (
                <>
                  <LogIn size={16} />
                  Bergema
                </>
              )}
            </button>

            {/* Register link */}
            <div style={{ marginTop: 24, textAlign: "center", fontSize: 13, color: "var(--text-muted)" }}>
              Belum memiliki akun?{" "}
              <Link
                href="/register"
                style={{ color: "var(--gold-400)", textDecoration: "none", fontWeight: 500 }}
              >
                Buat Akun Baru
              </Link>
            </div>
          </form>
        </div>
      </div>

      {/* ════════ Google Setup / Demo Modal ════════ */}
      {showGoogleSetup && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0, 0, 0, 0.75)",
            backdropFilter: "blur(6px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 9999,
            padding: 16,
          }}
        >
          <div
            style={{
              maxWidth: 480,
              width: "100%",
              background: "var(--bg-surface)",
              border: "1px solid var(--border-default)",
              borderRadius: 14,
              padding: 24,
              boxShadow: "0 24px 48px rgba(0,0,0,0.7)",
              position: "relative",
            }}
          >
            <button
              onClick={() => setShowGoogleSetup(false)}
              style={{
                position: "absolute",
                top: 18,
                right: 18,
                background: "none",
                border: "none",
                color: "var(--text-muted)",
                cursor: "pointer",
              }}
            >
              <X size={18} />
            </button>

            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
              <div
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 8,
                  background: "rgba(212, 168, 83, 0.12)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "var(--gold-400)",
                }}
              >
                <Sparkles size={18} />
              </div>
              <h3
                style={{
                  fontFamily: "var(--font-display)",
                  fontSize: 18,
                  color: "var(--text-primary)",
                  margin: 0,
                }}
              >
                Konfigurasi Google OAuth
              </h3>
            </div>

            <p style={{ fontSize: 13, color: "var(--text-secondary)", lineHeight: 1.5, margin: "0 0 16px" }}>
              Login dengan Google siap digunakan! Tambahkan kredensial OAuth berikut pada file <code>.env</code> Anda:
            </p>

            <div
              style={{
                background: "var(--bg-root)",
                padding: "12px 14px",
                borderRadius: 8,
                border: "1px solid var(--border-subtle)",
                fontFamily: "var(--font-mono)",
                fontSize: 11,
                color: "var(--gold-300)",
                lineHeight: 1.7,
                marginBottom: 16,
              }}
            >
              GOOGLE_CLIENT_ID="xxx.apps.googleusercontent.com"<br />
              GOOGLE_CLIENT_SECRET="GOCSPX-xxx"
            </div>

            <div style={{ fontSize: 12, color: "var(--text-muted)", lineHeight: 1.5, marginBottom: 20 }}>
              <strong>Authorized Redirect URI:</strong><br />
              <code style={{ color: "var(--text-primary)" }}>http://localhost:3000/api/auth/callback/google</code>
            </div>

            <div style={{ display: "flex", gap: 10 }}>
              <a
                href="/api/auth/google?mode=demo"
                className="btn btn-primary"
                style={{ flex: 1, justifyContent: "center", fontSize: 12 }}
              >
                <span>Coba Akun Google (Demo)</span>
                <ArrowRight size={14} />
              </a>
              <button
                type="button"
                onClick={() => setShowGoogleSetup(false)}
                className="btn btn-secondary"
                style={{ fontSize: 12 }}
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div style={{ minHeight: "100vh", background: "var(--bg-root)" }} />}>
      <LoginForm />
    </Suspense>
  );
}
