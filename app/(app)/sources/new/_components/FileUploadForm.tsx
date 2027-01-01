"use client";

import Link from "next/link";
import { Upload, FileSpreadsheet, Check, Loader2, X, AlertCircle, BarChart3, ArrowRight, ShieldCheck, Sparkles } from "lucide-react";
import type { useFileUpload } from "./useFileUpload";

const STAGE_TEXT = {
  idle: "",
  uploading: "Mengunggah…",
  analyzing: "Agent menganalisis data…",
  creating_dashboard: "Menyusun dashboard…",
};

export default function FileUploadForm({ state }: { state: ReturnType<typeof useFileUpload> }) {
  const {
    name,
    setName,
    file,
    dragOver,
    sheetNames,
    selectedSheet,
    previewHeaders,
    previewRows,
    previewTotalRows,
    qualityProfile,
    showPreview,
    previewing,
    submitting,
    submitStage,
    uploadAutoPromote,
    setUploadAutoPromote,
    error,
    fileInputRef,
    isExcel,
    handleDragOver,
    handleDragLeave,
    handleDrop,
    handleFileChange,
    handleSheetChange,
    handlePreview,
    handleSubmit,
    handleQuickDashboard,
    clearFile,
  } = state;
  const stageText =
    submitStage === "uploading" && uploadAutoPromote ? "Mengunggah & membersihkan…" : STAGE_TEXT[submitStage];

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-white border border-(--border-subtle) rounded-xl p-6"
      style={{ display: "flex", flexDirection: "column", gap: "22px" }}
    >
      {/* Source name input */}
      <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
        <label
          htmlFor="name"
          style={{
            fontSize: "13px",
            fontWeight: 500,
            color: "var(--text-secondary)",
          }}
        >
          Nama Sumber
        </label>
        <input
          id="name"
          type="text"
          placeholder="misal: Penjualan Q4 2025"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          className="input"
        />
      </div>

      {/* ── Drag & drop upload area ── */}
      <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
        <label
          style={{
            fontSize: "13px",
            fontWeight: 500,
            color: "var(--text-secondary)",
          }}
        >
          File Data
        </label>

        {!file ? (
          /* ---- Empty drop zone ---- */
          <div
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className={`bg-white border-2 border-dashed rounded-xl transition-all cursor-pointer ${
              dragOver
                ? "border-(--emerald-700) bg-(--emerald-tint)/40"
                : "border-(--border-strong) hover:border-(--emerald-700) hover:bg-(--emerald-tint)/40"
            }`}
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: "16px",
              padding: "48px 24px",
              minHeight: "220px",
            }}
          >
            {/* Large Upload icon */}
            <div
              style={{
                width: "60px",
                height: "60px",
                borderRadius: "50%",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background: "var(--emerald-tint)",
                border: "1px solid var(--emerald-border)",
              }}
            >
              <Upload size={26} style={{ color: "var(--emerald-700)" }} />
            </div>

            {/* CTA text */}
            <div style={{ textAlign: "center" }}>
              <p
                style={{
                  fontSize: "15px",
                  fontWeight: 500,
                  color: "var(--text-primary)",
                  margin: 0,
                }}
              >
                Tarik dan lepas file CSV atau Excel di sini
              </p>
              <p
                style={{
                  fontSize: "12px",
                  color: "var(--text-muted)",
                  marginTop: "4px",
                }}
              >
                Mendukung .csv, .xlsx, .xls (maks. 50 MB)
              </p>
            </div>

            <input aria-label="Pilih file data"
              ref={fileInputRef}
              type="file"
              accept=".csv,.xlsx,.xls,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={handleFileChange}
              style={{ display: "none" }}
            />
          </div>
        ) : (
          /* ---- File selected card ---- */
          <div
            className="rounded-xl"
            style={{
              padding: "20px",
              display: "flex",
              flexDirection: "column",
              gap: "16px",
              background: "var(--bg-root)",
              border: "1px solid var(--border-subtle)",
            }}
          >
            {/* File info row */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                <div
                  style={{
                    width: "40px",
                    height: "40px",
                    borderRadius: "var(--radius-md)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    background: "var(--emerald-tint)",
                    border: "1px solid var(--emerald-border)",
                  }}
                >
                  <FileSpreadsheet size={20} style={{ color: "var(--emerald-700)" }} />
                </div>
                <div>
                  <p style={{ fontSize: "14px", fontWeight: 500, color: "var(--text-primary)", margin: 0 }}>
                    {file.name}
                  </p>
                  <p style={{ fontSize: "12px", color: "var(--text-muted)", margin: 0 }}>
                    {(file.size / 1024).toFixed(1)} KB
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={clearFile}
                className="btn btn-ghost"
                style={{ padding: "6px", borderRadius: "var(--radius-md)" }}
                title="Hapus file"
              >
                <X size={18} style={{ color: "var(--text-muted)" }} />
              </button>
            </div>

            {/* Sheet selector (Excel multi-sheet) */}
            {isExcel && sheetNames.length > 1 && (
              <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                <label
                  htmlFor="excel-sheet-select"
                  style={{ fontSize: "13px", fontWeight: 500, color: "var(--text-secondary)" }}
                >
                  Pilih Sheet
                </label>
                <select
                  id="excel-sheet-select"
                  aria-label="Pilih Sheet"
                  value={selectedSheet}
                  onChange={(e) => handleSheetChange(e.target.value)}
                  disabled={submitting}
                  className="input"
                  style={{ width: "auto", minWidth: "200px", padding: "6px 10px", fontSize: "13px" }}
                >
                  {sheetNames.map((sheet) => (
                    <option key={sheet} value={sheet}>
                      {sheet}
                    </option>
                  ))}
                </select>
                <span style={{ fontSize: "12px", color: "var(--text-muted)" }}>
                  {sheetNames.length} sheet ditemukan
                </span>
              </div>
            )}

            {/* Preview controls */}
            <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={handlePreview}
                disabled={previewing}
                className="btn btn-secondary"
                style={{ fontSize: "13px", padding: "7px 14px" }}
              >
                {previewing ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <FileSpreadsheet size={14} />
                )}
                {showPreview ? "Muat Ulang Pratinjau" : "Pratinjau Data"}
              </button>
              {previewTotalRows != null && (
                <span style={{ fontSize: "12px", color: "var(--text-muted)" }}>
                  {previewTotalRows.toLocaleString("id-ID")} baris, {previewHeaders.length} kolom
                </span>
              )}
              {previewTotalRows == null && showPreview && previewHeaders.length > 0 && (
                <span style={{ fontSize: "12px", color: "var(--text-muted)" }}>
                  Menampilkan 5 baris pertama ({previewHeaders.length} kolom)
                </span>
              )}
            </div>

            {/* ── Auto-Profile Kualitas Data ── */}
            {qualityProfile && qualityProfile.sampledRows > 0 && (
              <div
                style={{
                  borderRadius: "var(--radius-md)",
                  border: "1px solid var(--border-subtle)",
                  background: "#FFFFFF",
                  padding: "12px 14px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "10px",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <ShieldCheck
                      size={16}
                      style={{
                        color:
                          qualityProfile.score >= 85
                            ? "var(--emerald-700)"
                            : qualityProfile.score >= 60
                              ? "var(--gold-700)"
                              : "var(--danger-700)",
                      }}
                    />
                    <span style={{ fontSize: "13px", fontWeight: 600, color: "var(--text-primary)" }}>
                      Profil Kualitas Data
                    </span>
                    <span
                      style={{
                        fontSize: "11px",
                        fontWeight: 700,
                        padding: "2px 8px",
                        borderRadius: "999px",
                        background:
                          qualityProfile.score >= 85
                            ? "var(--emerald-tint)"
                            : qualityProfile.score >= 60
                              ? "var(--gold-tint)"
                              : "var(--danger-tint)",
                        color:
                          qualityProfile.score >= 85
                            ? "var(--emerald-700)"
                            : qualityProfile.score >= 60
                              ? "var(--gold-700)"
                              : "var(--danger-700)",
                        border:
                          qualityProfile.score >= 85
                            ? "1px solid var(--emerald-border)"
                            : qualityProfile.score >= 60
                              ? "1px solid var(--gold-border)"
                              : "1px solid var(--danger-border)",
                      }}
                    >
                      Skor {qualityProfile.score}/100 · {qualityProfile.grade}
                    </span>
                  </div>
                  <span style={{ fontSize: "11px", color: "var(--text-muted)" }}>
                    Dicek dari {qualityProfile.sampledRows.toLocaleString("id-ID")} baris ·{" "}
                    {qualityProfile.duplicateRows} duplikat · {qualityProfile.emptyCellPct}% sel kosong
                  </span>
                </div>

                {qualityProfile.issues.length > 0 ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                    <ul style={{ margin: 0, paddingLeft: "18px", fontSize: "12px", color: "var(--text-secondary)" }}>
                      {qualityProfile.issues.slice(0, 3).map((issue, idx) => (
                        <li key={idx}>{issue}</li>
                      ))}
                    </ul>
                    {!uploadAutoPromote && (
                      <div>
                        <button
                          type="button"
                          onClick={() => setUploadAutoPromote(true)}
                          className="btn btn-secondary"
                          style={{ fontSize: "12px", padding: "5px 10px" }}
                        >
                          <Sparkles size={13} />
                          Aktifkan Pembersihan Otomatis 1-Klik
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <p style={{ margin: 0, fontSize: "12px", color: "var(--emerald-700)" }}>
                    Struktur kolom bersih — siap langsung masuk ke Lakehouse &amp; Dashboard.
                  </p>
                )}
              </div>
            )}

            {/* ── Preview mini table (CSV & Excel) ── */}
            {showPreview && previewHeaders.length > 0 && (
              <div
                style={{
                  overflow: "hidden",
                  borderRadius: "var(--radius-md)",
                  border: "1px solid var(--border-subtle)",
                  background: "#FFFFFF",
                }}
              >
                <div style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12px" }}>
                    <thead>
                      <tr style={{ background: "var(--bg-sidebar)" }}>
                        {previewHeaders.map((h) => (
                          <th
                            key={h}
                            style={{
                              padding: "8px 12px",
                              textAlign: "left",
                              fontWeight: 600,
                              color: "var(--text-secondary)",
                              whiteSpace: "nowrap",
                              borderBottom: "1px solid var(--border-subtle)",
                              fontFamily: "var(--font-body)",
                            }}
                          >
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {previewRows.map((row, i) => (
                        <tr
                          key={i}
                          style={{
                            borderBottom: "1px solid var(--border-subtle)",
                            transition: "background 150ms",
                          }}
                          onMouseEnter={(e) => {
                            (e.currentTarget as HTMLElement).style.background = "var(--bg-root)";
                          }}
                          onMouseLeave={(e) => {
                            (e.currentTarget as HTMLElement).style.background = "";
                          }}
                        >
                          {previewHeaders.map((h) => (
                            <td
                              key={h}
                              style={{
                                padding: "6px 12px",
                                color: "var(--text-primary)",
                                whiteSpace: "nowrap",
                                maxWidth: "200px",
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                              }}
                            >
                              {row[h] ?? ""}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* ── Excel file preview fallback (when client preview has no rows) ── */}
            {showPreview && isExcel && previewHeaders.length === 0 && !previewing && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "12px",
                  padding: "14px 18px",
                  borderRadius: "var(--radius-md)",
                  background: "var(--gold-tint)",
                  border: "1px solid var(--gold-border)",
                }}
              >
                <FileSpreadsheet size={20} style={{ color: "var(--gold-700)" }} />
                <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
                  <span style={{ fontSize: "13px", fontWeight: 600, color: "var(--text-primary)" }}>
                    File Excel terdeteksi
                  </span>
                  <span style={{ fontSize: "12px", color: "var(--text-secondary)" }}>
                    Baris dan kolom dibaca saat diunggah
                  </span>
                </div>
              </div>
            )}

            {showPreview && !isExcel && previewHeaders.length === 0 && !previewing && (
              <p style={{ fontSize: "12px", color: "var(--text-muted)" }}>
                Tidak ada kolom terdeteksi di file ini.
              </p>
            )}
          </div>
        )}
      </div>

      {/* ── Error ── */}
      {error && (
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
          <p style={{ fontSize: "13px", color: "var(--danger-700)", margin: 0 }}>{error}</p>
        </div>
      )}

      <label
        style={{
          display: "flex",
          alignItems: "center",
          gap: "10px",
          padding: "10px 14px",
          borderRadius: "var(--radius-md)",
          background: "var(--emerald-tint)",
          border: "1px solid var(--emerald-border)",
          cursor: "pointer",
          fontSize: "12px",
          color: "var(--emerald-700)",
          fontWeight: 500,
        }}
      >
        <input
          type="checkbox"
          checked={uploadAutoPromote}
          onChange={(e) => setUploadAutoPromote(e.target.checked)}
        />
        <span>
          Bersihkan dan analisis data otomatis (disarankan). Data ganda dan isi yang rusak dipisahkan, tidak dihapus.
          Agent lalu menyiapkan data untuk grafik.
        </span>
      </label>

      {/* ── Actions ── */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "flex-end",
          flexWrap: "wrap",
          gap: "10px",
          paddingTop: "8px",
        }}
      >
        <Link href="/sources" className="btn btn-ghost">
          Batal
        </Link>
        <button
          type="submit"
          disabled={!file || !name.trim() || submitting}
          className="btn btn-secondary"
        >
          {submitting && submitStage !== "creating_dashboard" ? (
            <>
              <Loader2 size={16} className="animate-spin" />
              {stageText}
            </>
          ) : (
            <>
              <Check size={16} />
              {uploadAutoPromote ? "Unggah & Bersihkan" : "Unggah Data"}
            </>
          )}
        </button>
        <button
          type="button"
          onClick={handleQuickDashboard}
          disabled={!file || !name.trim() || submitting}
          className="btn btn-primary"
        >
          {submitting ? (
            <>
              <Loader2 size={17} className="animate-spin" />
              {stageText}
            </>
          ) : (
            <>
              <BarChart3 size={17} />
              Unggah &amp; Buat Dashboard
              <ArrowRight size={15} />
            </>
          )}
        </button>
      </div>
    </form>
  );
}
