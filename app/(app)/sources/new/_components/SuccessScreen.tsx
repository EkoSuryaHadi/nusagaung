"use client";

import Link from "next/link";
import { ArrowLeft, Upload, Check, ArrowRight, Database, Zap } from "lucide-react";
import type { ImportedSource } from "./types";

export default function SuccessScreen({ success, onReset }: { success: ImportedSource; onReset: () => void }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
      {/* Success banner */}
      <div
        className="bg-white rounded-xl"
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: "20px",
          padding: "40px 32px",
          textAlign: "center",
          border: "1px solid var(--emerald-border)",
          background: "#FFFFFF",
        }}
      >
        {/* Checkmark circle */}
        <div
          style={{
            width: "68px",
            height: "68px",
            borderRadius: "50%",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "var(--emerald-tint)",
            border: "2px solid var(--emerald-border)",
          }}
        >
          <Check size={34} style={{ color: "var(--emerald-700)", strokeWidth: 3 }} />
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
          <h2
            style={{
              fontFamily: "var(--font-display)",
              fontSize: "22px",
              fontWeight: 500,
              color: "var(--text-primary)",
              margin: 0,
            }}
          >
            Data Berhasil Masuk ke Bronze Layer!
          </h2>
          <p style={{ color: "var(--text-secondary)", fontSize: "14px", margin: 0, maxWidth: 520 }}>
            Data mentah telah di-ingest ke layer <strong style={{ color: "var(--bronze-700)" }}>Bronze</strong> di Lakehouse. Data tidak langsung diproses ke Silver agar Anda dapat menyesuaikan pipeline jika diperlukan.
          </p>
        </div>

        {/* Source summary */}
        <div
          style={{
            display: "flex",
            gap: "24px",
            padding: "16px 24px",
            borderRadius: "var(--radius-md)",
            background: "var(--bg-root)",
            border: "1px solid var(--border-subtle)",
            flexWrap: "wrap",
            justifyContent: "center",
            alignItems: "center",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <Database size={16} style={{ color: "var(--emerald-700)" }} />
            <span style={{ fontSize: "13px", color: "var(--text-primary)", fontWeight: 600 }}>
              {success.name}
            </span>
          </div>
          <div style={{ width: "1px", height: "24px", background: "var(--border-subtle)" }} />
          {success.bronzeTable && (
            <>
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "2px" }}>
                <span style={{ fontSize: "12px", fontFamily: "var(--font-mono)", color: "var(--bronze-700)", fontWeight: 600 }}>
                  bronze.{success.bronzeTable}
                </span>
                <span style={{ fontSize: "12px", color: "var(--text-muted)" }}>Tabel Bronze</span>
              </div>
              <div style={{ width: "1px", height: "24px", background: "var(--border-subtle)" }} />
            </>
          )}
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "2px" }}>
            <span style={{ fontSize: "16px", fontWeight: 600, color: "var(--emerald-700)" }}>
              {success.rows.toLocaleString("id-ID")}
            </span>
            <span style={{ fontSize: "12px", color: "var(--text-muted)" }}>Baris</span>
          </div>
          <div style={{ width: "1px", height: "24px", background: "var(--border-subtle)" }} />
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "2px" }}>
            <span style={{ fontSize: "16px", fontWeight: 600, color: "var(--emerald-700)" }}>
              {success.columns}
            </span>
            <span style={{ fontSize: "12px", color: "var(--text-muted)" }}>Kolom</span>
          </div>
        </div>
      </div>

      {/* Actions */}
      <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
          <Link
            href="/lakehouse"
            className="btn btn-secondary"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "8px",
              padding: "12px 20px",
              fontSize: "14px",
              fontWeight: 500,
            }}
          >
            <Database size={16} style={{ color: "var(--bronze-700)" }} />
            Lihat di Lakehouse (Bronze)
          </Link>
          <Link
            href={`/pipelines/new?sourceId=${success.id}&sourceName=${encodeURIComponent(success.name)}`}
            className="btn btn-primary"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "8px",
              padding: "12px 20px",
              fontSize: "14px",
              fontWeight: 500,
            }}
          >
            <Zap size={16} />
            Buat Pipeline (Ke Silver)
            <ArrowRight size={14} />
          </Link>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "16px",
            marginTop: "8px",
          }}
        >
          <Link
            href="/sources"
            className="btn btn-secondary"
            style={{ fontSize: "13px", padding: "10px 20px" }}
          >
            <ArrowLeft size={14} />
            Kembali ke Sources
          </Link>
          <button
            onClick={onReset}
            className="btn btn-ghost"
            style={{ fontSize: "13px", padding: "10px 20px", color: "var(--text-muted)" }}
          >
            <Upload size={14} />
            Unggah File Lain
          </button>
        </div>
      </div>
    </div>
  );
}
