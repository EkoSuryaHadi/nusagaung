"use client";

import { useState, useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { LogIn, Eye, EyeOff, Sparkles, X, ArrowRight } from "lucide-react";
import { storeAuth } from "@/lib/auth-client";
import { MEDALLION_BADGE_STYLES } from "@/lib/antd-theme";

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

      // The cookie is already set; keep only display data for the UI
      storeAuth(data.session);

      window.location.href = data.redirectTo || "/dashboard";
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  const inputErrorStyle = error
    ? {
        borderColor: "var(--danger-700)",
        boxShadow: "0 0 0 3px rgba(180, 35, 24, 0.10)",
      }
    : undefined;

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-(--bg-root) text-(--text-primary)">
      {/* ═══════════ LEFT: EDITORIAL BRAND PANEL ═══════════ */}
      <div className="lg:col-span-5 bg-(--bg-sidebar) border-b lg:border-b-0 lg:border-r border-(--border-subtle) relative flex flex-col justify-between p-8 sm:p-10 lg:p-12 overflow-hidden">
        {/* Subtle concentric echo rings */}
        <div
          className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-(--border-default)/50"
          style={{ width: 440, height: 440 }}
        />
        <div
          className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-(--border-default)/70"
          style={{ width: 310, height: 310 }}
        />
        <div
          className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-(--border-strong)/60"
          style={{ width: 190, height: 190 }}
        />

        {/* Top Breadcrumb / Home Link */}
        <div className="relative z-10 flex items-center justify-between">
          <Link href="/" className="inline-flex items-center gap-2.5 group no-underline">
            <img src="/logo-emblem.png" alt="" className="w-8 h-8 object-contain" />
            <span
              className="text-sm font-medium tracking-wide text-(--text-primary) group-hover:text-(--emerald-700) transition-colors"
              style={{ fontFamily: "var(--font-display)" }}
            >
              GaungNusa
            </span>
          </Link>
          <span className="text-xs font-mono uppercase tracking-widest text-(--text-muted)">
            Lakehouse v2
          </span>
        </div>

        {/* Center Emblem & Editorial Headline */}
        <div className="relative z-10 text-center py-10 lg:py-0">
          <img
            src="/logo-emblem.png"
            alt="GaungNusa Emblem"
            className="w-28 h-28 lg:w-32 lg:h-32 object-contain mx-auto mb-5"
            style={{ filter: "drop-shadow(0 10px 24px rgba(28, 27, 24, 0.14))" }}
          />
          <h1
            className="text-4xl lg:text-5xl font-normal italic text-(--emerald-700) tracking-tight m-0 leading-none"
            style={{ fontFamily: "var(--font-display)" }}
          >
            GaungNusa
          </h1>
          <p className="text-sm text-(--text-secondary) mt-3 max-w-xs mx-auto leading-relaxed">
            Echo dari data Anda — orkestrasi Medallion Lakehouse &amp; analitik DuckDB berkecepatan tinggi.
          </p>
        </div>

        {/* Bottom Medallion 3-Tier Highlights */}
        <div className="relative z-10 space-y-2.5">
          <p className="text-xs font-mono uppercase tracking-widest text-(--text-muted) text-center lg:text-left">
            Arsitektur Medallion 3-Tier
          </p>
          <div className="flex flex-wrap items-center justify-center lg:justify-start gap-2">
            {(["BRONZE", "SILVER", "GOLD"] as const).map((tier) => {
              const style = MEDALLION_BADGE_STYLES[tier];
              return (
                <span
                  key={tier}
                  className="text-xs font-mono font-medium px-2.5 py-1 rounded-full"
                  style={{
                    background: style.bg,
                    color: style.text,
                    border: `1px solid ${style.border}`,
                  }}
                >
                  {style.label}
                </span>
              );
            })}
          </div>
        </div>
      </div>

      {/* ═══════════ RIGHT: FORM PANEL ═══════════ */}
      <div className="lg:col-span-7 flex items-center justify-center p-6 sm:p-10 lg:p-12">
        <div className="w-full max-w-md bg-white border border-(--border-subtle) rounded-2xl shadow-sm p-7 sm:p-9">
          <div className="mb-6">
            <h2
              className="text-[28px] font-normal text-(--text-primary) m-0 mb-1.5 leading-tight"
              style={{ fontFamily: "var(--font-display)" }}
            >
              Selamat Datang
            </h2>
            <p className="text-[13px] text-(--text-secondary) m-0">
              Akses konsol Lakehouse &amp; Visual Analytics GaungNusa.
            </p>
          </div>

          {/* ════════ Google Sign-In Button ════════ */}
          <div className="mb-5">
            <a
              href="/api/auth/google"
              className="w-full flex items-center justify-center gap-3 px-4 py-2.5 rounded-lg bg-white border border-(--border-default) text-(--text-primary) hover:bg-(--bg-root) hover:border-(--emerald-700) transition-all no-underline text-sm font-medium"
            >
              <svg className="w-[18px] h-[18px]" viewBox="0 0 24 24">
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
          <div className="relative text-center my-5">
            <div className="absolute top-1/2 left-0 right-0 border-t border-(--border-subtle)" />
            <span className="relative px-3 bg-white text-xs font-mono text-(--text-muted) tracking-wider uppercase">
              atau email &amp; kata sandi
            </span>
          </div>

          <form onSubmit={handleLogin}>
            {/* Email field */}
            <div className="mb-4">
              <label className="block text-[13px] font-medium text-(--text-secondary) mb-1.5">
                Email
              </label>
              <input aria-label="Email"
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
            <div className="mb-3.5">
              <div className="flex justify-between items-center mb-1.5">
                <label className="block text-[13px] font-medium text-(--text-secondary)">
                  Kata sandi
                </label>
                <Link
                  href="/forgot-password"
                  className="text-xs text-(--emerald-700) hover:underline no-underline font-medium"
                >
                  Lupa kata sandi?
                </Link>
              </div>
              <div className="relative">
                <input aria-label="Kata sandi"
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
                  className="absolute right-3 top-1/2 -translate-y-1/2 bg-transparent border-0 text-(--text-muted) hover:text-(--text-primary) cursor-pointer p-0 flex items-center"
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            {/* Remember Me */}
            <div className={`flex items-center gap-2 ${error ? "mb-3.5" : "mb-5"}`}>
              <input
                type="checkbox"
                id="rememberMe"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="accent-(--emerald-700) cursor-pointer"
              />
              <label
                htmlFor="rememberMe"
                className="text-xs text-(--text-secondary) cursor-pointer select-none"
              >
                Ingat saya selama 7 hari
              </label>
            </div>

            {/* Error message */}
            {error && (
              <div
                role="alert"
                className="mb-5 rounded-lg px-3.5 py-2.5 text-xs bg-(--danger-tint) border border-(--danger-border) text-(--danger-700)"
              >
                {error}
              </div>
            )}

            {/* Submit button */}
            <button
              type="submit"
              disabled={loading}
              className="btn btn-primary w-full justify-center"
            >
              {loading ? (
                "Menunggu..."
              ) : (
                <>
                  <LogIn size={16} />
                  Masuk
                </>
              )}
            </button>

            <div className="mt-6 text-center text-[13px] text-(--text-muted)">
              Belum memiliki akun? Hubungi administrator workspace Anda.
            </div>
          </form>
        </div>
      </div>

      {/* ════════ Google Setup / Demo Modal ════════ */}
      {showGoogleSetup && (
        <div
          className="fixed inset-0 flex items-center justify-center z-50 p-4 backdrop-blur-sm"
          style={{ background: "rgba(28, 27, 24, 0.35)" }}
        >
          <div className="max-w-md w-full bg-white border border-(--border-subtle) rounded-2xl p-6 shadow-xl relative">
            <button
              onClick={() => setShowGoogleSetup(false)}
              aria-label="Tutup modal"
              className="absolute top-4 right-4 bg-transparent border-0 text-(--text-muted) hover:text-(--text-primary) cursor-pointer p-1"
            >
              <X size={18} />
            </button>

            <div className="flex items-center gap-2.5 mb-3.5">
              <div className="w-9 h-9 rounded-lg bg-(--emerald-tint) border border-(--emerald-border) flex items-center justify-center text-(--emerald-700)">
                <Sparkles size={18} />
              </div>
              <h3
                className="text-lg font-medium text-(--text-primary) m-0"
                style={{ fontFamily: "var(--font-display)" }}
              >
                Konfigurasi Google OAuth
              </h3>
            </div>

            <p className="text-[13px] text-(--text-secondary) leading-relaxed m-0 mb-4">
              Login dengan Google siap digunakan! Tambahkan kredensial OAuth berikut pada file{" "}
              <code className="font-mono text-(--emerald-700)">.env</code> Anda:
            </p>

            <div className="bg-(--bg-root) px-3.5 py-3 rounded-lg border border-(--border-subtle) font-mono text-xs text-(--emerald-700) leading-relaxed mb-4 overflow-x-auto">
              GOOGLE_CLIENT_ID=&quot;xxx.apps.googleusercontent.com&quot;
              <br />
              GOOGLE_CLIENT_SECRET=&quot;GOCSPX-xxx&quot;
            </div>

            <div className="text-xs text-(--text-muted) leading-relaxed mb-5">
              <strong className="text-(--text-secondary)">Authorized Redirect URI:</strong>
              <br />
              <code className="text-(--text-primary) font-mono">
                http://localhost:3000/api/auth/callback/google
              </code>
            </div>

            <div className="flex gap-2.5">
              <a
                href="/api/auth/google?mode=demo"
                className="btn btn-primary flex-1 justify-center text-xs"
              >
                <span>Coba Akun Google (Demo)</span>
                <ArrowRight size={14} />
              </a>
              <button
                type="button"
                onClick={() => setShowGoogleSetup(false)}
                className="btn btn-secondary text-xs"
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
    <Suspense fallback={<div className="min-h-screen bg-(--bg-root)" />}>
      <LoginForm />
    </Suspense>
  );
}
