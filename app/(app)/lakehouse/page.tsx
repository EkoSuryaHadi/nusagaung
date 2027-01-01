"use client";

import React, { useEffect, useState, useCallback, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Tabs,
  Table,
  Tag,
  Button,
  Input,
  Space,
  Card,
  Modal,
  Progress,
  Badge,
  Checkbox,
  Select,
  Alert,
  Spin,
  message,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { authFetch } from "@/lib/auth-client";
import { useIsMobile } from "@/hooks/useIsMobile";
import { MEDALLION_BADGE_STYLES } from "@/lib/antd-theme";
import DataQualityBadge from "@/components/DataQualityBadge";
import LakehouseDeleteButton from "./delete-button";
import CanMutate from "@/components/CanMutate";
import ErrorState from "@/components/ui/ErrorState";
import PageHeader from "@/components/ui/PageHeader";
import { Database as DatabaseIcon, LayoutGrid, RotateCw, Search as SearchIcon, Eye as EyeIcon, ShieldCheck, Zap as ZapIcon, Trophy, ArrowUp, ScanLine, BarChart3 } from "lucide-react";

type Layer = "bronze" | "silver" | "gold";

interface LakehouseTableSummary {
  id: number;
  tableName: string;
  displayName: string;
  description: string | null;
  rowsCount: number;
  sizeBytes: number;
  columnsCount: number;
  qualityScore?: number | null;
  qualityDetails?: string | null;
  createdAt: string;
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  const size = (bytes / Math.pow(1024, i)).toFixed(i > 0 ? 1 : 0);
  return `${size} ${units[i]}`;
}

function formatNumber(n: number): string {
  return n ? n.toLocaleString("id-ID") : "0";
}

export default function LakehousePage() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<Layer>("bronze");
  const [tables, setTables] = useState<LakehouseTableSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [creatingDashFor, setCreatingDashFor] = useState<string | null>(null);
  const isMobile = useIsMobile("(max-width: 767px)");

  const handleQuickDashboard = async (record: LakehouseTableSummary) => {
    const key = `${activeTab}/${record.tableName}`;
    if (creatingDashFor) return;
    setCreatingDashFor(key);
    try {
      const res = await authFetch("/api/dashboards/auto", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dataSource: key,
          name: record.displayName || record.tableName,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.id) {
        throw new Error(data?.message || data?.error || "Dashboard otomatis gagal dibuat");
      }
      router.push(`/dashboards/${data.id}`);
    } catch (err: unknown) {
      message.error(err instanceof Error ? err.message : "Dashboard otomatis gagal dibuat");
      setCreatingDashFor(null);
    }
  };
  const [searchQuery, setSearchQuery] = useState("");
  // Kosong berarti belum diketahui, bukan nol.
  const [layerCounts, setLayerCounts] = useState<Partial<Record<Layer, number>>>({});
  const [selectedQualityTable, setSelectedQualityTable] = useState<LakehouseTableSummary | null>(null);
  const [rescanning, setRescanning] = useState(false);

  // Promote Bronze -> Silver state
  const [promoteTable, setPromoteTable] = useState<LakehouseTableSummary | null>(null);
  const [promoteTarget, setPromoteTarget] = useState("");
  const [promoteMode, setPromoteMode] = useState<"clean_and_split" | "strict">("clean_and_split");
  const [promoteRules, setPromoteRules] = useState({
    deduplicate: true,
    dropNullKeys: true,
    filterOutliers: true,
    filterInvalidTimestamps: true,
  });
  const [promotePreview, setPromotePreview] = useState<any>(null);
  const [promotePreviewLoading, setPromotePreviewLoading] = useState(false);
  const [promoting, setPromoting] = useState(false);

  // Quarantine (DLQ) viewer state
  const [showQuarantine, setShowQuarantine] = useState(false);
  const [quarantineRows, setQuarantineRows] = useState<
    Array<{
      id: number;
      source_table: string | null;
      quarantine_reason: string | null;
      raw_payload: Record<string, unknown> | null;
      created_at: string;
    }>
  >([]);
  const [quarantineTotal, setQuarantineTotal] = useState(0);
  const [quarantineTables, setQuarantineTables] = useState<string[]>([]);
  const [quarantineFilter, setQuarantineFilter] = useState<string>("");
  const [quarantineLoading, setQuarantineLoading] = useState(false);

  const fetchQuarantine = useCallback(async (sourceTableFilter = "") => {
    setQuarantineLoading(true);
    try {
      const qs = sourceTableFilter
        ? `?sourceTable=${encodeURIComponent(sourceTableFilter)}&limit=100`
        : `?limit=100`;
      const res = await authFetch(`/api/lakehouse/quarantine${qs}`);
      if (!res.ok) throw new Error("Gagal memuat baris karantina");
      const data = await res.json();
      setQuarantineRows(data.rows || []);
      setQuarantineTotal(Number(data.total ?? 0));
      setQuarantineTables(data.sourceTables || []);
    } catch (err: any) {
      message.error(err.message || "Gagal memuat baris karantina");
    } finally {
      setQuarantineLoading(false);
    }
  }, []);

  // "Lihat barisnya" on the upload result opens the separated rows of that file.
  useEffect(() => {
    const table = new URLSearchParams(window.location.search).get("karantina");
    if (!table) return;
    setQuarantineFilter(table);
    setShowQuarantine(true);
  }, []);

  useEffect(() => {
    if (showQuarantine) {
      fetchQuarantine(quarantineFilter);
    }
  }, [showQuarantine, quarantineFilter, fetchQuarantine]);

  const fetchTables = useCallback(async (layer: Layer) => {
    setLoading(true);
    try {
      const res = await authFetch(`/api/lakehouse/${layer}`);
      if (!res.ok) throw new Error("Gagal memuat tabel");
      const data = await res.json();
      setTables(data.tables || []);
      setLoadError(null);
      setLayerCounts((prev) => ({
        ...prev,
        [layer]: (data.tables || []).length,
      }));
    } catch (err: any) {
      setLoadError(err.message || "Gagal mengambil daftar tabel");
      setTables([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTables(activeTab);
  }, [activeTab, fetchTables]);

  // Kartu di Beranda membuka layer tertentu lewat ?layer=
  useEffect(() => {
    const layer = new URLSearchParams(window.location.search).get("layer");
    if (layer === "silver" || layer === "gold") setActiveTab(layer);
  }, []);

  // Fetch counts for all layers on mount
  useEffect(() => {
    const fetchAllCounts = async () => {
      const layers: Layer[] = ["bronze", "silver", "gold"];
      const counts: Partial<Record<Layer, number>> = {};
      for (const l of layers) {
        try {
          const res = await authFetch(`/api/lakehouse/${l}`);
          if (res.ok) {
            const data = await res.json();
            counts[l] = (data.tables || []).length;
          }
        } catch {}
      }
      setLayerCounts(counts);
    };
    fetchAllCounts();
  }, []);

  const handleTableDeleted = useCallback(
    (tableName: string) => {
      setTables((prev) => prev.filter((t) => t.tableName !== tableName));
      setLayerCounts((prev) => ({
        ...prev,
        [activeTab]: Math.max(0, (prev[activeTab] ?? 1) - 1),
      }));
      message.success(`Tabel ${tableName} dihapus`);
    },
    [activeTab]
  );

  const handleRescanQuality = useCallback(
    async (record: LakehouseTableSummary) => {
      setRescanning(true);
      try {
        const res = await authFetch(`/api/lakehouse/${activeTab}/${record.tableName}/profile`, {
          method: "POST",
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Gagal memindai kualitas data");
        const updatedDetails = JSON.stringify(data.report);
        const updatedScore = data.report?.score ?? record.qualityScore;
        setTables((prev) =>
          prev.map((t) =>
            t.tableName === record.tableName
              ? { ...t, qualityScore: updatedScore, qualityDetails: updatedDetails }
              : t
          )
        );
        setSelectedQualityTable((prev) =>
          prev && prev.tableName === record.tableName
            ? { ...prev, qualityScore: updatedScore, qualityDetails: updatedDetails }
            : prev
        );
        message.success(`Audit kualitas selesai: ${Number(updatedScore).toFixed(1)}%`);
      } catch (err: any) {
        message.error(err.message || "Gagal memindai kualitas");
      } finally {
        setRescanning(false);
      }
    },
    [activeTab]
  );

  const runPromotePreview = useCallback(
    async (
      tableName: string,
      mode: "clean_and_split" | "strict",
      rules: typeof promoteRules,
      target?: string
    ) => {
      setPromotePreviewLoading(true);
      try {
        const res = await authFetch(`/api/lakehouse/bronze/${tableName}/promote`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            targetTable: target || undefined,
            mode,
            ...rules,
            dryRun: true,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Gagal simulasi promosi");
        setPromotePreview(data);
        if (!target && data.targetTable) setPromoteTarget(data.targetTable);
      } catch (err: any) {
        message.error(err.message || "Gagal simulasi promosi ke Silver");
      } finally {
        setPromotePreviewLoading(false);
      }
    },
    []
  );

  const openPromoteModal = useCallback(
    (record: LakehouseTableSummary) => {
      setPromoteTable(record);
      setPromoteTarget("");
      setPromoteMode("clean_and_split");
      const defaultRules = {
        deduplicate: true,
        dropNullKeys: true,
        filterOutliers: true,
        filterInvalidTimestamps: true,
      };
      setPromoteRules(defaultRules);
      setPromotePreview(null);
      runPromotePreview(record.tableName, "clean_and_split", defaultRules);
    },
    [runPromotePreview]
  );

  const handleExecutePromote = useCallback(async () => {
    if (!promoteTable) return;
    setPromoting(true);
    try {
      const res = await authFetch(`/api/lakehouse/bronze/${promoteTable.tableName}/promote`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetTable: promoteTarget.trim() || undefined,
          mode: promoteMode,
          ...promoteRules,
          dryRun: false,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal promosi ke Silver");
      if (!data.promoted && data.blockedReason) {
        message.warning(data.blockedReason);
        return;
      }
      message.success(
        `Berhasil dipromosikan ke silver.${data.targetTable}: ${formatNumber(
          data.cleanRowsCount
        )} baris bersih${
          data.quarantinedRowsCount > 0
            ? `, ${formatNumber(data.quarantinedRowsCount)} baris dikarantina`
            : ""
        }`
      );
      setPromoteTable(null);
      setPromotePreview(null);
      setActiveTab("silver");
      fetchTables("silver");
    } catch (err: any) {
      message.error(err.message || "Gagal mempromosikan ke Silver");
    } finally {
      setPromoting(false);
    }
  }, [promoteTable, promoteTarget, promoteMode, promoteRules, fetchTables]);

  const filteredTables = useMemo(() => {
    return tables.filter(
      (t) =>
        t.displayName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        t.tableName.toLowerCase().includes(searchQuery.toLowerCase())
    );
  }, [tables, searchQuery]);

  const columns: ColumnsType<LakehouseTableSummary> = [
    {
      title: "Nama Tabel",
      dataIndex: "displayName",
      key: "displayName",
      sorter: (a, b) => a.displayName.localeCompare(b.displayName),
      render: (name: string, record) => (
        <div>
          <Link
            href={`/lakehouse/${activeTab}/${record.tableName}`}
            style={{ fontWeight: 600, color: "var(--emerald-700)", textDecoration: "none", fontSize: 14 }}
          >
            {name}
          </Link>
          <div style={{ color: "var(--text-muted)", fontSize: 12, fontFamily: "var(--font-mono)" }}>
            {record.tableName}
          </div>
        </div>
      ),
    },
    {
      title: "Baris",
      align: "right",
      responsive: ["md"],
      dataIndex: "rowsCount",
      key: "rowsCount",
      width: 140,
      sorter: (a, b) => a.rowsCount - b.rowsCount,
      render: (rows: number) => (
        <span style={{ fontFamily: "var(--font-mono)", color: "var(--text-primary)" }}>
          {formatNumber(rows)}
        </span>
      ),
    },
    {
      title: "Kolom",
      align: "right",
      responsive: ["lg"],
      dataIndex: "columnsCount",
      key: "columnsCount",
      width: 130,
      render: (cols: number) => (
        <span style={{ color: "var(--text-secondary)" }}>{cols}</span>
      ),
    },
    {
      title: "Ukuran",
      align: "right",
      responsive: ["lg"],
      dataIndex: "sizeBytes",
      key: "sizeBytes",
      width: 130,
      sorter: (a, b) => a.sizeBytes - b.sizeBytes,
      render: (size: number) => (
        <span style={{ color: "var(--text-secondary)" }}>{formatBytes(size)}</span>
      ),
    },
    {
      title: "Kualitas",
      responsive: ["md"],
      key: "qualityScore",
      width: 240,
      render: (_, record) => {
        // Skor bawaan 100 tanpa detail berarti tabel belum pernah diaudit.
        if (record.qualityScore == null || !record.qualityDetails) {
          return <span style={{ color: "var(--text-muted)", fontSize: 12 }}>Belum Diaudit</span>;
        }
        return (
          <div
            role="button"
            tabIndex={0}
            onClick={() => setSelectedQualityTable(record)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") setSelectedQualityTable(record);
            }}
            style={{ display: "inline-block" }}
          >
            <DataQualityBadge score={record.qualityScore} details={record.qualityDetails} />
          </div>
        );
      },
    },
    {
      title: "Aksi",
      key: "actions",
      width: isMobile ? 170 : activeTab === "bronze" ? 390 : 300,
      render: (_, record) => {
        const tableKey = `${activeTab}/${record.tableName}`;
        const isCreating = creatingDashFor === tableKey;
        return (
        <Space size="small">
          {activeTab === "bronze" && (
            <CanMutate><Button
              size="small"
              icon={<ArrowUp size="1em" className="anticon" />}
              onClick={() => openPromoteModal(record)}
            >
              Ke Silver
            </Button></CanMutate>
          )}
          <CanMutate><Button
            size="small"
            type="primary"
            ghost
            loading={isCreating}
            disabled={creatingDashFor !== null && !isCreating}
            icon={<BarChart3 size="1em" className="anticon" />}
            onClick={() => handleQuickDashboard(record)}
          >
            Dashboard
          </Button></CanMutate>
          {!isMobile && (
            <Link href={`/lakehouse/${activeTab}/${record.tableName}`}>
              <Button size="small" icon={<EyeIcon size="1em" className="anticon" />}>
                Pratinjau
              </Button>
            </Link>
          )}
          <LakehouseDeleteButton
            layer={activeTab}
            tableName={record.tableName}
            displayName={record.displayName}
            onDeleted={handleTableDeleted}
          />
        </Space>
        );
      },
    },
  ];

  return (
    <div style={{ maxWidth: 1400, margin: "0 auto", }}>
      <PageHeader
        title="Penjelajah Lakehouse"
        description="Semua tabel Anda, dari data mentah (Bronze) sampai siap analitik (Gold)."
        actions={
          <Space wrap>
            <Button
              onClick={() => setShowQuarantine((v) => !v)}
              style={
                showQuarantine
                  ? { background: "var(--gold-tint)", borderColor: "var(--gold-border)", color: "var(--gold-700)", fontWeight: 600 }
                  : undefined
              }
            >
              {showQuarantine ? "Tutup Karantina" : "Baris Karantina"}
            </Button>
            <Button
              icon={<RotateCw size="1em" className="anticon" />}
              onClick={() => (showQuarantine ? fetchQuarantine(quarantineFilter) : fetchTables(activeTab))}
              loading={showQuarantine ? quarantineLoading : loading}
            >
              Muat Ulang
            </Button>
            <CanMutate><Link href="/pipelines/new">
              <Button type="primary" icon={<ZapIcon size="1em" className="anticon" />}>
                Buat Pipeline
              </Button>
            </Link></CanMutate>
          </Space>
        }
      />

      {/* Layer Navigation Tabs */}
      {showQuarantine ? (
        <Card
          style={{
            background: "#FFFFFF",
            border: "1px solid var(--gold-border)",
            borderRadius: 12,
            marginBottom: 16,
          }}
          styles={{ body: { padding: "16px" } }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 12,
              marginBottom: 14,
            }}
          >
            <div>
              <div style={{ fontWeight: 600, fontSize: 15, color: "var(--text-primary)" }}>
                Baris karantina (silver._quarantine_rows)
              </div>
              <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                Menampilkan {quarantineRows.length} dari {formatNumber(quarantineTotal)} baris kotor/anomali yang dipisahkan saat promosi ke Silver.
              </div>
            </div>
            <Space wrap>
              <Select
                allowClear
                placeholder="Filter tabel sumber…"
                style={{ width: 220 }}
                value={quarantineFilter || undefined}
                onChange={(val) => setQuarantineFilter(val || "")}
                options={quarantineTables.map((t) => ({ value: t, label: t }))}
              />
              {quarantineFilter && (
                <CanMutate><Button
                  danger
                  size="small"
                  onClick={() => {
                    Modal.confirm({
                      title: `Kosongkan karantina untuk ${quarantineFilter}?`,
                      content: "Baris karantina yang dihapus tidak dapat dikembalikan.",
                      okText: "Kosongkan",
                      cancelText: "Batal",
                      okButtonProps: { danger: true },
                      onOk: async () => {
                        const res = await authFetch(
                          `/api/lakehouse/quarantine?sourceTable=${encodeURIComponent(quarantineFilter)}`,
                          { method: "DELETE" }
                        );
                        if (res.ok) {
                          message.success(`Karantina ${quarantineFilter} dikosongkan`);
                          fetchQuarantine(quarantineFilter);
                        } else {
                          message.error("Gagal mengosongkan karantina");
                        }
                      },
                    });
                  }}
                >
                  Kosongkan Tabel Ini
                </Button></CanMutate>
              )}
            </Space>
          </div>
          <Table
            dataSource={quarantineRows}
            rowKey="id"
            loading={quarantineLoading}
            pagination={{ pageSize: 10, showSizeChanger: true }}
            scroll={{ x: 800 }}
            locale={{ emptyText: "Belum ada baris yang dikarantina." }}
            columns={[
              { title: "ID", dataIndex: "id", key: "id", width: 70 },
              {
                title: "Tabel Sumber",
                dataIndex: "source_table",
                key: "source_table",
                width: 180,
                render: (v: string | null) => <Tag>{v || "-"}</Tag>,
              },
              {
                title: "Alasan Karantina",
                dataIndex: "quarantine_reason",
                key: "quarantine_reason",
                width: 240,
                render: (v: string | null) => (
                  <span style={{ color: "var(--gold-700)", fontSize: 12, fontWeight: 500 }}>
                    {v || "-"}
                  </span>
                ),
              },
              {
                title: "Payload Baris",
                dataIndex: "raw_payload",
                key: "raw_payload",
                render: (v: Record<string, unknown> | null) => (
                  <code style={{ fontSize: 12, color: "var(--text-secondary)", wordBreak: "break-all" }}>
                    {v ? JSON.stringify(v).slice(0, 180) : "{}"}
                  </code>
                ),
              },
              {
                title: "Waktu",
                dataIndex: "created_at",
                key: "created_at",
                width: 160,
                render: (v: string) =>
                  v ? new Date(v).toLocaleString("id-ID") : "-",
              },
            ]}
          />
        </Card>
      ) : null}

      <Tabs
        activeKey={activeTab}
        onChange={(key) => setActiveTab(key as Layer)}
        style={{ marginBottom: 16 }}
        items={[
          {
            key: "bronze",
            label: (
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <DatabaseIcon size="1em" className="anticon" style={{ color: MEDALLION_BADGE_STYLES.BRONZE.text }} />
                <span>{MEDALLION_BADGE_STYLES.BRONZE.label}</span>
                <Badge
                  count={layerCounts.bronze ?? "–"}
                  showZero
                  style={{
                    backgroundColor: MEDALLION_BADGE_STYLES.BRONZE.bg,
                    color: MEDALLION_BADGE_STYLES.BRONZE.text,
                    border: `1px solid ${MEDALLION_BADGE_STYLES.BRONZE.border}`,
                    boxShadow: "none",
                    fontWeight: 600,
                  }}
                />
              </span>
            ),
          },
          {
            key: "silver",
            label: (
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <LayoutGrid size="1em" className="anticon" style={{ color: MEDALLION_BADGE_STYLES.SILVER.text }} />
                <span>{MEDALLION_BADGE_STYLES.SILVER.label}</span>
                <Badge
                  count={layerCounts.silver ?? "–"}
                  showZero
                  style={{
                    backgroundColor: MEDALLION_BADGE_STYLES.SILVER.bg,
                    color: MEDALLION_BADGE_STYLES.SILVER.text,
                    border: `1px solid ${MEDALLION_BADGE_STYLES.SILVER.border}`,
                    boxShadow: "none",
                    fontWeight: 600,
                  }}
                />
              </span>
            ),
          },
          {
            key: "gold",
            label: (
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <Trophy size="1em" className="anticon" style={{ color: MEDALLION_BADGE_STYLES.GOLD.text }} />
                <span>{MEDALLION_BADGE_STYLES.GOLD.label}</span>
                <Badge
                  count={layerCounts.gold ?? "–"}
                  showZero
                  style={{
                    backgroundColor: MEDALLION_BADGE_STYLES.GOLD.bg,
                    color: MEDALLION_BADGE_STYLES.GOLD.text,
                    border: `1px solid ${MEDALLION_BADGE_STYLES.GOLD.border}`,
                    boxShadow: "none",
                    fontWeight: 600,
                  }}
                />
              </span>
            ),
          },
        ]}
      />

      {loadError ? (
        <ErrorState title="Daftar tabel gagal dimuat" onRetry={() => fetchTables(activeTab)} retrying={loading} />
      ) : (
        <>
      {/* Filter Toolbar */}
      <Card
        style={{
          background: "#FFFFFF",
          border: "1px solid var(--border-subtle)",
          borderRadius: 12,
          marginBottom: 16,
        }}
        styles={{ body: { padding: "12px 16px" } }}
      >
        <Space wrap style={{ width: "100%", justifyContent: "space-between" }}>
          <Input
            prefix={<SearchIcon size="1em" className="anticon" style={{ color: "var(--text-muted)" }} />}
            placeholder="Cari nama tabel"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ width: 320 }}
            allowClear
          />
          <span style={{ fontSize: 13, color: "var(--text-muted)" }}>
            Menampilkan {filteredTables.length} tabel di {activeTab.toUpperCase()}
          </span>
        </Space>
      </Card>

      {/* Data Table */}
      <Card
        style={{
          background: "#FFFFFF",
          border: "1px solid var(--border-subtle)",
          borderRadius: 12,
          overflow: "hidden",
        }}
        styles={{ body: { padding: 0 } }}
      >
        <Table<LakehouseTableSummary>
          dataSource={filteredTables}
          columns={columns}
          rowKey="id"
          loading={loading}
          pagination={{ pageSize: 10, showSizeChanger: true }}
          locale={{ emptyText: tables.length ? "Tidak ada tabel yang cocok dengan pencarian." : "Belum ada tabel di layer ini." }}
        />
      </Card>

        </>
      )}

      {/* 5-Dimension Data Quality Modal */}
      <Modal
        title={
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <ShieldCheck size="1em" className="anticon" style={{ color: "var(--emerald-700)", fontSize: 18 }} />
            <span style={{ color: "var(--text-primary)", fontFamily: "var(--font-display)", fontSize: 18, fontWeight: 500 }}>
              Audit Kualitas Data (5 Dimensi) — {selectedQualityTable?.displayName}
            </span>
          </div>
        }
        open={!!selectedQualityTable}
        onCancel={() => setSelectedQualityTable(null)}
        footer={null}
        width={560}
      >
        {selectedQualityTable && (
          <div style={{ paddingTop: 8 }}>
            <div
              style={{
                padding: "14px 18px",
                background: "var(--bg-root)",
                border: "1px solid var(--border-subtle)",
                borderRadius: 10,
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: 20,
              }}
            >
              <div>
                <div style={{ fontSize: 12, color: "var(--text-muted)", textTransform: "uppercase", fontWeight: 600 }}>
                  Skor Kepercayaan Data (Overall Trust)
                </div>
                <div
                  style={{
                    fontSize: 28,
                    fontWeight: 700,
                    color: (selectedQualityTable.qualityScore ?? 100) >= 90 ? "var(--emerald-700)" : "var(--gold-700)",
                    fontFamily: "var(--font-display)",
                  }}
                >
                  {(selectedQualityTable.qualityScore ?? 100).toFixed(1)}%
                </div>
              </div>
              <div style={{ textAlign: "right", fontSize: 12, color: "var(--text-secondary)", display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6 }}>
                <div>Total Baris: {formatNumber(selectedQualityTable.rowsCount)} · Kolom: {selectedQualityTable.columnsCount}</div>
                <Space size="small">
                  <CanMutate><Button
                    size="small"
                    icon={<ScanLine size="1em" className="anticon" />}
                    loading={rescanning}
                    onClick={() => handleRescanQuality(selectedQualityTable)}
                  >
                    Scan Ulang
                  </Button></CanMutate>
                  {activeTab === "bronze" && (
                    <CanMutate><Button
                      size="small"
                      type="primary"
                      icon={<ArrowUp size="1em" className="anticon" />}
                      style={{ background: "var(--emerald-700)", borderColor: "var(--emerald-700)" }}
                      onClick={() => {
                        const target = selectedQualityTable;
                        setSelectedQualityTable(null);
                        openPromoteModal(target);
                      }}
                    >
                      Promote ke Silver
                    </Button></CanMutate>
                  )}
                </Space>
              </div>
            </div>

            {(() => {
              let details: any = {
                completeness: 100,
                uniqueness: 100,
                consistency: 100,
                freshness: 100,
                accuracy: 100,
                issues: [],
              };
              if (selectedQualityTable.qualityDetails) {
                try {
                  details = { ...details, ...JSON.parse(selectedQualityTable.qualityDetails) };
                } catch {}
              }

              const dims = [
                { key: "completeness", label: "Kelengkapan (Completeness)", desc: "Rasio data non-null pada seluruh kolom" },
                { key: "uniqueness", label: "Keunikan (Uniqueness)", desc: "Bebas dari duplikasi baris / telemetri" },
                { key: "consistency", label: "Konsistensi (Consistency)", desc: "Kepatuhan terhadap format tipe data" },
                { key: "freshness", label: "Kesegaran (Freshness)", desc: "Kewajaran timestamp & ketepatan waktu" },
                { key: "accuracy", label: "Akurasi (Accuracy)", desc: "Kelayakan rentang nilai sensor & batas wajar" },
              ];
              const issuesList: Array<{ column: string; severity: string; message: string }> = Array.isArray(details.issues)
                ? details.issues
                : [];

              return (
                <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                  {details.domain === "IOT_TELEMETRY" && (
                    <Alert
                      type="info"
                      showIcon
                      message="Terdeteksi Domain IoT Telemetry"
                      description={`Estimasi baris bersih: ${formatNumber(details.cleanRowsEstimate ?? selectedQualityTable.rowsCount)} · Estimasi baris kotor/anomali: ${formatNumber(details.dirtyRowsEstimate ?? 0)}`}
                    />
                  )}
                  {dims.map((d) => {
                    const score = Number(details[d.key] ?? 100);
                    const barColor = score >= 95 ? "var(--emerald-700)" : score >= 70 ? "var(--gold-500)" : "var(--danger-700)";
                    const textColor = score >= 95 ? "var(--emerald-700)" : score >= 70 ? "var(--gold-700)" : "var(--danger-700)";
                    return (
                      <div key={d.key}>
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 4 }}>
                          <span style={{ color: "var(--text-primary)", fontWeight: 500 }}>{d.label}</span>
                          <span style={{ color: textColor, fontWeight: 600, fontFamily: "var(--font-mono)" }}>
                            {score.toFixed(1)}%
                          </span>
                        </div>
                        <Progress
                          percent={score}
                          showInfo={false}
                          strokeColor={barColor}
                          trailColor="var(--bg-subtle)"
                          size="small"
                        />
                        <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>{d.desc}</div>
                      </div>
                    );
                  })}

                  {issuesList.length > 0 && (
                    <div style={{ marginTop: 6, borderTop: "1px solid var(--border-subtle)", paddingTop: 12 }}>
                      <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-primary)", marginBottom: 8 }}>
                        Temuan Kualitas ({issuesList.length})
                      </div>
                      <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 160, overflowY: "auto" }}>
                        {issuesList.map((iss, idx) => (
                          <div
                            key={idx}
                            style={{
                              fontSize: 12,
                              padding: "6px 10px",
                              borderRadius: 8,
                              background: iss.severity === "critical" ? "var(--danger-tint)" : "var(--gold-tint)",
                              border: `1px solid ${iss.severity === "critical" ? "var(--danger-border)" : "var(--gold-border)"}`,
                              color: iss.severity === "critical" ? "var(--danger-700)" : "var(--gold-700)",
                            }}
                          >
                            <strong>[{iss.column}]</strong> {iss.message}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        )}
      </Modal>

      {/* Promote Bronze -> Silver Modal */}
      <Modal
        title={
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <ArrowUp size="1em" className="anticon" style={{ color: "var(--emerald-700)", fontSize: 18 }} />
            <span style={{ color: "var(--text-primary)", fontFamily: "var(--font-display)", fontSize: 18, fontWeight: 500 }}>
              Promote Bronze → Silver — {promoteTable?.displayName}
            </span>
          </div>
        }
        open={!!promoteTable}
        onCancel={() => {
          setPromoteTable(null);
          setPromotePreview(null);
        }}
        okText={promoting ? "Memproses..." : "Promosikan ke Silver"}
        cancelText="Batal"
        confirmLoading={promoting}
        okButtonProps={{
          style: { background: "var(--emerald-700)", borderColor: "var(--emerald-700)" },
          disabled: promotePreviewLoading || (promoteMode === "strict" && promotePreview?.blockedReason),
        }}
        onOk={handleExecutePromote}
        width={600}
      >
        {promoteTable && (
          <div style={{ display: "flex", flexDirection: "column", gap: 16, paddingTop: 8 }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <div>
                <div style={{ fontSize: 12, fontWeight: 500, color: "var(--text-secondary)", marginBottom: 4 }}>
                  Nama Tabel Target (Silver)
                </div>
                <Input
                  value={promoteTarget}
                  onChange={(e) => setPromoteTarget(e.target.value)}
                  placeholder={`silver_${promoteTable.tableName}`}
                />
              </div>
              <div>
                <div style={{ fontSize: 12, fontWeight: 500, color: "var(--text-secondary)", marginBottom: 4 }}>
                  Mode Quality Gate
                </div>
                <Select
                  style={{ width: "100%" }}
                  value={promoteMode}
                  onChange={(val) => {
                    setPromoteMode(val);
                    runPromotePreview(promoteTable.tableName, val, promoteRules, promoteTarget);
                  }}
                  options={[
                    { value: "clean_and_split", label: "Clean & Split (Bersih → Silver, Kotor → Quarantine)" },
                    { value: "strict", label: "Strict Gate (Wajib Skor >= 95%)" },
                  ]}
                />
              </div>
            </div>

            <div style={{ padding: "10px 14px", background: "var(--bg-root)", borderRadius: 10, border: "1px solid var(--border-subtle)" }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-primary)", marginBottom: 8 }}>
                Aturan Pembersihan Otomatis
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                {[
                  { key: "deduplicate", label: "Hapus duplikat telemetri" },
                  { key: "dropNullKeys", label: "Karantina NULL di kolom kunci" },
                  { key: "filterOutliers", label: "Karantina glitch/outlier sensor" },
                  { key: "filterInvalidTimestamps", label: "Karantina timestamp tidak wajar" },
                ].map((rule) => (
                  <Checkbox
                    key={rule.key}
                    checked={(promoteRules as any)[rule.key]}
                    onChange={(e) => {
                      const next = { ...promoteRules, [rule.key]: e.target.checked };
                      setPromoteRules(next);
                      runPromotePreview(promoteTable.tableName, promoteMode, next, promoteTarget);
                    }}
                  >
                    <span style={{ fontSize: 12 }}>{rule.label}</span>
                  </Checkbox>
                ))}
              </div>
            </div>

            {promotePreviewLoading ? (
              <div style={{ textAlign: "center", padding: 24 }}>
                <Spin />
                <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 8 }}>
                  Menghitung simulasi baris bersih vs karantina...
                </div>
              </div>
            ) : promotePreview ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {promotePreview.blockedReason && (
                  <Alert type="warning" showIcon message={promotePreview.blockedReason} />
                )}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
                  <div style={{ padding: 12, borderRadius: 10, background: "var(--bg-root)", border: "1px solid var(--border-subtle)" }}>
                    <div style={{ fontSize: 12, color: "var(--text-muted)" }}>Total Baris Bronze</div>
                    <div style={{ fontSize: 20, fontWeight: 700, color: "var(--text-primary)" }}>
                      {formatNumber(promotePreview.totalRows)}
                    </div>
                  </div>
                  <div style={{ padding: 12, borderRadius: 10, background: "var(--emerald-tint)", border: "1px solid var(--emerald-border)" }}>
                    <div style={{ fontSize: 12, color: "var(--emerald-700)" }}>Masuk Silver (Bersih)</div>
                    <div style={{ fontSize: 20, fontWeight: 700, color: "var(--emerald-700)" }}>
                      {formatNumber(promotePreview.cleanRowsCount)}
                    </div>
                  </div>
                  <div style={{ padding: 12, borderRadius: 10, background: "var(--gold-tint)", border: "1px solid var(--gold-border)" }}>
                    <div style={{ fontSize: 12, color: "var(--gold-700)" }}>Masuk Quarantine</div>
                    <div style={{ fontSize: 20, fontWeight: 700, color: "var(--gold-700)" }}>
                      {formatNumber(promotePreview.quarantinedRowsCount)}
                    </div>
                  </div>
                </div>
                {promotePreview.reasonCounts && Object.keys(promotePreview.reasonCounts).length > 0 && (
                  <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                    <strong>Ringkasan alasan karantina:</strong>{" "}
                    {Object.entries(promotePreview.reasonCounts)
                      .map(([k, v]) => `${k} (${v})`)
                      .join(" · ")}
                  </div>
                )}
              </div>
            ) : null}
          </div>
        )}
      </Modal>
    </div>
  );
}
