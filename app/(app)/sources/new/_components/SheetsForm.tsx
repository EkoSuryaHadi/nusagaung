"use client";

import Link from "next/link";
import { Loader2, Globe, AlertCircle } from "lucide-react";
import type { useSheetsImport } from "./useSheetsImport";

export default function SheetsForm({ state }: { state: ReturnType<typeof useSheetsImport> }) {
  const {
    sheetsUrl,
    setSheetsUrl,
    sheetsName,
    setSheetsName,
    sheetsSubmitting,
    sheetsError,
    handleGoogleSheetsSubmit,
  } = state;

  return (
    <form onSubmit={handleGoogleSheetsSubmit} style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
      <div
        className="bg-white border border-(--border-subtle) rounded-xl"
        style={{
          padding: "24px",
          display: "flex",
          flexDirection: "column",
          gap: "20px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          <div
            style={{
              width: "44px",
              height: "44px",
              borderRadius: "var(--radius-md)",
              background: "var(--emerald-tint)",
              border: "1px solid var(--emerald-border)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Globe size={22} style={{ color: "var(--emerald-700)" }} />
          </div>
          <div>
            <h3 style={{ margin: 0, fontSize: "16px", color: "var(--text-primary)", fontWeight: 600 }}>
              Google Sheets Live Connector
            </h3>
            <p style={{ margin: "2px 0 0", fontSize: "12px", color: "var(--text-secondary)" }}>
              Impor data spreadsheet Google Sheets publik atau terbagi langsung ke Bronze Layer Lakehouse.
            </p>
          </div>
        </div>

        {/* Sheets URL */}
        <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
          <label style={{ fontSize: "13px", fontWeight: 500, color: "var(--text-secondary)" }}>
            Google Sheets Share URL <span style={{ color: "var(--danger-700)" }}>*</span>
          </label>
          <input aria-label="Google Sheets Share URL"
            type="url"
            placeholder="https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit#gid=0"
            value={sheetsUrl}
            onChange={(e) => setSheetsUrl(e.target.value)}
            required
            className="input"
          />
          <div
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: "8px",
              marginTop: "4px",
              fontSize: "12px",
              color: "var(--text-muted)",
            }}
          >
            <AlertCircle size={14} style={{ color: "var(--gold-700)", flexShrink: 0, marginTop: "2px" }} />
            <span>
              Pastikan tautan spreadsheet diset: <strong>&ldquo;Anyone with the link can view&rdquo;</strong> (Siapa saja yang memiliki link dapat melihat).
            </span>
          </div>
        </div>

        {/* Source Name */}
        <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
          <label style={{ fontSize: "13px", fontWeight: 500, color: "var(--text-secondary)" }}>
            Nama Sumber Data (Opsional)
          </label>
          <input aria-label="Nama Sumber Data"
            type="text"
            placeholder="Contoh: Laporan Penjualan Q4"
            value={sheetsName}
            onChange={(e) => setSheetsName(e.target.value)}
            className="input"
          />
          <span style={{ fontSize: "12px", color: "var(--text-muted)" }}>
            Jika dikosongkan, nama akan otomatis diambil dari judul spreadsheet.
          </span>
        </div>
      </div>

      {/* Error */}
      {sheetsError && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "10px",
            padding: "12px 16px",
            borderRadius: "var(--radius-md)",
            background: "var(--danger-tint)",
            border: "1px solid var(--danger-border)",
          }}
        >
          <AlertCircle size={16} style={{ color: "var(--danger-700)", flexShrink: 0 }} />
          <p style={{ fontSize: "13px", color: "var(--danger-700)", margin: 0 }}>{sheetsError}</p>
        </div>
      )}

      {/* Actions */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "flex-end",
          gap: "12px",
          paddingTop: "8px",
        }}
      >
        <Link href="/sources" className="btn btn-secondary">
          Batal
        </Link>
        <button
          type="submit"
          disabled={!sheetsUrl.trim() || sheetsSubmitting}
          className="btn btn-primary"
        >
          {sheetsSubmitting ? (
            <>
              <Loader2 size={18} className="animate-spin" />
              Menghubungi Google &amp; Mengimpor...
            </>
          ) : (
            <>
              <Globe size={18} />
              Tarik Data ke Bronze Layer
            </>
          )}
        </button>
      </div>
    </form>
  );
}
