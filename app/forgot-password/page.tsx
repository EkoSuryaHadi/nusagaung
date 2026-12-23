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
    <div className="min-h-screen bg-[#FAF8F5] text-[#1C1B18] flex flex-col items-center justify-center p-6">
      {/* Brand Header */}
      <Link href="/" className="inline-flex items-center gap-2.5 mb-8 group no-underline">
        <div className="w-8 h-8 rounded-lg bg-[#E6F2EE] border border-[#BCE3D6] flex items-center justify-center text-[#0D5C46]">
          <span className="font-serif font-bold text-base italic">G</span>
        </div>
        <span
          className="text-lg font-medium tracking-wide text-[#1C1B18] group-hover:text-[#0D5C46] transition-colors"
          style={{ fontFamily: "var(--font-display)" }}
        >
          GAUNG NUSA
        </span>
      </Link>

      {/* Centered Editorial Card */}
      <div className="w-full max-w-md bg-white border border-[#EAE5DA] rounded-2xl shadow-sm p-7 sm:p-9">
        {resetData ? (
          /* Success & Reset Link Preview State */
          <div className="space-y-6">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-[#E6F2EE] border border-[#BCE3D6] flex items-center justify-center text-[#0D5C46]">
                <CheckCircle2 size={20} />
              </div>
              <div>
                <h2
                  className="text-2xl font-normal text-[#1C1B18] m-0"
                  style={{ fontFamily: "var(--font-display)" }}
                >
                  Permintaan Berhasil
                </h2>
                <p className="text-xs text-[#6E685C] font-mono mt-0.5 m-0">
                  TOKEN KATA SANDI AKTIF (1 JAM)
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-[#FAF8F5] border border-[#EAE5DA] p-4 space-y-3 text-xs leading-relaxed text-[#57534A]">
              <p className="m-0">{resetData.message}</p>
              {resetData.resetUrl && (
                <div className="pt-3 border-t border-[#EAE5DA] space-y-3">
                  <p className="text-xs text-[#6E685C] m-0">
                    Pada sistem mandiri (Self-Hosted), Anda dapat langsung membuka tautan verifikasi reset di bawah ini:
                  </p>
                  <div className="flex items-center gap-2">
                    <input aria-label="Tautan reset kata sandi"
                      type="text"
                      readOnly
                      value={
                        typeof window !== "undefined"
                          ? window.location.origin + resetData.resetUrl
                          : resetData.resetUrl
                      }
                      className="input text-xs font-mono py-1.5 px-2.5 bg-white flex-1 select-all"
                    />
                    <button
                      type="button"
                      onClick={handleCopy}
                      className="btn btn-secondary py-1.5 px-2.5 text-xs inline-flex items-center gap-1"
                      title="Salin Tautan"
                    >
                      {copied ? <Check size={13} className="text-[#0D5C46]" /> : <Copy size={13} />}
                      <span>{copied ? "Tersalin" : "Salin"}</span>
                    </button>
                  </div>

                  <Link
                    href={resetData.resetUrl}
                    className="btn btn-primary w-full text-xs font-semibold py-2.5 inline-flex items-center justify-center gap-2"
                  >
                    <span>Buka Form Reset Sandi</span>
                    <ArrowRight size={14} />
                  </Link>
                </div>
              )}
            </div>

            <div className="pt-1 text-center">
              <Link
                href="/login"
                className="inline-flex items-center gap-2 text-xs text-[#57534A] hover:text-[#0D5C46] transition-colors no-underline"
              >
                <ArrowLeft size={14} />
                <span>Kembali ke Halaman Masuk</span>
              </Link>
            </div>
          </div>
        ) : (
          /* Input Form State */
          <div>
            <div className="mb-6">
              <h2
                className="text-[28px] font-normal text-[#1C1B18] m-0 mb-1.5 leading-tight"
                style={{ fontFamily: "var(--font-display)" }}
              >
                Lupa Kata Sandi?
              </h2>
              <p className="text-[13px] text-[#57534A] m-0 leading-relaxed">
                Masukkan alamat email yang terdaftar pada akun Gaung Anda untuk mendapatkan tautan pemulihan kata sandi.
              </p>
            </div>

            <form onSubmit={handleSubmit}>
              <div className={error ? "mb-3.5" : "mb-6"}>
                <label className="block text-[13px] font-medium text-[#57534A] mb-1.5">
                  Email Akun
                </label>
                <input aria-label="Email Akun"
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
                <div
                  role="alert"
                  className="mb-5 rounded-lg px-3.5 py-2.5 text-xs bg-[#FEF3F2] border border-[#FECDCA] text-[#B42318]"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="btn btn-primary w-full justify-center"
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

              <div className="mt-6 text-center">
                <Link
                  href="/login"
                  className="inline-flex items-center gap-1.5 text-[13px] text-[#6E685C] hover:text-[#0D5C46] transition-colors no-underline"
                >
                  <ArrowLeft size={14} />
                  <span>Kembali ke Halaman Masuk</span>
                </Link>
              </div>
            </form>
          </div>
        )}
      </div>

      <p className="mt-6 text-xs text-[#6E685C]">
        Pemulihan Akses Akun &bull; GaungNusa Data Lakehouse
      </p>
    </div>
  );
}
