"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Pencil, FileSpreadsheet, Rows3, Columns3, Clock, HardDrive, RefreshCw } from "lucide-react";
import DeleteSourceButton from "../delete-button";
import CanMutate from "@/components/CanMutate";
import SourceSchedule, { type SourceScheduleInfo } from "@/components/SourceSchedule";

interface DataSource {
  isOwner?: boolean;
  id: number;
  name: string;
  type: string;
  status: string;
  fileName: string | null;
  fileSize: number | null;
  rowsCount: number | null;
  columnsCount: number | null;
  lastSyncAt: string | null;
  createdAt: string;
  schedule?: SourceScheduleInfo | null;
}

interface PreviewData {
  columns: string[];
  rows: Record<string, unknown>[];
  totalRows: number;
  error?: string;
}

export default function SourceDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [source, setSource] = useState<DataSource | null>(null);
  const [preview, setPreview] = useState<PreviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);

  const handleSyncNow = async () => {
    if (!source) return;
    setSyncing(true);
    setSyncMsg(null);
    try {
      const res = await fetch(`/api/sources/${source.id}/sync`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal menyinkronkan database");
      setSource((prev) =>
        prev
          ? {
              ...prev,
              rowsCount: data.rowsCount ?? prev.rowsCount,
              columnsCount: data.columnsCount ?? prev.columnsCount,
              lastSyncAt: data.lastSyncAt || new Date().toISOString(),
              status: "ACTIVE",
            }
          : prev
      );
      setSyncMsg(
        data.silverError
          ? `Data masuk ke bronze.${data.bronzeTable}, tetapi gagal dibersihkan: ${data.silverError}`
          : `Sync berhasil: ${(data.newRows ?? 0).toLocaleString("id-ID")} baris diambil, total ${(data.rowsCount ?? 0).toLocaleString("id-ID")} baris di bronze.${data.bronzeTable}` +
            (data.rejectedRows ? ` (${data.rejectedRows.toLocaleString("id-ID")} baris rusak masuk karantina)` : "")
      );
    } catch (e: any) {
      setSyncMsg(`Sync gagal: ${e.message}`);
    } finally {
      setSyncing(false);
    }
  };

  useEffect(() => {
    async function load() {
      try {
        const res = await fetch(`/api/sources/${params.id}`);
        if (res.status === 401) {
          router.push("/login");
          return;
        }
        if (!res.ok) throw new Error(`Source fetch failed: ${res.status}`);
        const data = await res.json();
        setSource(data);
        if (data.preview) {
          setPreview({ columns: data.preview.columns, rows: data.preview.rows, totalRows: data.rowsCount || 0 });
        } else {
          setPreview({ columns: [], rows: [], totalRows: 0, error: "Pratinjau tidak tersedia" });
        }
      } catch (e: any) {
        setError(e.message);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [params.id, router]);

  // ── Loading skeleton ──
  if (loading)
    return (
      <div style={{ maxWidth: 1400, margin: "0 auto", padding: "32px 24px" }}>
        <div style={{ marginBottom: 32 }}>
          <div className="skeleton" style={{ width: 100, height: 12, marginBottom: 16 }} />
          <div className="skeleton" style={{ width: 340, height: 36, marginBottom: 8 }} />
          <div className="skeleton" style={{ width: 180, height: 12 }} />
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 16, marginBottom: 24 }}>
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="bg-white border border-(--border-subtle) rounded-xl" style={{ padding: "20px 24px" }}>
              <div className="skeleton" style={{ width: 48, height: 10, marginBottom: 10 }} />
              <div className="skeleton" style={{ width: "60%", height: 24 }} />
            </div>
          ))}
        </div>
        <div className="bg-white border border-(--border-subtle) rounded-xl" style={{ padding: 24 }}>
          <div className="skeleton" style={{ width: 140, height: 16, marginBottom: 16 }} />
          <div className="skeleton" style={{ width: "100%", height: 320, borderRadius: 6 }} />
        </div>
      </div>
    );

  // ── Error state ──
  if (error || !source)
    return (
      <div style={{ minHeight: "60vh", display: "flex", alignItems: "center", justifyContent: "center", padding: "0 24px" }}>
        <div
          className="bg-white border rounded-xl"
          style={{
            maxWidth: 420,
            width: "100%",
            padding: "40px 32px",
            textAlign: "center",
            borderColor: "var(--danger-border)",
            background: "#FFFFFF",
          }}
        >
          <p
            style={{
              fontFamily: "var(--font-display)",
              fontSize: 20,
              fontWeight: 500,
              color: "var(--danger-700)",
              marginBottom: 8,
            }}
          >
            {error || "Sumber tidak ditemukan"}
          </p>
          <p style={{ color: "var(--text-muted)", fontSize: 14, marginBottom: 20 }}>
            Sumber yang Anda cari tidak dapat dimuat.
          </p>
          <Link href="/sources" className="btn btn-secondary">
            <ArrowLeft size={15} />
            Kembali ke Sumber Data
          </Link>
        </div>
      </div>
    );

  return (
    <div className="page-enter" style={{ maxWidth: 1400, margin: "0 auto", padding: "24px 16px" }}>
      {/* ═══ Header ═══ */}
      <div
        className="stagger"
        style={{
          display: "flex",
          alignItems: "flex-start",
          justifyContent: "space-between",
          marginBottom: 28,
          flexWrap: "wrap",
          gap: 20,
        }}
      >
        <div>
          {/* Breadcrumb */}
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
            <Link
              href="/sources"
              style={{
                fontSize: 13,
                color: "var(--text-muted)",
                textDecoration: "none",
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                transition: "color 180ms",
              }}
              onMouseEnter={(e) => (e.currentTarget.style.color = "var(--emerald-700)")}
              onMouseLeave={(e) => (e.currentTarget.style.color = "var(--text-muted)")}
            >
              <ArrowLeft size={14} />
              Sumber Data
            </Link>
            <span style={{ color: "var(--border-strong)", fontSize: 13 }}>/</span>
            <span
              style={{
                fontSize: 13,
                color: "var(--text-secondary)",
                fontWeight: 500,
                maxWidth: 280,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {source.name}
            </span>
          </div>

          {/* Source name */}
          <h1
            style={{
              fontFamily: "var(--font-display)",
              fontSize: "clamp(26px, 3vw, 34px)",
              fontWeight: 500,
              color: "var(--text-primary)",
              margin: 0,
              lineHeight: 1.2,
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {source.name}
          </h1>

          {/* Subtitle */}
          <p style={{ color: "var(--text-secondary)", fontSize: 13, marginTop: 6, marginBottom: 0 }}>
            {source.fileName && <span>{source.fileName} · </span>}
            <span style={{ fontFamily: "var(--font-mono)", fontWeight: 500 }}>{source.type}</span> · {source.status}
          </p>
        </div>

        {/* Actions */}
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          {source.schedule && (
            <CanMutate owner={source.isOwner}><button
              type="button"
              onClick={handleSyncNow}
              disabled={syncing}
              className="btn btn-secondary"
              style={{ borderColor: "var(--emerald-border)", color: "var(--emerald-700)", background: "var(--emerald-tint)" }}
            >
              <RefreshCw size={15} className={syncing ? "animate-spin" : ""} />
              {syncing ? "Menyinkronkan…" : "Sinkronkan Sekarang"}
            </button></CanMutate>
          )}
          <CanMutate><Link
            href={`/pipelines/new?sourceId=${source.id}&sourceName=${encodeURIComponent(source.name)}`}
            className="btn btn-primary"
          >
            <FileSpreadsheet size={15} />
            Buat Pipeline
          </Link></CanMutate>
          <CanMutate owner={source.isOwner}><Link href={`/sources/${source.id}/edit`} className="btn btn-secondary">
            <Pencil size={15} />
            Ubah
          </Link></CanMutate>
          <CanMutate owner={source.isOwner}><DeleteSourceButton
            sourceId={source.id}
            sourceName={source.name}
            onDeleted={() => router.push("/sources")}
          /></CanMutate>
        </div>
      </div>

      {syncMsg && (
        <div
          className="rounded-xl border px-4 py-2.5 text-xs mb-4"
          style={{
            background: syncMsg.startsWith("Sync gagal") ? "var(--danger-tint)" : "var(--emerald-tint)",
            borderColor: syncMsg.startsWith("Sync gagal") ? "var(--danger-border)" : "var(--emerald-border)",
            color: syncMsg.startsWith("Sync gagal") ? "var(--danger-700)" : "var(--emerald-700)",
          }}
        >
          {syncMsg}
        </div>
      )}

      {/* ═══ Source Info Card ═══ */}
      <div
        className="bg-white border border-(--border-subtle) rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 overflow-hidden mb-6"
      >
        {/* Type badge */}
        <div className="p-6 border-b sm:border-b-0 sm:border-r border-(--border-subtle)">
          <p
            style={{
              fontSize: 12,
              fontWeight: 600,
              letterSpacing: "0.04em",
              textTransform: "uppercase",
              color: "var(--text-muted)",
              marginBottom: 10,
            }}
          >
            Tipe
          </p>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <FileSpreadsheet size={18} style={{ color: "var(--gold-700)", flexShrink: 0 }} />
            <span style={{ fontSize: 16, fontWeight: 600, color: "var(--text-primary)" }}>{source.type}</span>
          </div>
        </div>

        {/* Row count */}
        <div className="p-6 border-b sm:border-b-0 lg:border-r border-(--border-subtle)">
          <p
            style={{
              fontSize: 12,
              fontWeight: 600,
              letterSpacing: "0.04em",
              textTransform: "uppercase",
              color: "var(--text-muted)",
              marginBottom: 10,
            }}
          >
            Baris
          </p>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Rows3 size={18} style={{ color: "var(--emerald-700)", flexShrink: 0 }} />
            <span
              style={{
                fontFamily: "var(--font-display)",
                fontSize: 24,
                fontWeight: 500,
                color: "var(--text-primary)",
              }}
            >
              {source.rowsCount?.toLocaleString("id-ID") ?? "—"}
            </span>
          </div>
        </div>

        {/* Column count */}
        <div className="p-6 border-b sm:border-b-0 sm:border-r border-(--border-subtle)">
          <p
            style={{
              fontSize: 12,
              fontWeight: 600,
              letterSpacing: "0.04em",
              textTransform: "uppercase",
              color: "var(--text-muted)",
              marginBottom: 10,
            }}
          >
            Kolom
          </p>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Columns3 size={18} style={{ color: "var(--emerald-700)", flexShrink: 0 }} />
            <span
              style={{
                fontFamily: "var(--font-display)",
                fontSize: 24,
                fontWeight: 500,
                color: "var(--text-primary)",
              }}
            >
              {source.columnsCount ?? "—"}
            </span>
          </div>
        </div>

        {/* Size + Created */}
        <div className="p-6">
          <p
            style={{
              fontSize: 12,
              fontWeight: 600,
              letterSpacing: "0.04em",
              textTransform: "uppercase",
              color: "var(--text-muted)",
              marginBottom: 10,
            }}
          >
            Ukuran &amp; Dibuat
          </p>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
            <HardDrive size={15} style={{ color: "var(--text-muted)", flexShrink: 0 }} />
            <span style={{ fontSize: 14, fontWeight: 500, color: "var(--text-primary)" }}>{formatBytes(source.fileSize)}</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Clock size={15} style={{ color: "var(--text-muted)", flexShrink: 0 }} />
            <span style={{ fontSize: 13, color: "var(--text-secondary)" }}>
              {new Date(source.createdAt).toLocaleDateString("id-ID")}
            </span>
          </div>
        </div>
      </div>

      {source.schedule && (
        <SourceSchedule sourceId={source.id} type={source.type} isOwner={source.isOwner} schedule={source.schedule} />
      )}

      {/* ═══ Data Preview ═══ */}
      <div className="bg-white border border-(--border-subtle) rounded-xl" style={{ padding: "24px 28px" }}>
        {/* Preview header */}
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", marginBottom: 16 }}>
          <h2
            style={{
              fontFamily: "var(--font-display)",
              fontSize: 20,
              fontWeight: 500,
              color: "var(--text-primary)",
              margin: 0,
            }}
          >
            Pratinjau Data
          </h2>
          {preview?.totalRows != null && (
            <p style={{ fontSize: 12, color: "var(--text-muted)", margin: 0 }}>
              Menampilkan pertama {Math.min(preview.rows.length, 100)} dari {preview.totalRows.toLocaleString("id-ID")} baris
            </p>
          )}
        </div>

        {/* Error */}
        {preview?.error ? (
          <div
            style={{
              padding: "16px 20px",
              borderRadius: "var(--radius-md)",
              background: "var(--bronze-tint)",
              border: "1px solid var(--bronze-border)",
              color: "var(--bronze-700)",
              fontSize: 13,
            }}
          >
            {preview.error}
          </div>
        ) : preview && preview.columns.length > 0 ? (
          <div
            style={{
              overflow: "auto",
              maxHeight: 600,
              borderRadius: "var(--radius-md)",
              border: "1px solid var(--border-subtle)",
            }}
          >
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
              <thead>
                <tr style={{ position: "sticky", top: 0, zIndex: 10 }}>
                  <th
                    style={{
                      padding: "10px 12px",
                      background: "var(--bg-sidebar)",
                      color: "var(--text-secondary)",
                      fontWeight: 600,
                      fontSize: 12,
                      textTransform: "uppercase",
                      letterSpacing: "0.04em",
                      textAlign: "left",
                      borderBottom: "1px solid var(--border-subtle)",
                      borderRight: "1px solid var(--border-subtle)",
                      width: 48,
                    }}
                  >
                    #
                  </th>
                  {preview.columns.map((col) => (
                    <th
                      key={col}
                      style={{
                        padding: "10px 12px",
                        background: "var(--bg-sidebar)",
                        color: "var(--text-secondary)",
                        fontWeight: 600,
                        fontSize: 12,
                        textTransform: "uppercase",
                        letterSpacing: "0.04em",
                        textAlign: "left",
                        borderBottom: "1px solid var(--border-subtle)",
                        borderRight: "1px solid var(--border-subtle)",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {preview.rows.map((row, i) => (
                  <tr
                    key={i}
                    style={{
                      background: i % 2 === 0 ? "#FFFFFF" : "var(--bg-root)",
                      transition: "background 120ms",
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = "var(--emerald-tint)")}
                    onMouseLeave={(e) =>
                      (e.currentTarget.style.background = i % 2 === 0 ? "#FFFFFF" : "var(--bg-root)")
                    }
                  >
                    <td
                      style={{
                        padding: "7px 12px",
                        color: "var(--text-muted)",
                        borderBottom: "1px solid var(--border-subtle)",
                        borderRight: "1px solid var(--border-subtle)",
                        fontSize: 12,
                        fontFamily: "var(--font-mono)",
                      }}
                    >
                      {i + 1}
                    </td>
                    {preview.columns.map((col) => {
                      const val = row[col];
                      return (
                        <td
                          key={col}
                          style={{
                            padding: "7px 12px",
                            color: val == null ? "var(--text-muted)" : "var(--text-primary)",
                            fontStyle: val == null ? "italic" : undefined,
                            borderBottom: "1px solid var(--border-subtle)",
                            borderRight: "1px solid var(--border-subtle)",
                            maxWidth: 250,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {val == null ? "null" : String(val)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p style={{ fontSize: 13, color: "var(--text-muted)", fontStyle: "italic" }}>
            No preview data available for this source.
          </p>
        )}
      </div>
    </div>
  );
}

function formatBytes(bytes: number | null): string {
  if (bytes == null) return "—";
  const units = ["B", "KB", "MB", "GB"];
  let i = 0;
  let size = bytes;
  while (size >= 1024 && i < units.length - 1) {
    size /= 1024;
    i++;
  }
  return `${size.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}
