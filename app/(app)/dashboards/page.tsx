"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BarChart3, Pencil, Clock, Plus } from "lucide-react";
import DeleteButton from "./delete-button";
import { authFetch } from "@/lib/auth-client";
import CanMutate from "@/components/CanMutate";
import ErrorState from "@/components/ui/ErrorState";
import PageHeader from "@/components/ui/PageHeader";
import { timeAgo } from "@/lib/relative-time";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface Dashboard {
  isOwner?: boolean;
  id: number;
  name: string;
  description: string | null;
  updatedAt: string;
  widgets: { id: number }[];
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function DashboardsPage() {
  const router = useRouter();
  const [dashboards, setDashboards] = useState<Dashboard[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const handleDashboardDeleted = useCallback((id: number) => {
    setDashboards((prev) => prev.filter((d) => d.id !== id));
  }, []);

  const fetchDashboards = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await authFetch("/api/dashboards");
      if (res.status === 401) {
        router.push("/login");
        return;
      }
      if (!res.ok) throw new Error(`Failed to fetch dashboards (${res.status})`);
      const data = await res.json();
      setDashboards(data.dashboards ?? data ?? []);
    } catch (err: any) {
      setError(err.message || "Terjadi kesalahan");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    fetchDashboards();
  }, [fetchDashboards]);

  const header = (
    <PageHeader
      title="Dashboard"
      description={
        dashboards.length > 0
          ? `${dashboards.length} dashboard, terakhir diperbarui ${timeAgo(dashboards[0].updatedAt)}`
          : "Grafik, KPI, dan tabel dari data di lakehouse Anda."
      }
      actions={
        <CanMutate>
          <Link href="/dashboards/new" className="btn btn-primary">
            <Plus size={16} />
            Buat Dashboard
          </Link>
        </CanMutate>
      }
    />
  );
  const gridClass = "grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5";

  if (loading) {
    return (
      <div aria-busy="true">
        {header}
        <div className={gridClass}>
          {[1, 2, 3].map((i) => (
            <div key={i} className="skeleton" style={{ height: 168, borderRadius: 12 }} />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <>
        {header}
        <ErrorState title="Dashboard gagal dimuat" onRetry={fetchDashboards} />
      </>
    );
  }

  return (
    <>
      <style>{`
        .dash-action {
          display: flex;
          align-items: center;
          justify-content: center;
          width: 36px;
          height: 36px;
          border-radius: var(--radius-sm);
          background: transparent;
          border: 1px solid transparent;
          color: var(--text-muted);
          cursor: pointer;
          transition: color 160ms, background 160ms;
        }
        .dash-action:hover {
          color: var(--emerald-700);
          background: var(--emerald-tint);
        }
        .dash-action--danger:hover {
          color: var(--danger-700);
          background: var(--danger-tint);
        }
      `}</style>
      {header}
      {dashboards.length === 0 ? (
        <div className="empty-state">
          <h3>Belum ada dashboard</h3>
          <p className="relative m-0 max-w-sm text-sm text-(--text-secondary)">
            Pilih satu tabel, lalu GaungNusa menyusun grafik awalnya untuk Anda.
          </p>
          <CanMutate>
            <Link href="/dashboards/new" className="btn btn-primary relative">
              <Plus size={16} />
              Buat Dashboard Pertama
            </Link>
          </CanMutate>
        </div>
      ) : (
        <div className={gridClass}>
          {dashboards.map((dashboard) => (
            <article key={dashboard.id} className="card relative flex flex-col gap-3 p-5">
              <h2 className="m-0 text-lg font-medium leading-snug" style={{ fontFamily: "var(--font-display)" }}>
                {/* Tautan melebar ke seluruh kartu; tombol aksi berada di atasnya. */}
                <Link
                  href={`/dashboards/${dashboard.id}`}
                  style={{ color: "var(--text-primary)" }}
                  className="no-underline after:absolute after:inset-0 after:rounded-xl line-clamp-2"
                >
                  {dashboard.name}
                </Link>
              </h2>
              <p className="m-0 flex-1 text-sm text-(--text-secondary) line-clamp-2">
                {dashboard.description || "Tanpa deskripsi"}
              </p>
              <div className="flex items-center justify-between gap-3 pt-3 border-t border-(--border-subtle)">
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-(--text-muted)">
                  <span className="inline-flex items-center gap-1.5">
                    <BarChart3 size={14} aria-hidden="true" />
                    {dashboard.widgets.length} widget
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Clock size={13} aria-hidden="true" />
                    {timeAgo(dashboard.updatedAt)}
                  </span>
                </span>
                <span className="relative z-1 flex gap-1">
                  <CanMutate owner={dashboard.isOwner}>
                    <Link
                      href={`/dashboards/new?edit=${dashboard.id}`}
                      className="dash-action"
                      data-tooltip="Ubah"
                      aria-label={`Ubah dashboard ${dashboard.name}`}
                    >
                      <Pencil size={15} />
                    </Link>
                    <DeleteButton
                      dashboardId={dashboard.id}
                      dashboardName={dashboard.name}
                      onDeleted={handleDashboardDeleted}
                    />
                  </CanMutate>
                </span>
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
}
