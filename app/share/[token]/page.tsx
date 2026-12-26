"use client";

import type { CSSProperties } from "react";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Lock, ShieldCheck } from "lucide-react";
import { WidgetRenderer, type WidgetRenderConfig } from "@/components/dashboard/WidgetRenderer";

import type { TruncationInfo } from "@/lib/dashboard-query";

interface PublicWidgetData {
  id: number;
  type: string;
  title: string;
  gridX?: number;
  gridY?: number;
  gridW?: number;
  gridH?: number;
  cfg: WidgetRenderConfig;
  rows: Record<string, unknown>[];
  truncation?: TruncationInfo;
}

export default function PublicDashboardPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const [dashboard, setDashboard] = useState<{
    name: string;
    description?: string | null;
    widgets: PublicWidgetData[];
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    params.then(({ token }) => {
      fetch(`/api/public/dashboards/${token}`)
        .then((r) => r.json())
        .then((data) => {
          if (data.error) {
            setError(true);
            return;
          }
          setDashboard(data);
        })
        .catch(() => setError(true))
        .finally(() => setLoading(false));
    });
  }, [params]);

  if (loading) {
    return (
      <div
        className="min-h-screen flex items-center justify-center"
        style={{ background: "var(--bg-root)", color: "var(--text-secondary)" }}
      >
        <div style={{ textAlign: "center" }}>
          <div className="skeleton" style={{ width: 220, height: 28, margin: "0 auto 12px" }} />
          <div className="skeleton" style={{ width: 140, height: 16, margin: "0 auto" }} />
        </div>
      </div>
    );
  }

  if (error || !dashboard) {
    return (
      <div
        className="min-h-screen flex items-center justify-center px-6"
        style={{ background: "var(--bg-root)" }}
      >
        <div
          className="card"
          style={{
            maxWidth: 440,
            width: "100%",
            padding: "40px 32px",
            textAlign: "center",
            background: "#FFFFFF",
            borderColor: "var(--danger-border)",
          }}
        >
          <Lock size={36} style={{ color: "var(--danger-700)", margin: "0 auto 16px" }} />
          <h2
            style={{
              fontFamily: "var(--font-display)",
              fontSize: 22,
              color: "var(--danger-700)",
              margin: "0 0 8px 0",
              fontStyle: "italic",
            }}
          >
            Dashboard Tidak Tersedia
          </h2>
          <p
            style={{
              color: "var(--text-muted)",
              fontSize: 14,
              margin: "0 0 20px 0",
              lineHeight: 1.5,
            }}
          >
            Tautan publik ini tidak valid atau akses berbagi telah dicabut oleh pemilik dashboard.
          </p>
          <Link href="/" className="btn btn-secondary" style={{ fontSize: 13 }}>
            Kembali ke Beranda
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div
      className="min-h-screen flex flex-col page-enter"
      style={{
        background: "var(--bg-root)",
        color: "var(--text-primary)",
        fontFamily: "var(--font-body)",
      }}
    >
      {/* ── Sticky Public Header ── */}
      <header
        style={{
          position: "sticky",
          top: 0,
          zIndex: 40,
          borderBottom: "1px solid var(--border-subtle)",
          background: "rgba(250, 248, 245, 0.94)",
          backdropFilter: "blur(12px)",
          padding: "16px 24px",
        }}
      >
        <div
          style={{
            maxWidth: 1400,
            margin: "0 auto",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
            flexWrap: "wrap",
          }}
        >
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-(--emerald-700) bg-(--emerald-tint) border border-(--emerald-border) rounded-full px-2.5 py-0.5 mb-1">
              <ShieldCheck size={12} />
              <span>Tampilan publik GaungNusa, data pribadi disamarkan</span>
            </div>
            <h1
              style={{
                fontFamily: "var(--font-display)",
                fontSize: 24,
                fontWeight: 500,
                margin: 0,
                color: "var(--text-primary)",
              }}
            >
              {dashboard.name}
            </h1>
            {dashboard.description && (
              <p className="text-xs text-(--text-muted) m-0 mt-0.5">{dashboard.description}</p>
            )}
          </div>
          <span className="text-xs text-(--text-muted)">
            {dashboard.widgets.length} widget
          </span>
        </div>
      </header>

      {/* ── 12-Column Layout-Fidelity Grid (100% Parity with Viewer & Builder) ── */}
      <style>{`
        .public-fidelity-grid {
          display: grid;
          grid-template-columns: 1fr;
          gap: 16px;
        }
        @media (min-width: 1024px) {
          .public-fidelity-grid {
            grid-template-columns: repeat(12, minmax(0, 1fr));
            grid-auto-rows: minmax(96px, auto);
          }
          .public-fidelity-item {
            grid-column: var(--gx) / span var(--gw);
            grid-row: var(--gy) / span var(--gh);
          }
        }
      `}</style>

      <main className="flex-1 studio-canvas">
        <div className="max-w-[1400px] mx-auto px-6 py-7 public-fidelity-grid">
          {dashboard.widgets.map((w) => {
            const colStart = Math.max(1, Math.min(11, (w.gridX ?? 0) + 1));
            const colSpan = Math.max(2, Math.min(13 - colStart, w.gridW || 4));
            const rowStart = Math.max(1, (w.gridY ?? 0) + 1);
            const rowSpan = Math.max(2, w.gridH || 3);

            const gridStyle = {
              "--gx": String(colStart),
              "--gw": String(colSpan),
              "--gy": String(rowStart),
              "--gh": String(rowSpan),
              minHeight: Math.max(rowSpan * 96, 200),
            } as CSSProperties;

            return (
              <div
                key={w.id}
                className="public-fidelity-item bg-white border border-(--border-subtle) rounded-xl shadow-xs flex flex-col overflow-hidden"
                style={gridStyle}
              >
                <div className="px-4 py-3 border-b border-(--border-subtle) flex items-center justify-between gap-2 bg-white shrink-0">
                  <h3 className="text-sm font-medium text-(--text-primary) m-0 truncate">
                    {w.title}
                  </h3>
                  <span className="text-xs font-medium uppercase tracking-wider px-2 py-0.5 rounded-full bg-(--bg-sidebar) text-(--text-muted) shrink-0">
                    {w.type}
                  </span>
                </div>
                <div className="flex-1 min-h-0 flex flex-col">
                  <WidgetRenderer
                    type={w.type}
                    title={w.title}
                    config={w.cfg || {}}
                    rows={w.rows || []}
                    truncation={w.truncation}
                    showExportCsv={w.type !== "TEXT" && w.type !== "KPI"}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </main>
    </div>
  );
}
