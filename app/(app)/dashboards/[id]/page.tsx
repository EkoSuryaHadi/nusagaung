"use client";

import type { CSSProperties } from "react";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Pencil, Printer, Share2, Copy, Check, X, ExternalLink, Globe } from "lucide-react";
import { authFetch, clearAuth } from "@/lib/auth-client";
import { StudioHeaderBar } from "@/components/pipeline/StudioHeaderBar";
import { WidgetRenderer, type WidgetRenderConfig } from "@/components/dashboard/WidgetRenderer";

// ── Types ──
interface Widget {
  id: number;
  type: string;
  title: string;
  config: string;
  gridX: number;
  gridY: number;
  gridW: number;
  gridH: number;
}

interface Dashboard {
  id: number;
  name: string;
  description: string | null;
  widgets: Widget[];
  isPublic?: boolean;
  shareToken?: string | null;
}

interface WidgetBatchResult {
  rows: Record<string, unknown>[];
  error?: string;
}

// ── Helpers ──
function parseConfig(c: string): WidgetRenderConfig {
  try {
    const raw = JSON.parse(c) as WidgetRenderConfig;
    if (raw.dataSource && !raw.layer) {
      const [layer, ...rest] = raw.dataSource.split("/");
      raw.layer = (layer || "").toLowerCase();
      raw.table = rest.join("/") || "";
    }
    return raw;
  } catch {
    return {};
  }
}

// ── Sub-components ──

function LoadingSkeleton() {
  return (
    <div className="min-h-screen px-6 py-8" style={{ maxWidth: 1400, margin: "0 auto" }}>
      {/* Header skeleton */}
      <div style={{ marginBottom: 32 }}>
        <div className="skeleton" style={{ width: 120, height: 14, marginBottom: 16 }} />
        <div className="skeleton" style={{ width: 320, height: 36, marginBottom: 8 }} />
        <div className="skeleton" style={{ width: 200, height: 14 }} />
      </div>
      {/* Widget grid skeleton */}
      <div
        className="grid gap-4"
        style={{ gridTemplateColumns: "repeat(auto-fill, minmax(380px, 1fr))" }}
      >
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="card" style={{ padding: 24 }}>
            <div className="skeleton" style={{ width: "60%", height: 14, marginBottom: 20 }} />
            <div className="skeleton" style={{ width: "45%", height: 48, marginBottom: 12 }} />
            <div className="skeleton" style={{ width: "35%", height: 12 }} />
          </div>
        ))}
      </div>
    </div>
  );
}

function ErrorState({ message }: { message: string }) {
  return (
    <div className="min-h-screen flex items-center justify-center px-6">
      <div
        className="card"
        style={{
          maxWidth: 420,
          width: "100%",
          padding: "40px 32px",
          textAlign: "center",
          borderColor: "var(--clay-dim)",
          background: "var(--bg-surface)",
        }}
      >
        <p
          style={{
            fontFamily: "var(--font-display)",
            fontSize: 18,
            fontStyle: "italic",
            color: "var(--clay-400)",
            marginBottom: 8,
          }}
        >
          {message || "Not found"}
        </p>
        <p style={{ color: "var(--text-muted)", fontSize: 14, marginBottom: 20 }}>
          The dashboard you are looking for could not be loaded.
        </p>
        <Link href="/dashboards" className="btn btn-secondary">
          <ArrowLeft size={15} />
          Back to Dashboards
        </Link>
      </div>
    </div>
  );
}

// ── Page ──

export default function DashboardViewPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [widgetData, setWidgetData] = useState<Record<string, WidgetBatchResult>>({});
  const [loadingWidgets, setLoadingWidgets] = useState(false);

  // Share state
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [isShared, setIsShared] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function handleToggleShare() {
    if (!dashboard) return;
    setSharing(true);
    try {
      const res = await authFetch(`/api/dashboards/${dashboard.id}/share`, {
        method: "POST",
      });
      if (!res.ok) throw new Error("Gagal mengubah status berbagi dashboard");
      const data = await res.json();
      setIsShared(Boolean(data.shared));
      setShareUrl(data.shareUrl || null);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Gagal memperbarui status publik";
      alert(message);
    } finally {
      setSharing(false);
    }
  }

  function handleCopyShareUrl() {
    if (!shareUrl) return;
    const fullUrl = window.location.origin + shareUrl;
    navigator.clipboard.writeText(fullUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function loadWidgetData(d: Dashboard) {
    const dataWidgets = d.widgets.filter((w) => w.type !== "TEXT");
    if (dataWidgets.length === 0) return;

    setLoadingWidgets(true);
    try {
      const res = await authFetch(`/api/dashboards/${d.id}/data`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          widgets: dataWidgets.map((w) => ({
            id: w.id,
            type: w.type,
            config: parseConfig(w.config),
          })),
        }),
      });
      if (!res.ok) {
        let errMsg = `Gagal memuat data widget (HTTP ${res.status})`;
        try {
          const errBody = await res.json();
          if (errBody?.error) errMsg = String(errBody.error);
        } catch {
          // ignore JSON parse errors
        }
        const errorMap: Record<string, WidgetBatchResult> = {};
        for (const w of dataWidgets) {
          errorMap[String(w.id)] = { rows: [], error: errMsg };
        }
        setWidgetData(errorMap);
        return;
      }
      const payload = await res.json();
      setWidgetData(payload.results || {});
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : "Gagal memuat data widget";
      const errorMap: Record<string, WidgetBatchResult> = {};
      for (const w of dataWidgets) {
        errorMap[String(w.id)] = { rows: [], error: errMsg };
      }
      setWidgetData(errorMap);
    } finally {
      setLoadingWidgets(false);
    }
  }

  useEffect(() => {
    async function init() {
      try {
        const r = await authFetch("/api/dashboards/" + params.id);
        if (r.status === 401) {
          clearAuth();
          router.push("/login");
          return;
        }
        const d = await r.json();
        if (d && d.name) {
          setDashboard(d);
          setIsShared(Boolean(d.shareToken));
          if (d.shareToken) {
            setShareUrl(`/share/${d.shareToken}`);
          }
          setLoading(false);
          await loadWidgetData(d);
        } else {
          setError("Dashboard not found");
          setLoading(false);
        }
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : "Failed to load dashboard");
        setLoading(false);
      }
    }
    init();
  }, [params.id, router]);

  // ── Loading ──
  if (loading) return <LoadingSkeleton />;

  // ── Error ──
  if (error || !dashboard) return <ErrorState message={error || "Not found"} />;

  // ── Render ──
  return (
    <div className="min-h-screen bg-[#FAF8F5] flex flex-col page-enter">
      {/* ── Studio Top Toolbar ── */}
      <StudioHeaderBar
        backHref="/dashboards"
        backLabel="Dashboards"
        title={dashboard.name}
        subtitle={dashboard.description || undefined}
        actions={
          <>
            <Link
              href={`/dashboards/${dashboard.id}/print`}
              className="btn btn-secondary text-xs"
              title="Tampilan Cetak / Ekspor PDF"
              target="_blank"
            >
              <Printer size={14} className="text-[#8F5B14]" />
              Print / PDF
            </Link>

            <button
              type="button"
              onClick={() => setShareModalOpen(true)}
              className={`btn btn-secondary text-xs ${
                isShared ? "border-[#BCE3D6] bg-[#E6F2EE] text-[#0D5C46]" : ""
              }`}
            >
              <Share2 size={14} />
              {isShared ? "Bagikan (Aktif)" : "Bagikan"}
            </button>

            <Link
              href={`/dashboards/new?edit=${dashboard.id}`}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0D5C46] hover:bg-[#127358] text-white text-xs font-medium shadow-xs transition-colors"
            >
              <Pencil size={14} />
              Edit
            </Link>
          </>
        }
      />

      {/* ── 12-Column Layout-Fidelity Studio Canvas Widget Grid ── */}
      <style>{`
        .dashboard-fidelity-grid {
          display: grid;
          grid-template-columns: 1fr;
          gap: 16px;
        }
        @media (min-width: 1024px) {
          .dashboard-fidelity-grid {
            grid-template-columns: repeat(12, minmax(0, 1fr));
            grid-auto-rows: minmax(96px, auto);
          }
          .dashboard-fidelity-item {
            grid-column: var(--gx) / span var(--gw);
            grid-row: var(--gy) / span var(--gh);
          }
        }
      `}</style>

      <div className="flex-1 studio-canvas">
        <div className="stagger max-w-[1400px] mx-auto px-6 py-7 dashboard-fidelity-grid">
          {dashboard.widgets.map((w) => {
            const cfg = parseConfig(w.config);
            const live = widgetData[String(w.id)];
            const colStart = Math.max(1, Math.min(11, (w.gridX ?? 0) + 1));
            const colSpan = Math.max(2, Math.min(13 - colStart, w.gridW || 4));
            const rowStart = Math.max(1, (w.gridY ?? 0) + 1);
            const rowSpan = Math.max(2, w.gridH || 3);

            const gridStyle = {
              "--gx": String(colStart),
              "--gw": String(colSpan),
              "--gy": String(rowStart),
              "--gh": String(rowSpan),
            } as CSSProperties;

            return (
              <div key={w.id} className="dashboard-fidelity-item min-w-0" style={gridStyle}>
                <WidgetRenderer
                  type={w.type}
                  title={w.title}
                  config={cfg}
                  rows={live?.rows}
                  loading={w.type !== "TEXT" && loadingWidgets}
                  error={live?.error}
                  compact={false}
                />
              </div>
            );
          })}
        </div>
      </div>

      {/* ── Share Modal ── */}
      {shareModalOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 50,
            background: "var(--bg-overlay)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 20,
          }}
          onClick={() => setShareModalOpen(false)}
        >
          <div
            className="card-raised echo-ring"
            style={{
              maxWidth: 520,
              width: "100%",
              padding: "28px",
              background: "var(--bg-elevated)",
              position: "relative",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <div style={{ width: 34, height: 34, borderRadius: "var(--radius-sm)", background: "#E6F2EE", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <Globe size={18} style={{ color: "#0D5C46" }} />
                </div>
                <div>
                  <h3 style={{ fontFamily: "var(--font-display)", fontSize: 20, margin: 0, color: "var(--text-primary)", fontStyle: "italic" }}>
                    Bagikan Dashboard
                  </h3>
                  <p style={{ fontSize: 12, color: "var(--text-muted)", margin: 0 }}>
                    Kelola tautan publik hanya-baca (read-only)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShareModalOpen(false)}
                style={{ background: "transparent", border: "none", color: "var(--text-muted)", cursor: "pointer", padding: 4 }}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ padding: "16px 0", borderTop: "1px solid var(--border-subtle)", borderBottom: "1px solid var(--border-subtle)", margin: "16px 0", display: "flex", flexDirection: "column", gap: 16 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <div>
                  <p style={{ margin: 0, fontSize: 14, fontWeight: 500, color: "var(--text-primary)" }}>
                    Akses Publik Tanpa Login
                  </p>
                  <p style={{ margin: "2px 0 0 0", fontSize: 12, color: "var(--text-muted)" }}>
                    Siapapun yang memiliki tautan dapat melihat visualisasi dashboard ini.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={sharing}
                  onClick={handleToggleShare}
                  className={isShared ? "btn btn-secondary" : "btn btn-primary"}
                  style={{ fontSize: 12, padding: "6px 14px" }}
                >
                  {sharing ? "Memproses..." : isShared ? "Cabut Akses" : "Aktifkan"}
                </button>
              </div>

              {isShared && shareUrl && (
                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 500, textTransform: "uppercase", letterSpacing: "0.04em", color: "var(--text-muted)", marginBottom: 6 }}>
                    Tautan Publik
                  </label>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <input
                      type="text"
                      readOnly
                      value={typeof window !== "undefined" ? window.location.origin + shareUrl : shareUrl}
                      style={{
                        flex: 1,
                        padding: "8px 12px",
                        fontSize: 13,
                        borderRadius: "var(--radius-sm)",
                        background: "var(--bg-surface)",
                        border: "1px solid var(--border-default)",
                        color: "#0D5C46",
                        fontFamily: "var(--font-mono, monospace)",
                      }}
                    />
                    <button
                      type="button"
                      onClick={handleCopyShareUrl}
                      className="btn btn-secondary"
                      style={{ padding: "8px 14px", fontSize: 13, display: "inline-flex", alignItems: "center", gap: 6 }}
                    >
                      {copied ? <Check size={14} style={{ color: "var(--sage-400)" }} /> : <Copy size={14} />}
                      {copied ? "Tersalin!" : "Salin"}
                    </button>
                    <Link
                      href={shareUrl}
                      target="_blank"
                      className="btn btn-ghost"
                      style={{ padding: "8px 10px" }}
                      title="Buka tampilan publik"
                    >
                      <ExternalLink size={14} />
                    </Link>
                  </div>
                </div>
              )}
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <button
                type="button"
                onClick={() => setShareModalOpen(false)}
                className="btn btn-secondary"
                style={{ fontSize: 13, padding: "8px 18px" }}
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
