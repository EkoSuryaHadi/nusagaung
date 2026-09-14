"use client";

import { useState, useEffect } from "react";
import {
  Send,
  Plus,
  RefreshCw,
  Trash2,
  CheckCircle2,
  XCircle,
  Clock,
  ExternalLink,
  ArrowRight,
  Database,
  Layers,
  Settings2,
  FileSpreadsheet,
  Webhook,
  Cloud,
  ChevronDown,
  History,
} from "lucide-react";

interface LakehouseTableItem {
  id: number;
  layer: string;
  tableName: string;
  displayName: string | null;
  rowsCount: number;
}

interface ReverseEtlLogItem {
  id: number;
  status: string;
  rowsPushed: number;
  durationMs: number;
  httpCode: number | null;
  responseBody: string | null;
  errorMessage: string | null;
  triggeredBy: string;
  createdAt: string;
}

interface DestinationItem {
  id: number;
  name: string;
  type: string;
  sourceLayer: string;
  sourceTable: string;
  targetUrl: string;
  headers: string | null;
  mapping: string | null;
  schedule: string;
  status: string;
  lastSyncAt: string | null;
  lastSyncStatus: string | null;
  lastSyncRows: number | null;
  errorMessage: string | null;
  createdAt: string;
  logs: ReverseEtlLogItem[];
}

export default function ReverseEtlPage() {
  const [destinations, setDestinations] = useState<DestinationItem[]>([]);
  const [lakehouseTables, setLakehouseTables] = useState<LakehouseTableItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncingId, setSyncingId] = useState<number | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [selectedLogsDest, setSelectedLogsDest] = useState<DestinationItem | null>(null);
  const [syncResult, setSyncResult] = useState<{
    id: number;
    success: boolean;
    message: string;
  } | null>(null);

  // Form state
  const [formName, setFormName] = useState("");
  const [formType, setFormType] = useState("WEBHOOK");
  const [formLayer, setFormLayer] = useState("GOLD");
  const [formTable, setFormTable] = useState("");
  const [formUrl, setFormUrl] = useState("");
  const [formHeaders, setFormHeaders] = useState('{\n  "Authorization": "Bearer "\n}');
  const [formMapping, setFormMapping] = useState('{\n  "source_column": "target_field"\n}');
  const [formSchedule, setFormSchedule] = useState("MANUAL");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    fetchDestinations();
    fetchLakehouseTables();
  }, []);

  async function fetchDestinations() {
    try {
      const res = await fetch("/api/reverse-etl");
      if (res.ok) {
        const data = await res.json();
        setDestinations(data);
      }
    } catch (err) {
      console.error("Failed to load reverse ETL destinations:", err);
    } finally {
      setLoading(false);
    }
  }

  async function fetchLakehouseTables() {
    try {
      const res = await fetch("/api/lakehouse/tables");
      if (res.ok) {
        const data = await res.json();
        setLakehouseTables(data);
        if (data.length > 0 && !formTable) {
          const goldTable = data.find((t: LakehouseTableItem) => t.layer === "GOLD");
          if (goldTable) {
            setFormLayer("GOLD");
            setFormTable(goldTable.tableName);
          } else {
            setFormLayer(data[0].layer);
            setFormTable(data[0].tableName);
          }
        }
      }
    } catch (err) {
      console.error("Failed to fetch lakehouse tables:", err);
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    if (!formName.trim() || !formTable.trim() || !formUrl.trim()) {
      setFormError("Mohon lengkapi Nama Destinasi, Tabel Sumber, dan URL Target");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/reverse-etl", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: formName,
          type: formType,
          sourceLayer: formLayer,
          sourceTable: formTable,
          targetUrl: formUrl,
          headers: formHeaders.trim() ? formHeaders : null,
          mapping: formMapping.trim() ? formMapping : null,
          schedule: formSchedule,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Gagal membuat destinasi Reverse ETL");
      }

      setShowModal(false);
      // Reset form
      setFormName("");
      setFormUrl("");
      await fetchDestinations();
    } catch (err: any) {
      setFormError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSync(dest: DestinationItem) {
    setSyncingId(dest.id);
    setSyncResult(null);

    try {
      const res = await fetch(`/api/reverse-etl/${dest.id}/sync`, {
        method: "POST",
      });
      const data = await res.json();

      if (res.ok && data.success) {
        setSyncResult({
          id: dest.id,
          success: true,
          message: `Berhasil push ${data.rowsPushed} baris ke target dalam ${data.durationMs}ms (HTTP ${data.httpCode || 200})`,
        });
      } else {
        setSyncResult({
          id: dest.id,
          success: false,
          message: data.errorMessage || "Gagal sinkronisasi data ke target",
        });
      }
      await fetchDestinations();
    } catch (err: any) {
      setSyncResult({
        id: dest.id,
        success: false,
        message: err.message || "Terjadi kesalahan jaringan",
      });
    } finally {
      setSyncingId(null);
    }
  }

  async function handleDelete(id: number) {
    if (!confirm("Apakah Anda yakin ingin menghapus destinasi Reverse ETL ini?")) return;
    try {
      const res = await fetch(`/api/reverse-etl/${id}`, { method: "DELETE" });
      if (res.ok) {
        await fetchDestinations();
        if (selectedLogsDest?.id === id) {
          setSelectedLogsDest(null);
        }
      }
    } catch (err) {
      console.error("Failed to delete reverse ETL destination:", err);
    }
  }

  // Summary Metrics
  const totalDest = destinations.length;
  const activeDest = destinations.filter((d) => d.status === "ACTIVE").length;
  const totalRowsPushed = destinations.reduce((sum, d) => sum + (d.lastSyncRows || 0), 0);
  const successCount = destinations.filter((d) => d.lastSyncStatus === "SUCCESS").length;
  const syncSuccessRate = destinations.filter((d) => d.lastSyncStatus).length > 0
    ? Math.round((successCount / destinations.filter((d) => d.lastSyncStatus).length) * 100)
    : 100;

  return (
    <div className="max-w-7xl mx-auto px-6 py-10 page-enter" style={{ display: "flex", flexDirection: "column", gap: 32 }}>
      {/* ── Header ── */}
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: 16 }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
            <Send size={22} style={{ color: "var(--gold-400)" }} />
            <h1
              style={{
                fontFamily: "var(--font-display)",
                fontSize: "clamp(28px, 4vw, 40px)",
                fontWeight: 400,
                fontStyle: "italic",
                color: "var(--gold-400)",
                lineHeight: 1.15,
                margin: 0,
              }}
            >
              Reverse ETL Hub
            </h1>
          </div>
          <p style={{ color: "var(--text-secondary)", fontSize: 15, margin: 0, fontWeight: 300, maxWidth: 680 }}>
            Kirim data terkurasi dari Lakehouse (Gold & Silver) langsung ke sistem operasional eksternal seperti Webhook REST API, ERP, CRM, dan Google Sheets.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowModal(true)}
          className="btn-gold"
          style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 18px", fontSize: 14 }}
        >
          <Plus size={16} />
          <span>Tambah Destinasi</span>
        </button>
      </div>

      {/* ── Summary Cards ── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="card" style={{ padding: "18px 20px" }}>
          <span style={{ fontSize: 12, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
            Total Destinasi
          </span>
          <p style={{ fontSize: 28, fontWeight: 500, color: "var(--gold-400)", margin: "4px 0 0 0" }}>
            {totalDest}
          </p>
        </div>

        <div className="card" style={{ padding: "18px 20px" }}>
          <span style={{ fontSize: 12, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
            Destinasi Aktif
          </span>
          <p style={{ fontSize: 28, fontWeight: 500, color: "var(--sage-400)", margin: "4px 0 0 0" }}>
            {activeDest}
          </p>
        </div>

        <div className="card" style={{ padding: "18px 20px" }}>
          <span style={{ fontSize: 12, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
            Baris Terdistribusi
          </span>
          <p style={{ fontSize: 28, fontWeight: 500, color: "var(--text-primary)", margin: "4px 0 0 0" }}>
            {totalRowsPushed.toLocaleString("id-ID")}
          </p>
        </div>

        <div className="card" style={{ padding: "18px 20px" }}>
          <span style={{ fontSize: 12, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
            Tingkat Sukses Sinkronisasi
          </span>
          <p style={{ fontSize: 28, fontWeight: 500, color: syncSuccessRate >= 90 ? "var(--sage-400)" : "var(--clay-400)", margin: "4px 0 0 0" }}>
            {syncSuccessRate}%
          </p>
        </div>
      </div>

      {/* ── Feedback Banner ── */}
      {syncResult && (
        <div
          style={{
            padding: "14px 18px",
            borderRadius: "var(--radius-md)",
            background: syncResult.success ? "var(--sage-dim)" : "var(--clay-dim)",
            border: `1px solid ${syncResult.success ? "rgba(110, 156, 110, 0.35)" : "rgba(184, 92, 58, 0.35)"}`,
            display: "flex",
            alignItems: "center",
            gap: 12,
            fontSize: 14,
            color: syncResult.success ? "var(--sage-400)" : "var(--clay-400)",
          }}
        >
          {syncResult.success ? <CheckCircle2 size={18} /> : <XCircle size={18} />}
          <div style={{ flex: 1 }}>{syncResult.message}</div>
          <button
            type="button"
            onClick={() => setSyncResult(null)}
            style={{ background: "transparent", border: "none", color: "inherit", cursor: "pointer", fontSize: 18 }}
          >
            ×
          </button>
        </div>
      )}

      {/* ── Destinations List ── */}
      {loading ? (
        <div className="card" style={{ padding: 48, textAlign: "center", color: "var(--text-muted)" }}>
          <RefreshCw size={24} className="animate-spin" style={{ margin: "0 auto 12px", color: "var(--gold-400)" }} />
          Memuat destinasi Reverse ETL...
        </div>
      ) : destinations.length === 0 ? (
        <div className="card" style={{ padding: "56px 24px", textAlign: "center" }}>
          <Send size={40} style={{ margin: "0 auto 16px", color: "var(--border-default)", opacity: 0.6 }} />
          <h3 style={{ fontSize: 18, fontWeight: 500, color: "var(--text-primary)", margin: "0 0 8px 0" }}>
            Belum Ada Destinasi Reverse ETL
          </h3>
          <p style={{ color: "var(--text-muted)", fontSize: 14, maxWidth: 500, margin: "0 auto 24px auto" }}>
            Hubungkan tabel Lakehouse Anda ke endpoint Webhook eksternal, Google Sheets, atau aplikasi downstream untuk sinkronisasi otomatis.
          </p>
          <button
            type="button"
            onClick={() => setShowModal(true)}
            className="btn-gold"
            style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "10px 20px" }}
          >
            <Plus size={16} />
            Buat Destinasi Pertama
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {destinations.map((dest) => {
            const isSyncing = syncingId === dest.id;
            const isSuccess = dest.lastSyncStatus === "SUCCESS";
            const isFailed = dest.lastSyncStatus === "FAILED";

            return (
              <div
                key={dest.id}
                className="card-glow"
                style={{
                  padding: "24px",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  gap: 20,
                }}
              >
                <div>
                  {/* Top Bar: Type + Schedule + Status */}
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 6,
                          padding: "3px 10px",
                          borderRadius: "12px",
                          fontSize: 11,
                          fontWeight: 600,
                          letterSpacing: "0.04em",
                          background:
                            dest.type === "GOOGLE_SHEETS"
                              ? "rgba(16, 185, 129, 0.15)"
                              : dest.type === "S3_PARQUET"
                              ? "rgba(59, 130, 246, 0.15)"
                              : "rgba(212, 168, 83, 0.15)",
                          color:
                            dest.type === "GOOGLE_SHEETS"
                              ? "#34d399"
                              : dest.type === "S3_PARQUET"
                              ? "#60a5fa"
                              : "var(--gold-400)",
                        }}
                      >
                        {dest.type === "GOOGLE_SHEETS" ? (
                          <FileSpreadsheet size={12} />
                        ) : dest.type === "S3_PARQUET" ? (
                          <Cloud size={12} />
                        ) : (
                          <Webhook size={12} />
                        )}
                        {dest.type}
                      </span>

                      <span
                        style={{
                          fontSize: 11,
                          padding: "2px 8px",
                          borderRadius: "8px",
                          background: "var(--bg-surface)",
                          color: "var(--text-muted)",
                          border: "1px solid var(--border-subtle)",
                        }}
                      >
                        {dest.schedule === "ON_PIPELINE_COMPLETE" ? "Auto-Trigger" : "Manual"}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleDelete(dest.id)}
                      style={{
                        background: "transparent",
                        border: "none",
                        color: "var(--text-muted)",
                        cursor: "pointer",
                        padding: 4,
                        borderRadius: "4px",
                      }}
                      title="Hapus Destinasi"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>

                  {/* Destination Name */}
                  <h3
                    style={{
                      fontFamily: "var(--font-display)",
                      fontSize: 20,
                      fontWeight: 500,
                      color: "var(--text-primary)",
                      margin: "0 0 8px 0",
                    }}
                  >
                    {dest.name}
                  </h3>

                  {/* Source to Target Flow */}
                  <div
                    style={{
                      padding: "12px 14px",
                      borderRadius: "var(--radius-sm)",
                      background: "var(--bg-elevated)",
                      border: "1px solid var(--border-subtle)",
                      display: "flex",
                      alignItems: "center",
                      gap: 10,
                      fontSize: 13,
                      marginBottom: 16,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--gold-400)", fontWeight: 500 }}>
                      <Layers size={14} />
                      <span>
                        {dest.sourceLayer}.{dest.sourceTable}
                      </span>
                    </div>
                    <ArrowRight size={14} style={{ color: "var(--text-muted)" }} />
                    <div
                      style={{
                        flex: 1,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                        color: "var(--text-secondary)",
                        fontFamily: "monospace",
                        fontSize: 12,
                      }}
                      title={dest.targetUrl}
                    >
                      {dest.targetUrl}
                    </div>
                  </div>

                  {/* Last Sync Status */}
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 12 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <Clock size={13} style={{ color: "var(--text-muted)" }} />
                      <span style={{ color: "var(--text-muted)" }}>
                        {dest.lastSyncAt
                          ? `Sinkronisasi: ${new Date(dest.lastSyncAt).toLocaleString("id-ID")}`
                          : "Belum pernah disinkronkan"}
                      </span>
                    </div>

                    {dest.lastSyncStatus && (
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 4,
                          fontWeight: 500,
                          color: isSuccess ? "var(--sage-400)" : "var(--clay-400)",
                        }}
                      >
                        {isSuccess ? <CheckCircle2 size={13} /> : <XCircle size={13} />}
                        {isSuccess ? `${dest.lastSyncRows} baris` : "Gagal"}
                      </span>
                    )}
                  </div>

                  {isFailed && dest.errorMessage && (
                    <div
                      style={{
                        marginTop: 10,
                        padding: "8px 12px",
                        borderRadius: "var(--radius-sm)",
                        background: "var(--clay-dim)",
                        fontSize: 12,
                        color: "var(--clay-400)",
                      }}
                    >
                      {dest.errorMessage}
                    </div>
                  )}
                </div>

                {/* Bottom Action Buttons */}
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    paddingTop: 16,
                    borderTop: "1px solid var(--border-subtle)",
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedLogsDest(dest)}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                      background: "transparent",
                      border: "none",
                      color: "var(--text-secondary)",
                      fontSize: 13,
                      cursor: "pointer",
                      padding: "6px 10px",
                      borderRadius: "var(--radius-sm)",
                    }}
                  >
                    <History size={14} />
                    <span>Log Sinkronisasi ({dest.logs?.length || 0})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSync(dest)}
                    disabled={isSyncing}
                    className="btn-gold"
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      padding: "8px 16px",
                      fontSize: 13,
                      opacity: isSyncing ? 0.7 : 1,
                    }}
                  >
                    <RefreshCw size={13} className={isSyncing ? "animate-spin" : ""} />
                    <span>{isSyncing ? "Mengirim..." : "Sync Sekarang"}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ── Modal: Tambah Destinasi Baru ── */}
      {showModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(10, 10, 9, 0.82)",
            backdropFilter: "blur(6px)",
            zIndex: 100,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
          }}
          onClick={() => !submitting && setShowModal(false)}
        >
          <div
            className="card-glow"
            style={{
              width: "100%",
              maxWidth: 620,
              maxHeight: "90vh",
              overflowY: "auto",
              padding: 28,
              background: "var(--bg-surface)",
              border: "1px solid var(--border-default)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <Send size={20} style={{ color: "var(--gold-400)" }} />
                <h2 style={{ fontFamily: "var(--font-display)", fontSize: 22, fontWeight: 400, color: "var(--text-primary)", margin: 0 }}>
                  Destinasi Reverse ETL Baru
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                style={{ background: "transparent", border: "none", color: "var(--text-muted)", fontSize: 20, cursor: "pointer" }}
              >
                ×
              </button>
            </div>

            {formError && (
              <div
                style={{
                  padding: "10px 14px",
                  borderRadius: "var(--radius-sm)",
                  background: "var(--clay-dim)",
                  color: "var(--clay-400)",
                  fontSize: 13,
                  marginBottom: 16,
                }}
              >
                {formError}
              </div>
            )}

            <form onSubmit={handleCreate} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              {/* Nama Destinasi */}
              <div>
                <label style={{ display: "block", fontSize: 13, color: "var(--text-secondary)", marginBottom: 6, fontWeight: 500 }}>
                  Nama Destinasi *
                </label>
                <input
                  type="text"
                  placeholder="Contoh: Webhook CRM Hubspot / ERP Sales"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="input-field"
                  style={{ width: "100%" }}
                  required
                />
              </div>

              {/* Tipe & Jadwal */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label style={{ display: "block", fontSize: 13, color: "var(--text-secondary)", marginBottom: 6, fontWeight: 500 }}>
                    Tipe Destinasi
                  </label>
                  <select
                    value={formType}
                    onChange={(e) => setFormType(e.target.value)}
                    className="input-field"
                    style={{ width: "100%" }}
                  >
                    <option value="WEBHOOK">Webhook (REST POST)</option>
                    <option value="GOOGLE_SHEETS">Google Sheets (Web App)</option>
                    <option value="S3_PARQUET">Cloud Storage (S3 / Parquet)</option>
                  </select>
                </div>

                <div>
                  <label style={{ display: "block", fontSize: 13, color: "var(--text-secondary)", marginBottom: 6, fontWeight: 500 }}>
                    Mode Jadwal
                  </label>
                  <select
                    value={formSchedule}
                    onChange={(e) => setFormSchedule(e.target.value)}
                    className="input-field"
                    style={{ width: "100%" }}
                  >
                    <option value="MANUAL">Manual (On Demand)</option>
                    <option value="ON_PIPELINE_COMPLETE">Otomatis (Saat Pipeline Selesai)</option>
                  </select>
                </div>
              </div>

              {/* Sumber Tabel Lakehouse */}
              <div className="grid grid-cols-3 gap-4">
                <div>
                  <label style={{ display: "block", fontSize: 13, color: "var(--text-secondary)", marginBottom: 6, fontWeight: 500 }}>
                    Layer
                  </label>
                  <select
                    value={formLayer}
                    onChange={(e) => setFormLayer(e.target.value)}
                    className="input-field"
                    style={{ width: "100%" }}
                  >
                    <option value="GOLD">GOLD (Koleksi Analitik)</option>
                    <option value="SILVER">SILVER (Data Bersih)</option>
                    <option value="BRONZE">BRONZE (Raw Lake)</option>
                  </select>
                </div>

                <div className="col-span-2">
                  <label style={{ display: "block", fontSize: 13, color: "var(--text-secondary)", marginBottom: 6, fontWeight: 500 }}>
                    Pilih Tabel Lakehouse *
                  </label>
                  <select
                    value={formTable}
                    onChange={(e) => setFormTable(e.target.value)}
                    className="input-field"
                    style={{ width: "100%" }}
                    required
                  >
                    <option value="">-- Pilih Tabel --</option>
                    {lakehouseTables
                      .filter((t) => t.layer.toUpperCase() === formLayer.toUpperCase())
                      .map((t) => (
                        <option key={t.id} value={t.tableName}>
                          {t.displayName || t.tableName} ({t.rowsCount} baris)
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              {/* Target URL */}
              <div>
                <label style={{ display: "block", fontSize: 13, color: "var(--text-secondary)", marginBottom: 6, fontWeight: 500 }}>
                  Target Endpoint URL *
                </label>
                <input
                  type="url"
                  placeholder="https://webhook.site/... atau https://api.crm.com/v1/leads"
                  value={formUrl}
                  onChange={(e) => setFormUrl(e.target.value)}
                  className="input-field"
                  style={{ width: "100%", fontFamily: "monospace", fontSize: 13 }}
                  required
                />
              </div>

              {/* Custom Headers JSON */}
              <div>
                <label style={{ display: "block", fontSize: 13, color: "var(--text-secondary)", marginBottom: 6, fontWeight: 500 }}>
                  Custom HTTP Headers (JSON, opsional)
                </label>
                <textarea
                  value={formHeaders}
                  onChange={(e) => setFormHeaders(e.target.value)}
                  className="input-field"
                  rows={3}
                  style={{ width: "100%", fontFamily: "monospace", fontSize: 12 }}
                />
              </div>

              {/* Column Mapping JSON */}
              <div>
                <label style={{ display: "block", fontSize: 13, color: "var(--text-secondary)", marginBottom: 6, fontWeight: 500 }}>
                  Pemetaan Kolom / Mapping (JSON, opsional)
                </label>
                <textarea
                  value={formMapping}
                  onChange={(e) => setFormMapping(e.target.value)}
                  className="input-field"
                  rows={3}
                  style={{ width: "100%", fontFamily: "monospace", fontSize: 12 }}
                />
              </div>

              {/* Submit Buttons */}
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 12, marginTop: 8 }}>
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  disabled={submitting}
                  className="btn-ghost"
                  style={{ padding: "10px 18px", fontSize: 14 }}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="btn-gold"
                  style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 20px", fontSize: 14 }}
                >
                  {submitting ? (
                    <>
                      <RefreshCw size={15} className="animate-spin" />
                      <span>Menyimpan...</span>
                    </>
                  ) : (
                    <span>Simpan Destinasi</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Drawer / Modal: Log Sinkronisasi ── */}
      {selectedLogsDest && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(10, 10, 9, 0.82)",
            backdropFilter: "blur(6px)",
            zIndex: 100,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
          }}
          onClick={() => setSelectedLogsDest(null)}
        >
          <div
            className="card-glow"
            style={{
              width: "100%",
              maxWidth: 680,
              maxHeight: "85vh",
              overflowY: "auto",
              padding: 28,
              background: "var(--bg-surface)",
              border: "1px solid var(--border-default)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
              <div>
                <h3 style={{ fontFamily: "var(--font-display)", fontSize: 20, color: "var(--gold-400)", margin: "0 0 4px 0" }}>
                  Riwayat Sinkronisasi
                </h3>
                <p style={{ fontSize: 13, color: "var(--text-muted)", margin: 0 }}>
                  {selectedLogsDest.name} · {selectedLogsDest.sourceLayer}.{selectedLogsDest.sourceTable}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLogsDest(null)}
                style={{ background: "transparent", border: "none", color: "var(--text-muted)", fontSize: 20, cursor: "pointer" }}
              >
                ×
              </button>
            </div>

            {selectedLogsDest.logs && selectedLogsDest.logs.length > 0 ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {selectedLogsDest.logs.map((log) => {
                  const ok = log.status === "SUCCESS";
                  return (
                    <div
                      key={log.id}
                      style={{
                        padding: "14px 16px",
                        borderRadius: "var(--radius-sm)",
                        background: "var(--bg-elevated)",
                        border: "1px solid var(--border-subtle)",
                        fontSize: 13,
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 4,
                              fontWeight: 600,
                              color: ok ? "var(--sage-400)" : "var(--clay-400)",
                            }}
                          >
                            {ok ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
                            {log.status}
                          </span>
                          <span style={{ color: "var(--text-muted)" }}>·</span>
                          <span style={{ color: "var(--text-secondary)" }}>
                            HTTP {log.httpCode || "-"}
                          </span>
                          <span style={{ color: "var(--text-muted)" }}>·</span>
                          <span style={{ color: "var(--text-secondary)" }}>
                            {log.durationMs}ms
                          </span>
                        </div>
                        <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
                          {new Date(log.createdAt).toLocaleString("id-ID")}
                        </span>
                      </div>

                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", color: "var(--text-secondary)", fontSize: 12 }}>
                        <span>Baris terkirim: {log.rowsPushed} baris</span>
                        <span>Pemicu: {log.triggeredBy}</span>
                      </div>

                      {log.errorMessage && (
                        <div style={{ marginTop: 8, color: "var(--clay-400)", fontSize: 11, fontFamily: "monospace" }}>
                          Error: {log.errorMessage}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div style={{ padding: 32, textAlign: "center", color: "var(--text-muted)", fontSize: 14 }}>
                Belum ada rekaman log untuk destinasi ini.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
