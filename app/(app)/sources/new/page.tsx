"use client";

import { useState, useRef, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import type { ParseResult } from "papaparse";
import { ArrowLeft, Upload, FileSpreadsheet, Check, Loader2, X, ArrowRight, Database, Zap, Globe, Server, RefreshCw, AlertCircle, ExternalLink } from "lucide-react";
import { authFetch } from "@/lib/auth-client";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface PreviewRow {
  [key: string]: string;
}

type ConnectorTab = "file" | "sheets" | "database";

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function NewSourcePage() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  // ---- tab state ----
  const [activeTab, setActiveTab] = useState<ConnectorTab>("file");

  // ---- form state (file) ----
  const [name, setName] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);

  // ---- form state (Google Sheets) ----
  const [sheetsUrl, setSheetsUrl] = useState("");
  const [sheetsName, setSheetsName] = useState("");
  const [sheetsSubmitting, setSheetsSubmitting] = useState(false);
  const [sheetsError, setSheetsError] = useState("");

  // ---- form state (Remote DB) ----
  const [dbConfig, setDbConfig] = useState({
    type: "postgres",
    host: "localhost",
    port: 5432,
    database: "",
    user: "",
    password: "",
    ssl: false,
  });
  const [dbSourceName, setDbSourceName] = useState("");
  const [dbTesting, setDbTesting] = useState(false);
  const [dbTestResult, setDbTestResult] = useState<{ success: boolean; message: string; version?: string } | null>(null);
  const [dbIntrospecting, setDbIntrospecting] = useState(false);
  const [dbTables, setDbTables] = useState<Array<{ name: string; estimatedRows: number; columnCount: number }>>([]);
  const [selectedDbTable, setSelectedDbTable] = useState("");
  const [dbImportLimit, setDbImportLimit] = useState(10000);
  const [dbImporting, setDbImporting] = useState(false);
  const [dbError, setDbError] = useState("");

  // ---- derived: is this an Excel file? ----
  const isExcel = useMemo(() => {
    if (!file) return false;
    const lower = file.name.toLowerCase();
    return (
      lower.endsWith(".xlsx") ||
      lower.endsWith(".xls") ||
      file.type === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
      file.type === "application/vnd.ms-excel"
    );
  }, [file]);

  // ---- preview state ----
  const [previewHeaders, setPreviewHeaders] = useState<string[]>([]);
  const [previewRows, setPreviewRows] = useState<PreviewRow[]>([]);
  const [previewTotalRows, setPreviewTotalRows] = useState<number | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [previewing, setPreviewing] = useState(false);

  // ---- submit state ----
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState<{ id: number; name: string; rows: number; columns: number; bronzeTable?: string } | null>(null);

  // ---- auto-pipeline state ----
  const [pipelineStatus, setPipelineStatus] = useState<"creating" | "running" | "completed" | "failed" | null>(null);
  const [pipelineId, setPipelineId] = useState<number | null>(null);

  // -------------------------------------------------------------------
  // File selection helpers
  // -------------------------------------------------------------------

  const processFile = useCallback((f: File) => {
    const lower = f.name.toLowerCase();
    const isExcelFile =
      lower.endsWith(".xlsx") ||
      lower.endsWith(".xls") ||
      f.type === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
      f.type === "application/vnd.ms-excel";
    const isCsvFile =
      lower.endsWith(".csv") ||
      f.type === "text/csv";

    if (!isCsvFile && !isExcelFile) {
      setError("Only CSV and Excel (.xlsx, .xls) files are supported.");
      return;
    }

    setError("");
    setFile(f);
    setName((prev) => prev || f.name.replace(/\.(csv|xlsx|xls)$/i, ""));
    setPreviewHeaders([]);
    setPreviewRows([]);
    setPreviewTotalRows(null);
    setShowPreview(false);
  }, []);

  // ---- drag & drop ----
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(false);

    const dropped = e.dataTransfer.files?.[0];
    if (dropped) processFile(dropped);
  };

  // ---- file input ----
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (selected) processFile(selected);
    // Reset so re-selecting the same file triggers onChange
    e.target.value = "";
  };

  // ---- preview (papaparse for CSV, info-only for Excel) ----
  const handlePreview = async () => {
    if (!file) return;
    setPreviewing(true);
    setError("");

    // Excel files: no client-side parsing — show info preview
    if (isExcel) {
      setPreviewHeaders([]);
      setPreviewRows([]);
      setPreviewTotalRows(null);
      setShowPreview(true);
      setPreviewing(false);
      return;
    }

    try {
      const Papa = (await import("papaparse")).default;
      const text = await file.text();

      Papa.parse<PreviewRow>(text, {
        header: true,
        skipEmptyLines: true,
        preview: 10, // first 10 rows for preview
        complete(results: ParseResult<PreviewRow>) {
          setPreviewHeaders(results.meta.fields ?? []);
          setPreviewRows(results.data.slice(0, 5));
          setPreviewTotalRows(null); // unknown until full parse on server
          setShowPreview(true);
        },
        error(err: Error) {
          setError(`Failed to parse CSV: ${err.message}`);
        },
      });

      // Also do a quick full count
      const full = Papa.parse<PreviewRow>(text, { header: true, skipEmptyLines: true });
      setPreviewTotalRows(full.data.length);
    } catch (err: any) {
      setError(err.message || "Preview failed");
    } finally {
      setPreviewing(false);
    }
  };

  // ---- auto-create & auto-run pipeline after upload ----
  const autoCreateAndRunPipeline = async (sourceId: number, sourceName: string) => {
    setPipelineStatus("creating");

    try {
      const sanitizedTableName = sourceName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_|_$/g, "");

      // Step 1 — Create pipeline with Quick Clean → Silver template
      const pipelineRes = await authFetch("/api/pipelines", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: `${sourceName} Pipeline`,
          sourceId,
          steps: [
            { order: 1, type: "SOURCE", config: { sourceId } },
            { order: 2, type: "CLEAN", config: { dedup: true, dropNulls: true } },
            {
              order: 3,
              type: "OUTPUT",
              config: { layer: "SILVER", tableName: sanitizedTableName },
              outputLayer: "SILVER",
              outputTable: sanitizedTableName,
            },
          ],
        }),
      });

      if (!pipelineRes.ok) {
        const errData = await pipelineRes.json().catch(() => ({}));
        throw new Error(errData.error || "Failed to create pipeline");
      }

      const pipeline = await pipelineRes.json();
      setPipelineId(pipeline.id);
      setPipelineStatus("running");

      // Step 2 — Run the pipeline
      const runRes = await authFetch(`/api/pipelines/${pipeline.id}/run`, {
        method: "POST",
      });

      if (!runRes.ok) {
        const errData = await runRes.json().catch(() => ({}));
        throw new Error(errData.error || "Pipeline run failed");
      }

      const runResult = await runRes.json();
      setPipelineStatus(runResult.status === "SUCCESS" ? "completed" : "failed");
    } catch (err: any) {
      console.error("Pipeline auto-create/run error:", err);
      setPipelineStatus("failed");
    }
  };

  // ---- submit ----
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file || !name.trim()) return;

    setSubmitting(true);
    setError("");

    try {
      const formData = new FormData();

      // Ensure correct MIME type for Excel files (browsers can misdetect)
      let uploadFile = file;
      if (isExcel) {
        const mimeType = file.name.toLowerCase().endsWith(".xls")
          ? "application/vnd.ms-excel"
          : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
        uploadFile = new File([file], file.name, { type: mimeType });
      }
      formData.append("file", uploadFile);
      formData.append("name", name.trim());

      const res = await authFetch("/api/sources", {
        method: "POST",
        body: formData,
        // Do NOT set Content-Type — browser sets it with boundary
      });

      if (res.status === 401) {
        router.push("/login");
        return;
      }

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Upload failed (${res.status})`);

      setSuccess({
        id: data.id,
        name: data.name,
        rows: data.rowsCount ?? 0,
        columns: data.columnsCount ?? 0,
        bronzeTable: data.bronzeTable,
      });
      setSubmitting(false);
    } catch (err: any) {
      setError(err.message || "Something went wrong during upload.");
      setSubmitting(false);
    }
  };

  // ---- remove file ----
  const clearFile = () => {
    setFile(null);
    setPreviewHeaders([]);
    setPreviewRows([]);
    setPreviewTotalRows(null);
    setShowPreview(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  // ---- handlers for Google Sheets ----
  const handleGoogleSheetsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sheetsUrl.trim()) return;

    setSheetsSubmitting(true);
    setSheetsError("");

    try {
      const res = await authFetch("/api/sources/google-sheets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: sheetsUrl.trim(),
          name: sheetsName.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal mengimpor Google Sheets");

      setSuccess({
        id: data.id,
        name: data.name,
        rows: data.rowsCount ?? 0,
        columns: data.columnsCount ?? 0,
        bronzeTable: data.bronzeTable,
      });
    } catch (err: any) {
      setSheetsError(err.message || "Terjadi kesalahan saat memproses Google Sheets.");
    } finally {
      setSheetsSubmitting(false);
    }
  };

  // ---- handlers for Remote DB ----
  const handleTestDbConnection = async () => {
    setDbTesting(true);
    setDbTestResult(null);
    setDbError("");

    try {
      const res = await authFetch("/api/sources/remote-db/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(dbConfig),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Koneksi database gagal");

      setDbTestResult({ success: true, message: data.message, version: data.version });
      // Fetch tables automatically
      fetchDbTables();
    } catch (err: any) {
      setDbTestResult({ success: false, message: err.message || "Gagal menghubungi database." });
    } finally {
      setDbTesting(false);
    }
  };

  const fetchDbTables = async () => {
    setDbIntrospecting(true);
    setDbError("");

    try {
      const res = await authFetch("/api/sources/remote-db/introspect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(dbConfig),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal membaca daftar tabel database");

      const tables = data.tables || [];
      setDbTables(tables);
      if (tables.length > 0 && !selectedDbTable) {
        setSelectedDbTable(tables[0].name);
        if (!dbSourceName) setDbSourceName(`remote_${tables[0].name}`);
      }
    } catch (err: any) {
      setDbError(err.message || "Gagal membaca skema database");
    } finally {
      setDbIntrospecting(false);
    }
  };

  const handleRemoteDbImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDbTable) return;

    setDbImporting(true);
    setDbError("");

    try {
      const res = await authFetch("/api/sources/remote-db/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...dbConfig,
          table: selectedDbTable,
          name: dbSourceName.trim() || `remote_${selectedDbTable}`,
          limit: dbImportLimit > 0 ? dbImportLimit : undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal mengimpor tabel database ke Bronze");

      setSuccess({
        id: data.id,
        name: data.name,
        rows: data.rowsCount ?? 0,
        columns: data.columnsCount ?? 0,
        bronzeTable: data.bronzeTable,
      });
    } catch (err: any) {
      setDbError(err.message || "Terjadi kesalahan saat mengimpor tabel.");
    } finally {
      setDbImporting(false);
    }
  };

  // ---- reset for new upload ----
  const resetForm = () => {
    setName("");
    setFile(null);
    setPreviewHeaders([]);
    setPreviewRows([]);
    setPreviewTotalRows(null);
    setShowPreview(false);
    setError("");
    setSheetsUrl("");
    setSheetsName("");
    setSheetsError("");
    setDbSourceName("");
    setDbTestResult(null);
    setDbTables([]);
    setSelectedDbTable("");
    setDbError("");
    setSuccess(null);
    setPipelineStatus(null);
    setPipelineId(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  // -------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------

  return (
    <div className="max-w-2xl mx-auto px-6 py-10 page-enter" style={{ fontFamily: "var(--font-body)" }}>
      {/* ── Back link ── */}
      <Link
        href="/sources"
        className="btn btn-ghost mb-8"
        style={{ padding: "6px 14px", fontSize: "13px" }}
      >
        <ArrowLeft size={16} style={{ color: "var(--text-secondary)" }} />
        <span style={{ color: "var(--text-secondary)" }}>Back to Sources</span>
      </Link>

      {/* ── Page header ── */}
      <div className="mb-10" style={{ textAlign: "center" }}>
        <h1
          style={{
            fontFamily: "var(--font-display)",
            fontSize: "32px",
            fontWeight: 400,
            fontStyle: "italic",
            color: "var(--gold-400)",
            lineHeight: 1.25,
          }}
        >
          Hubungkan Sumber Data
        </h1>
        <p style={{ color: "var(--text-muted)", fontSize: "14px", marginTop: "6px" }}>
          Upload file lokal, sambungkan Google Sheets, atau tarik tabel dari PostgreSQL ke Bronze Lakehouse.
        </p>
      </div>

      {/* ── Form ── */}
      {success ? (
        /* ── Success Screen ── */
        <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
          {/* Success banner */}
          <div
            className="card"
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: "20px",
              padding: "40px 32px",
              textAlign: "center",
              borderColor: "rgba(94, 178, 127, 0.25)",
              background: "rgba(94, 178, 127, 0.04)",
            }}
          >
            {/* Checkmark circle */}
            <div
              style={{
                width: "72px",
                height: "72px",
                borderRadius: "50%",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background: "rgba(94, 178, 127, 0.12)",
                border: "2px solid rgba(94, 178, 127, 0.25)",
              }}
            >
              <Check size={36} style={{ color: "var(--sage-400)", strokeWidth: 3 }} />
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <h2 style={{
                fontFamily: "var(--font-display)",
                fontSize: "20px",
                fontWeight: 400,
                fontStyle: "italic",
                color: "var(--gold-400)",
                margin: 0,
              }}>
                Data Berhasil Masuk ke Bronze Layer!
              </h2>
              <p style={{ color: "var(--text-secondary)", fontSize: "14px", margin: 0 }}>
                Data mentah telah di-ingest ke layer <strong>Bronze</strong> di Lakehouse. Data tidak langsung diproses ke Silver agar Anda dapat menyesuaikan pipeline jika diperlukan.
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
                <Database size={16} style={{ color: "var(--gold-400)" }} />
                <span style={{ fontSize: "13px", color: "var(--text-primary)", fontWeight: 500 }}>
                  {success.name}
                </span>
              </div>
              <div style={{ width: "1px", height: "24px", background: "var(--border-subtle)" }} />
              {success.bronzeTable && (
                <>
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "2px" }}>
                    <span style={{ fontSize: "12px", fontFamily: "monospace", color: "var(--amber-400)" }}>
                      bronze.{success.bronzeTable}
                    </span>
                    <span style={{ fontSize: "11px", color: "var(--text-muted)" }}>Tabel Bronze</span>
                  </div>
                  <div style={{ width: "1px", height: "24px", background: "var(--border-subtle)" }} />
                </>
              )}
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "2px" }}>
                <span style={{ fontSize: "16px", fontWeight: 600, color: "var(--gold-400)" }}>
                  {success.rows.toLocaleString()}
                </span>
                <span style={{ fontSize: "11px", color: "var(--text-muted)" }}>Baris</span>
              </div>
              <div style={{ width: "1px", height: "24px", background: "var(--border-subtle)" }} />
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "2px" }}>
                <span style={{ fontSize: "16px", fontWeight: 600, color: "var(--gold-400)" }}>
                  {success.columns}
                </span>
                <span style={{ fontSize: "11px", color: "var(--text-muted)" }}>Kolom</span>
              </div>
            </div>
          </div>

          {/* Actions */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "12px",
            }}
          >
            {/* Primary Action Buttons */}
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
                <Database size={16} style={{ color: "var(--amber-400)" }} />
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
                  boxShadow: "0 0 20px rgba(212, 168, 83, 0.2)",
                }}
              >
                <Zap size={16} />
                Buat Pipeline (Ke Silver)
                <ArrowRight size={14} />
              </Link>
            </div>

            {/* Secondary actions row */}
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
                onClick={resetForm}
                className="btn btn-ghost"
                style={{ fontSize: "13px", padding: "10px 20px", color: "var(--text-muted)" }}
              >
                <Upload size={14} />
                Upload File Lain
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
          {/* ── Connector Type Tabs ── */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr 1fr",
              gap: "8px",
              padding: "6px",
              background: "rgba(255, 255, 255, 0.03)",
              borderRadius: "var(--radius-lg)",
              border: "1px solid var(--border-subtle)",
            }}
          >
            <button
              type="button"
              onClick={() => setActiveTab("file")}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "8px",
                padding: "10px 14px",
                borderRadius: "var(--radius-md)",
                fontSize: "13px",
                fontWeight: 500,
                cursor: "pointer",
                border: "none",
                transition: "all 0.2s ease",
                background: activeTab === "file" ? "var(--gold-400)" : "transparent",
                color: activeTab === "file" ? "#12110f" : "var(--text-secondary)",
              }}
            >
              <Upload size={16} />
              Upload File
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("sheets")}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "8px",
                padding: "10px 14px",
                borderRadius: "var(--radius-md)",
                fontSize: "13px",
                fontWeight: 500,
                cursor: "pointer",
                border: "none",
                transition: "all 0.2s ease",
                background: activeTab === "sheets" ? "var(--gold-400)" : "transparent",
                color: activeTab === "sheets" ? "#12110f" : "var(--text-secondary)",
              }}
            >
              <Globe size={16} />
              Google Sheets
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("database")}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "8px",
                padding: "10px 14px",
                borderRadius: "var(--radius-md)",
                fontSize: "13px",
                fontWeight: 500,
                cursor: "pointer",
                border: "none",
                transition: "all 0.2s ease",
                background: activeTab === "database" ? "var(--gold-400)" : "transparent",
                color: activeTab === "database" ? "#12110f" : "var(--text-secondary)",
              }}
            >
              <Server size={16} />
              Remote DB
            </button>
          </div>

          {/* ═══════════════════════════════════════════════════════════════ */}
          {/* TAB 1: FILE UPLOAD (CSV / EXCEL)                               */}
          {/* ═══════════════════════════════════════════════════════════════ */}
          {activeTab === "file" && (
            <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
              {/* Source name input */}
              <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                <label
                  htmlFor="name"
                  style={{
                    fontSize: "13px",
                    fontWeight: 500,
                    color: "var(--text-secondary)",
                    letterSpacing: "0.02em",
                  }}
                >
                  Source Name
                </label>
                <input
                  id="name"
                  type="text"
                  placeholder="e.g. Sales Q4 2025"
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
                    letterSpacing: "0.02em",
                  }}
                >
                  Data File
                </label>

                {!file ? (
                  /* ---- Empty drop zone ---- */
                  <div
                    onDragOver={handleDragOver}
                    onDragLeave={handleDragLeave}
                    onDrop={handleDrop}
                    onClick={() => fileInputRef.current?.click()}
                    className="card-glow"
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: "16px",
                      padding: "48px 24px",
                      cursor: "pointer",
                      borderStyle: "dashed",
                      borderColor: dragOver
                        ? "var(--gold-400)"
                        : "var(--gold-600)",
                      borderWidth: "2px",
                      transition: "all 220ms cubic-bezier(0.2, 0, 0, 1)",
                      background: dragOver
                        ? "rgba(212, 168, 83, 0.06)"
                        : undefined,
                      minHeight: "220px",
                    }}
                  >
                    {/* Large Upload icon */}
                    <div
                      style={{
                        width: "64px",
                        height: "64px",
                        borderRadius: "50%",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        background: "var(--gold-dim)",
                        border: "1px solid rgba(212, 168, 83, 0.12)",
                      }}
                    >
                      <Upload size={28} style={{ color: "var(--gold-400)" }} />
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
                        Drag &amp; drop CSV or Excel file here
                      </p>
                      <p
                        style={{
                          fontSize: "12px",
                          color: "var(--text-muted)",
                          marginTop: "4px",
                        }}
                      >
                        Supports .csv, .xlsx, .xls (max 50 MB)
                      </p>
                    </div>

                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".csv,.xlsx,.xls,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                      onChange={handleFileChange}
                      style={{ display: "none" }}
                    />
                  </div>
                ) : (
                  /* ---- File selected card ---- */
                  <div className="card" style={{ padding: "20px", display: "flex", flexDirection: "column", gap: "16px" }}>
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
                            background: "rgba(212, 168, 83, 0.08)",
                            border: "1px solid rgba(212, 168, 83, 0.15)",
                          }}
                        >
                          <FileSpreadsheet size={20} style={{ color: "var(--gold-400)" }} />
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
                        title="Remove file"
                      >
                        <X size={18} style={{ color: "var(--text-muted)" }} />
                      </button>
                    </div>

                    {/* Preview controls */}
                    <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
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
                        {showPreview ? "Refresh Preview" : "Preview Data"}
                      </button>
                      {previewTotalRows != null && (
                        <span style={{ fontSize: "12px", color: "var(--text-muted)" }}>
                          {previewTotalRows.toLocaleString()} rows, {previewHeaders.length} columns
                        </span>
                      )}
                    </div>

                    {/* ── Preview mini table (CSV only) ── */}
                    {showPreview && !isExcel && previewHeaders.length > 0 && (
                      <div
                        className="card"
                        style={{
                          overflow: "hidden",
                          borderRadius: "var(--radius-md)",
                          border: "1px solid var(--border-subtle)",
                        }}
                      >
                        <div style={{ overflowX: "auto" }}>
                          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12px" }}>
                            <thead>
                              <tr style={{ background: "var(--bg-root)" }}>
                                {previewHeaders.map((h) => (
                                  <th
                                    key={h}
                                    style={{
                                      padding: "8px 12px",
                                      textAlign: "left",
                                      fontWeight: 500,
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
                                    borderBottom: "1px solid rgba(168, 154, 132, 0.06)",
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
                                        color: "var(--text-muted)",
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

                    {/* ── Excel file preview info ── */}
                    {showPreview && isExcel && (
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "12px",
                          padding: "16px 20px",
                          borderRadius: "var(--radius-md)",
                          background: "rgba(212, 168, 83, 0.05)",
                          border: "1px solid rgba(212, 168, 83, 0.12)",
                        }}
                      >
                        <span style={{ fontSize: "22px" }}>📊</span>
                        <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
                          <span style={{ fontSize: "13px", fontWeight: 500, color: "var(--text-primary)" }}>
                            Excel file detected
                          </span>
                          <span style={{ fontSize: "12px", color: "var(--text-muted)" }}>
                            Rows and columns will be parsed on upload
                          </span>
                        </div>
                      </div>
                    )}

                    {showPreview && !isExcel && previewHeaders.length === 0 && !previewing && (
                      <p style={{ fontSize: "12px", color: "var(--text-muted)" }}>
                        No columns detected in this file.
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
                    background: "rgba(184, 92, 58, 0.08)",
                    border: "1px solid rgba(184, 92, 58, 0.18)",
                  }}
                >
                  <div
                    style={{
                      width: "20px",
                      height: "20px",
                      borderRadius: "50%",
                      flexShrink: 0,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      background: "rgba(184, 92, 58, 0.15)",
                    }}
                  >
                    <span style={{ color: "var(--clay-400)", fontSize: "13px", fontWeight: 700, lineHeight: 1 }}>!</span>
                  </div>
                  <p style={{ fontSize: "13px", color: "var(--clay-400)", margin: 0 }}>{error}</p>
                </div>
              )}

              {/* ── Actions ── */}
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
                  Cancel
                </Link>
                <button
                  type="submit"
                  disabled={!file || !name.trim() || submitting}
                  className="btn btn-primary"
                  style={{
                    boxShadow: !file || !name.trim() || submitting
                      ? undefined
                      : "0 0 24px rgba(212, 168, 83, 0.2)",
                  }}
                >
                  {submitting ? (
                    <>
                      <Loader2 size={18} className="animate-spin" />
                      Uploading...
                    </>
                  ) : (
                    <>
                      <Check size={18} />
                      Upload &amp; Ingest
                    </>
                  )}
                </button>
              </div>
            </form>
          )}

          {/* ═══════════════════════════════════════════════════════════════ */}
          {/* TAB 2: GOOGLE SHEETS LIVE CONNECTOR                            */}
          {/* ═══════════════════════════════════════════════════════════════ */}
          {activeTab === "sheets" && (
            <form onSubmit={handleGoogleSheetsSubmit} style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
              <div
                className="card"
                style={{
                  padding: "24px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "20px",
                  background: "rgba(212, 168, 83, 0.02)",
                  border: "1px solid var(--border-subtle)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                  <div
                    style={{
                      width: "44px",
                      height: "44px",
                      borderRadius: "var(--radius-md)",
                      background: "rgba(94, 178, 127, 0.12)",
                      border: "1px solid rgba(94, 178, 127, 0.25)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Globe size={22} style={{ color: "var(--sage-400)" }} />
                  </div>
                  <div>
                    <h3 style={{ margin: 0, fontSize: "16px", color: "var(--gold-400)", fontWeight: 500 }}>
                      Google Sheets Live Connector
                    </h3>
                    <p style={{ margin: "2px 0 0", fontSize: "12px", color: "var(--text-muted)" }}>
                      Impor data spreadsheet Google Sheets publik atau terbagi langsung ke Bronze Layer Lakehouse.
                    </p>
                  </div>
                </div>

                {/* Sheets URL */}
                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  <label style={{ fontSize: "13px", fontWeight: 500, color: "var(--text-secondary)" }}>
                    Google Sheets Share URL <span style={{ color: "var(--gold-400)" }}>*</span>
                  </label>
                  <input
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
                    <AlertCircle size={14} style={{ color: "var(--gold-400)", flexShrink: 0, marginTop: "2px" }} />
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
                  <input
                    type="text"
                    placeholder="Contoh: Laporan Penjualan Q4"
                    value={sheetsName}
                    onChange={(e) => setSheetsName(e.target.value)}
                    className="input"
                  />
                  <span style={{ fontSize: "11px", color: "var(--text-muted)" }}>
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
                    background: "rgba(184, 92, 58, 0.08)",
                    border: "1px solid rgba(184, 92, 58, 0.18)",
                  }}
                >
                  <AlertCircle size={16} style={{ color: "var(--clay-400)", flexShrink: 0 }} />
                  <p style={{ fontSize: "13px", color: "var(--clay-400)", margin: 0 }}>{sheetsError}</p>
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
                  Cancel
                </Link>
                <button
                  type="submit"
                  disabled={!sheetsUrl.trim() || sheetsSubmitting}
                  className="btn btn-primary"
                  style={{
                    boxShadow: !sheetsUrl.trim() || sheetsSubmitting
                      ? undefined
                      : "0 0 24px rgba(212, 168, 83, 0.2)",
                  }}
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
          )}

          {/* ═══════════════════════════════════════════════════════════════ */}
          {/* TAB 3: REMOTE RELATIONAL DATABASE (POSTGRESQL)                 */}
          {/* ═══════════════════════════════════════════════════════════════ */}
          {activeTab === "database" && (
            <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
              {/* Connection Card */}
              <div
                className="card"
                style={{
                  padding: "24px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "20px",
                  background: "rgba(212, 168, 83, 0.02)",
                  border: "1px solid var(--border-subtle)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                  <div
                    style={{
                      width: "44px",
                      height: "44px",
                      borderRadius: "var(--radius-md)",
                      background: "rgba(212, 168, 83, 0.12)",
                      border: "1px solid rgba(212, 168, 83, 0.25)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Server size={22} style={{ color: "var(--gold-400)" }} />
                  </div>
                  <div>
                    <h3 style={{ margin: 0, fontSize: "16px", color: "var(--gold-400)", fontWeight: 500 }}>
                      Konektor Remote Relational Database
                    </h3>
                    <p style={{ margin: "2px 0 0", fontSize: "12px", color: "var(--text-muted)" }}>
                      Hubungkan PostgreSQL eksternal, lakukan introspeksi schema tabel, dan stream data ke Bronze.
                    </p>
                  </div>
                </div>

                {/* Connection Parameters Grid */}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "16px" }}>
                  <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                    <label style={{ fontSize: "12px", fontWeight: 500, color: "var(--text-secondary)" }}>
                      Database Host
                    </label>
                    <input
                      type="text"
                      placeholder="localhost atau db.company.com"
                      value={dbConfig.host}
                      onChange={(e) => setDbConfig({ ...dbConfig, host: e.target.value })}
                      className="input"
                    />
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                    <label style={{ fontSize: "12px", fontWeight: 500, color: "var(--text-secondary)" }}>
                      Port
                    </label>
                    <input
                      type="number"
                      placeholder="5432"
                      value={dbConfig.port}
                      onChange={(e) => setDbConfig({ ...dbConfig, port: parseInt(e.target.value) || 5432 })}
                      className="input"
                    />
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                    <label style={{ fontSize: "12px", fontWeight: 500, color: "var(--text-secondary)" }}>
                      Database Name
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. production_db"
                      value={dbConfig.database}
                      onChange={(e) => setDbConfig({ ...dbConfig, database: e.target.value })}
                      className="input"
                    />
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                    <label style={{ fontSize: "12px", fontWeight: 500, color: "var(--text-secondary)" }}>
                      Username
                    </label>
                    <input
                      type="text"
                      placeholder="postgres atau read_only_user"
                      value={dbConfig.user}
                      onChange={(e) => setDbConfig({ ...dbConfig, user: e.target.value })}
                      className="input"
                    />
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                    <label style={{ fontSize: "12px", fontWeight: 500, color: "var(--text-secondary)" }}>
                      Password
                    </label>
                    <input
                      type="password"
                      placeholder="••••••••"
                      value={dbConfig.password}
                      onChange={(e) => setDbConfig({ ...dbConfig, password: e.target.value })}
                      className="input"
                    />
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: "10px", marginTop: "24px" }}>
                    <input
                      id="dbSsl"
                      type="checkbox"
                      checked={dbConfig.ssl}
                      onChange={(e) => setDbConfig({ ...dbConfig, ssl: e.target.checked })}
                      style={{ cursor: "pointer" }}
                    />
                    <label htmlFor="dbSsl" style={{ fontSize: "13px", color: "var(--text-secondary)", cursor: "pointer" }}>
                      Gunakan SSL / TLS Connection
                    </label>
                  </div>
                </div>

                {/* Test Connection Button */}
                <div style={{ display: "flex", alignItems: "center", gap: "12px", paddingTop: "8px" }}>
                  <button
                    type="button"
                    onClick={handleTestDbConnection}
                    disabled={dbTesting || !dbConfig.host || !dbConfig.database || !dbConfig.user}
                    className="btn btn-secondary"
                    style={{ fontSize: "13px", padding: "8px 16px" }}
                  >
                    {dbTesting ? (
                      <>
                        <Loader2 size={14} className="animate-spin" />
                        Menguji Koneksi...
                      </>
                    ) : (
                      <>
                        <RefreshCw size={14} />
                        Uji Koneksi &amp; Introspeksi Tabel
                      </>
                    )}
                  </button>

                  {dbTestResult && (
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "6px",
                        fontSize: "12px",
                        color: dbTestResult.success ? "var(--sage-400)" : "var(--clay-400)",
                      }}
                    >
                      {dbTestResult.success ? <Check size={15} /> : <AlertCircle size={15} />}
                      <span>{dbTestResult.message}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Table Selection & Import Card (Shows once tables are available or test succeeds) */}
              {dbTables.length > 0 && (
                <form
                  onSubmit={handleRemoteDbImport}
                  className="card"
                  style={{
                    padding: "24px",
                    display: "flex",
                    flexDirection: "column",
                    gap: "18px",
                    border: "1px solid rgba(212, 168, 83, 0.2)",
                    background: "rgba(212, 168, 83, 0.03)",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                    <Database size={18} style={{ color: "var(--gold-400)" }} />
                    <h4 style={{ margin: 0, fontSize: "15px", color: "var(--gold-400)", fontWeight: 500 }}>
                      Pilih Tabel Sumber untuk Di-ingest
                    </h4>
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr 1fr", gap: "14px" }}>
                    <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                      <label style={{ fontSize: "12px", fontWeight: 500, color: "var(--text-secondary)" }}>
                        Tabel Database ({dbTables.length} ditemukan)
                      </label>
                      <select
                        value={selectedDbTable}
                        onChange={(e) => {
                          setSelectedDbTable(e.target.value);
                          setDbSourceName(`remote_${e.target.value}`);
                        }}
                        className="input select"
                        required
                      >
                        {dbTables.map((t) => (
                          <option key={t.name} value={t.name}>
                            {t.name} ({t.columnCount} kolom, ~{t.estimatedRows.toLocaleString()} baris)
                          </option>
                        ))}
                      </select>
                    </div>

                    <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                      <label style={{ fontSize: "12px", fontWeight: 500, color: "var(--text-secondary)" }}>
                        Nama Sumber Data di Lakehouse
                      </label>
                      <input
                        type="text"
                        value={dbSourceName}
                        onChange={(e) => setDbSourceName(e.target.value)}
                        placeholder={`remote_${selectedDbTable}`}
                        className="input"
                        required
                      />
                    </div>

                    <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                      <label style={{ fontSize: "12px", fontWeight: 500, color: "var(--text-secondary)" }}>
                        Batas Baris (Limit)
                      </label>
                      <input
                        type="number"
                        value={dbImportLimit}
                        onChange={(e) => setDbImportLimit(parseInt(e.target.value) || 0)}
                        placeholder="10000"
                        className="input"
                      />
                      <span style={{ fontSize: "11px", color: "var(--text-muted)" }}>
                        0 = Tanpa batas (semua baris)
                      </span>
                    </div>
                  </div>

                  {dbError && (
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "10px",
                        padding: "10px 14px",
                        borderRadius: "var(--radius-md)",
                        background: "rgba(184, 92, 58, 0.08)",
                        border: "1px solid rgba(184, 92, 58, 0.18)",
                      }}
                    >
                      <AlertCircle size={15} style={{ color: "var(--clay-400)" }} />
                      <p style={{ fontSize: "12px", color: "var(--clay-400)", margin: 0 }}>{dbError}</p>
                    </div>
                  )}

                  <div style={{ display: "flex", justifyContent: "flex-end", gap: "12px", marginTop: "6px" }}>
                    <Link href="/sources" className="btn btn-secondary">
                      Batal
                    </Link>
                    <button
                      type="submit"
                      disabled={dbImporting || !selectedDbTable}
                      className="btn btn-primary"
                      style={{
                        boxShadow: dbImporting || !selectedDbTable
                          ? undefined
                          : "0 0 24px rgba(212, 168, 83, 0.2)",
                      }}
                    >
                      {dbImporting ? (
                        <>
                          <Loader2 size={16} className="animate-spin" />
                          Streaming ke Bronze...
                        </>
                      ) : (
                        <>
                          <Check size={16} />
                          Impor Tabel ke Bronze Layer
                        </>
                      )}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
