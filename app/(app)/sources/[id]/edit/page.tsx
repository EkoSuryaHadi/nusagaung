"use client";

import { useState, useEffect, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  FileSpreadsheet,
  Upload,
  Save,
  Loader2,
  AlertCircle,
  CheckCircle2,
  X,
} from "lucide-react";
import { authFetch } from "@/lib/auth-client";

interface DataSource {
  id: number;
  name: string;
  type: string;
  status: string;
  fileName: string | null;
  fileSize: number | null;
  rowsCount: number | null;
  columnsCount: number | null;
}

export default function EditSourcePage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [source, setSource] = useState<DataSource | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);

  // Form fields
  const [name, setName] = useState("");
  const [status, setStatus] = useState("READY");
  const [replacementFile, setReplacementFile] = useState<File | null>(null);

  useEffect(() => {
    async function load() {
      try {
        const res = await authFetch(`/api/sources/${params.id}`);
        if (res.status === 401) {
          router.push("/login");
          return;
        }
        if (!res.ok) throw new Error(`Gagal memuat sumber data (${res.status})`);
        const data = await res.json();
        setSource(data);
        setName(data.name || "");
        setStatus(data.status || "READY");
      } catch (e: any) {
        setError(e.message || "Gagal memuat data");
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [params.id, router]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError("Nama sumber data tidak boleh kosong");
      return;
    }

    setSaving(true);
    setError("");
    setSuccess(false);

    try {
      let res: Response;
      if (replacementFile) {
        const formData = new FormData();
        formData.append("name", name.trim());
        formData.append("status", status);
        formData.append("file", replacementFile);

        res = await authFetch(`/api/sources/${params.id}`, {
          method: "PUT",
          body: formData,
        });
      } else {
        res = await authFetch(`/api/sources/${params.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: name.trim(), status }),
        });
      }

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Gagal menyimpan perubahan (${res.status})`);
      }

      setSuccess(true);
      setTimeout(() => {
        router.push(`/sources/${params.id}`);
      }, 1000);
    } catch (err: any) {
      setError(err.message || "Terjadi kesalahan saat menyimpan");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto px-6 py-10">
        <div className="skeleton" style={{ width: 140, height: 28, marginBottom: 24 }} />
        <div className="skeleton" style={{ width: "60%", height: 36, marginBottom: 32 }} />
        <div className="bg-white border border-(--border-subtle) rounded-xl" style={{ padding: 32, minHeight: 300 }}>
          <div className="skeleton" style={{ width: "100%", height: 48, marginBottom: 20 }} />
          <div className="skeleton" style={{ width: "100%", height: 48, marginBottom: 20 }} />
          <div className="skeleton" style={{ width: 160, height: 40 }} />
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto px-6 py-8 page-enter">
      {/* Back button */}
      <Link
        href={`/sources/${params.id}`}
        className="btn btn-ghost"
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          marginBottom: 20,
          padding: "6px 14px",
          fontSize: 13,
          color: "var(--text-secondary)",
          textDecoration: "none",
        }}
      >
        <ArrowLeft size={14} />
        Kembali ke Detail Sumber Data
      </Link>

      {/* Header */}
      <div style={{ marginBottom: 28 }}>
        <h1
          style={{
            fontFamily: "var(--font-display)",
            fontSize: "clamp(26px, 4vw, 34px)",
            fontWeight: 500,
            color: "var(--text-primary)",
            lineHeight: 1.2,
            margin: "0 0 8px 0",
          }}
        >
          Edit Sumber Data
        </h1>
        <p style={{ color: "var(--text-secondary)", fontSize: 14, margin: 0 }}>
          Perbarui informasi nama, status, atau ganti berkas sumber data.
        </p>
      </div>

      {error && (
        <div
          className="rounded-xl"
          style={{
            padding: "14px 18px",
            marginBottom: 20,
            border: "1px solid var(--danger-border)",
            background: "var(--danger-tint)",
            display: "flex",
            alignItems: "center",
            gap: 10,
            color: "var(--danger-700)",
            fontSize: 14,
          }}
        >
          <AlertCircle size={18} style={{ flexShrink: 0 }} />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div
          className="rounded-xl"
          style={{
            padding: "14px 18px",
            marginBottom: 20,
            border: "1px solid var(--emerald-border)",
            background: "var(--emerald-tint)",
            display: "flex",
            alignItems: "center",
            gap: 10,
            color: "var(--emerald-700)",
            fontSize: 14,
          }}
        >
          <CheckCircle2 size={18} style={{ flexShrink: 0 }} />
          <span>Perubahan berhasil disimpan! Mengalihkan...</span>
        </div>
      )}

      {/* Form Card */}
      <form
        onSubmit={handleSubmit}
        className="bg-white border border-(--border-subtle) rounded-xl"
        style={{ padding: "28px 32px" }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
          {/* Source Name */}
          <div>
            <label
              style={{
                display: "block",
                fontSize: 12,
                fontWeight: 600,
                letterSpacing: "0.04em",
                textTransform: "uppercase",
                color: "var(--text-secondary)",
                marginBottom: 8,
              }}
            >
              Nama Sumber Data <span style={{ color: "var(--danger-700)" }}>*</span>
            </label>
            <input aria-label="Nama Sumber Data"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Laporan Penjualan Q1"
              required
              className="input"
              style={{
                width: "100%",
                padding: "11px 14px",
                borderRadius: "var(--radius-md)",
                background: "#FFFFFF",
                border: "1px solid var(--border-default)",
                color: "var(--text-primary)",
                fontSize: 14,
              }}
            />
          </div>

          {/* Status Selection */}
          <div>
            <label
              style={{
                display: "block",
                fontSize: 12,
                fontWeight: 600,
                letterSpacing: "0.04em",
                textTransform: "uppercase",
                color: "var(--text-secondary)",
                marginBottom: 8,
              }}
            >
              Status Sumber Data
            </label>
            <select aria-label="Status Sumber Data"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              style={{
                width: "100%",
                padding: "11px 14px",
                borderRadius: "var(--radius-md)",
                background: "#FFFFFF",
                border: "1px solid var(--border-default)",
                color: "var(--text-primary)",
                fontSize: 14,
                cursor: "pointer",
              }}
            >
              <option value="READY">READY (Siap Digunakan)</option>
              <option value="PAUSED">PAUSED (Ditangguhkan)</option>
              <option value="ERROR">ERROR (Terkendala)</option>
            </select>
          </div>

          {/* Current File Info */}
          <div
            style={{
              padding: "14px 18px",
              borderRadius: "var(--radius-md)",
              background: "var(--bg-root)",
              border: "1px solid var(--border-subtle)",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <FileSpreadsheet size={20} style={{ color: "var(--emerald-700)" }} />
              <div>
                <p style={{ margin: 0, fontSize: 14, fontWeight: 500, color: "var(--text-primary)" }}>
                  {source?.fileName || "Berkas saat ini"}
                </p>
                <p style={{ margin: 0, fontSize: 12, color: "var(--text-muted)" }}>
                  {source?.type} · {source?.rowsCount?.toLocaleString("id-ID") ?? 0} baris · {source?.columnsCount ?? 0} kolom
                </p>
              </div>
            </div>
            <span
              className="badge"
              style={{
                background: "var(--gold-tint)",
                color: "var(--gold-700)",
                border: "1px solid var(--gold-border)",
                fontSize: 12,
              }}
            >
              {source?.type}
            </span>
          </div>

          {/* Optional File Replacement */}
          <div>
            <label
              style={{
                display: "block",
                fontSize: 12,
                fontWeight: 600,
                letterSpacing: "0.04em",
                textTransform: "uppercase",
                color: "var(--text-secondary)",
                marginBottom: 8,
              }}
            >
              Ganti Berkas (Opsional)
            </label>
            <input aria-label="Ganti Berkas"
              ref={fileInputRef}
              type="file"
              accept=".csv,.xlsx,.xls"
              onChange={(e) => {
                if (e.target.files && e.target.files[0]) {
                  setReplacementFile(e.target.files[0]);
                }
              }}
              style={{ display: "none" }}
            />
            {replacementFile ? (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "12px 16px",
                  borderRadius: "var(--radius-md)",
                  border: "1px solid var(--emerald-border)",
                  background: "var(--emerald-tint)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <FileSpreadsheet size={18} style={{ color: "var(--emerald-700)" }} />
                  <span style={{ fontSize: 14, color: "var(--emerald-700)", fontWeight: 500 }}>
                    {replacementFile.name} ({(replacementFile.size / 1024).toFixed(1)} KB)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setReplacementFile(null);
                    if (fileInputRef.current) fileInputRef.current.value = "";
                  }}
                  style={{
                    background: "transparent",
                    border: "none",
                    color: "var(--text-secondary)",
                    cursor: "pointer",
                    padding: 4,
                  }}
                  title="Batalkan penggantian berkas"
                >
                  <X size={16} />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full bg-white border-2 border-dashed border-(--border-strong) hover:border-(--emerald-700) hover:bg-(--emerald-tint)/40 rounded-lg transition-colors"
                style={{
                  padding: "16px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 10,
                  fontSize: 14,
                  fontWeight: 500,
                  color: "var(--text-secondary)",
                  cursor: "pointer",
                }}
              >
                <Upload size={16} style={{ color: "var(--emerald-700)" }} />
                Pilih berkas baru (.csv, .xlsx, .xls) untuk menggantikan data lama
              </button>
            )}
            <p style={{ fontSize: 12, color: "var(--text-muted)", margin: "6px 0 0 0" }}>
              Kosongkan jika hanya ingin mengubah nama atau status sumber data.
            </p>
          </div>

          <hr style={{ border: "none", borderTop: "1px solid var(--border-subtle)", margin: "4px 0" }} />

          {/* Action Buttons */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 12 }}>
            <Link
              href={`/sources/${params.id}`}
              className="btn btn-secondary"
              style={{ padding: "10px 20px", textDecoration: "none", fontSize: 14 }}
            >
              Batal
            </Link>
            <button
              type="submit"
              disabled={saving}
              className="btn btn-primary"
              style={{
                padding: "10px 24px",
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                fontSize: 14,
                fontWeight: 500,
                cursor: saving ? "not-allowed" : "pointer",
              }}
            >
              {saving ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  Menyimpan...
                </>
              ) : (
                <>
                  <Save size={16} />
                  Simpan Perubahan
                </>
              )}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
