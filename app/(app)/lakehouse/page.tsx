"use client";

import React, { useEffect, useState, useCallback, useMemo } from "react";
import Link from "next/link";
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
import {
  DatabaseOutlined,
  AppstoreOutlined,
  ReloadOutlined,
  SearchOutlined,
  EyeOutlined,
  SafetyCertificateOutlined,
  ThunderboltOutlined,
  TrophyOutlined,
  ArrowUpOutlined,
  ScanOutlined,
} from "@ant-design/icons";
import { authFetch } from "@/lib/auth-client";
import { MEDALLION_BADGE_STYLES } from "@/lib/antd-theme";
import DataQualityBadge from "@/components/DataQualityBadge";
import LakehouseDeleteButton from "./delete-button";
import CanMutate from "@/components/CanMutate";
import ErrorState from "@/components/ui/ErrorState";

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

function getMedallionStyle(layer: Layer) {
  if (layer === "gold") return MEDALLION_BADGE_STYLES.GOLD;
  if (layer === "silver") return MEDALLION_BADGE_STYLES.SILVER;
  return MEDALLION_BADGE_STYLES.BRONZE;
}

export default function LakehousePage() {
  const [activeTab, setActiveTab] = useState<Layer>("bronze");
  const [tables, setTables] = useState<LakehouseTableSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [layerCounts, setLayerCounts] = useState<Record<Layer, number>>({
    bronze: 0,
    silver: 0,
    gold: 0,
  });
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

  // Fetch counts for all layers on mount
  useEffect(() => {
    const fetchAllCounts = async () => {
      const layers: Layer[] = ["bronze", "silver", "gold"];
      const counts: Record<Layer, number> = { bronze: 0, silver: 0, gold: 0 };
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
        [activeTab]: Math.max(0, prev[activeTab] - 1),
      }));
      message.success(`Table ${tableName} removed`);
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

  const activeStyle = getMedallionStyle(activeTab);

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
            style={{ fontWeight: 600, color: "#0D5C46", textDecoration: "none", fontSize: 14 }}
          >
            {name}
          </Link>
          <div style={{ color: "#6E685C", fontSize: 12, fontFamily: "var(--font-mono)" }}>
            {record.tableName}
          </div>
        </div>
      ),
    },
    {
      title: "Layer",
      key: "layer",
      width: 150,
      render: () => (
        <Tag
          style={{
            background: activeStyle.bg,
            color: activeStyle.text,
            borderColor: activeStyle.border,
            fontWeight: 600,
            borderRadius: 999,
            marginInlineEnd: 0,
          }}
        >
          {activeStyle.label}
        </Tag>
      ),
    },
    {
      title: "Jumlah Baris",
      dataIndex: "rowsCount",
      key: "rowsCount",
      width: 140,
      sorter: (a, b) => a.rowsCount - b.rowsCount,
      render: (rows: number) => (
        <span style={{ fontFamily: "var(--font-mono)", color: "#1C1B18" }}>
          {formatNumber(rows)}
        </span>
      ),
    },
    {
      title: "Jumlah Kolom",
      dataIndex: "columnsCount",
      key: "columnsCount",
      width: 130,
      render: (cols: number) => (
        <span style={{ color: "#57534A" }}>{cols} kolom</span>
      ),
    },
    {
      title: "Ukuran Penyimpanan",
      dataIndex: "sizeBytes",
      key: "sizeBytes",
      width: 130,
      sorter: (a, b) => a.sizeBytes - b.sizeBytes,
      render: (size: number) => (
        <span style={{ color: "#57534A" }}>{formatBytes(size)}</span>
      ),
    },
    {
      title: "Audit Kualitas",
      key: "qualityScore",
      width: 185,
      render: (_, record) => {
        // Skor bawaan 100 tanpa detail berarti tabel belum pernah diaudit.
        if (record.qualityScore == null || !record.qualityDetails) {
          return <span style={{ color: "#6E685C", fontSize: 12 }}>Belum Diaudit</span>;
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
      width: activeTab === "bronze" ? 270 : 170,
      render: (_, record) => (
        <Space size="small">
          {activeTab === "bronze" && (
            <CanMutate><Button
              size="small"
              type="primary"
              icon={<ArrowUpOutlined />}
              onClick={() => openPromoteModal(record)}
              style={{ background: "#0D5C46", borderColor: "#0D5C46" }}
            >
              Ke Silver
            </Button></CanMutate>
          )}
          <Link href={`/lakehouse/${activeTab}/${record.tableName}`}>
            <Button size="small" icon={<EyeOutlined />}>
              Pratinjau
            </Button>
          </Link>
          <LakehouseDeleteButton
            layer={activeTab}
            tableName={record.tableName}
            displayName={record.displayName}
            onDeleted={handleTableDeleted}
          />
        </Space>
      ),
    },
  ];

  return (
    <div style={{ maxWidth: 1400, margin: "0 auto", padding: "8px 0" }}>
      {/* Header Bar */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-end",
          marginBottom: 24,
          flexWrap: "wrap",
          gap: 16,
        }}
      >
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <h1
              style={{
                fontFamily: "var(--font-display)",
                fontSize: "clamp(26px, 3vw, 32px)",
                fontWeight: 500,
                color: "#1C1B18",
                margin: 0,
                lineHeight: 1.2,
              }}
            >
              Penjelajah Lakehouse
            </h1>
            <Tag
              style={{
                background: MEDALLION_BADGE_STYLES.GOLD.bg,
                color: MEDALLION_BADGE_STYLES.GOLD.text,
                borderColor: MEDALLION_BADGE_STYLES.GOLD.border,
                fontWeight: 600,
                borderRadius: 999,
              }}
            >
              ARSITEKTUR MEDALLION
            </Tag>
          </div>
          <p style={{ color: "#57534A", margin: "6px 0 0 0", fontSize: 14 }}>
            Periksa penyimpanan Parquet dan metadata relasional di layer Bronze, Silver, dan Gold.
          </p>
        </div>

        <Space wrap>
          <Button
            onClick={() => setShowQuarantine((v) => !v)}
            style={
              showQuarantine
                ? { background: "#FCF5E3", borderColor: "#EAD096", color: "#8F5B14", fontWeight: 600 }
                : undefined
            }
          >
            {showQuarantine ? "Tutup Karantina (DLQ)" : "Quarantine (DLQ)"}
          </Button>
          <Button
            icon={<ReloadOutlined />}
            onClick={() => (showQuarantine ? fetchQuarantine(quarantineFilter) : fetchTables(activeTab))}
            loading={showQuarantine ? quarantineLoading : loading}
          >
            Muat Ulang
          </Button>
          <CanMutate><Link href="/pipelines/new">
            <Button type="primary" icon={<ThunderboltOutlined />}>
              Transform Pipeline
            </Button>
          </Link></CanMutate>
        </Space>
      </div>

      {/* Layer Navigation Tabs */}
      {showQuarantine ? (
        <Card
          style={{
            background: "#FFFFFF",
            border: "1px solid #EAD096",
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
              <div style={{ fontWeight: 600, fontSize: 15, color: "#1C1B18" }}>
                Quarantine / Dead Letter Queue (silver._quarantine_rows)
              </div>
              <div style={{ fontSize: 12, color: "#6E685C" }}>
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
                  <span style={{ color: "#8F5B14", fontSize: 12, fontWeight: 500 }}>
                    {v || "-"}
                  </span>
                ),
              },
              {
                title: "Payload Baris",
                dataIndex: "raw_payload",
                key: "raw_payload",
                render: (v: Record<string, unknown> | null) => (
                  <code style={{ fontSize: 12, color: "#57534A", wordBreak: "break-all" }}>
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
                <DatabaseOutlined style={{ color: MEDALLION_BADGE_STYLES.BRONZE.text }} />
                <span>{MEDALLION_BADGE_STYLES.BRONZE.label}</span>
                <Badge
                  count={layerCounts.bronze}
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
                <AppstoreOutlined style={{ color: MEDALLION_BADGE_STYLES.SILVER.text }} />
                <span>{MEDALLION_BADGE_STYLES.SILVER.label}</span>
                <Badge
                  count={layerCounts.silver}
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
                <TrophyOutlined style={{ color: MEDALLION_BADGE_STYLES.GOLD.text }} />
                <span>{MEDALLION_BADGE_STYLES.GOLD.label}</span>
                <Badge
                  count={layerCounts.gold}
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
          border: "1px solid #EAE5DA",
          borderRadius: 12,
          marginBottom: 16,
        }}
        styles={{ body: { padding: "12px 16px" } }}
      >
        <Space wrap style={{ width: "100%", justifyContent: "space-between" }}>
          <Input
            prefix={<SearchOutlined style={{ color: "#6E685C" }} />}
            placeholder={`Search ${activeTab} tables by name...`}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ width: 320 }}
            allowClear
          />
          <span style={{ fontSize: 13, color: "#6E685C" }}>
            Menampilkan {filteredTables.length} tabel di {activeTab.toUpperCase()}
          </span>
        </Space>
      </Card>

      {/* Data Table */}
      <Card
        style={{
          background: "#FFFFFF",
          border: "1px solid #EAE5DA",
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
          locale={{ emptyText: `No tables populated in ${activeTab} layer yet.` }}
        />
      </Card>

        </>
      )}

      {/* 5-Dimension Data Quality Modal */}
      <Modal
        title={
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <SafetyCertificateOutlined style={{ color: "#0D5C46", fontSize: 18 }} />
            <span style={{ color: "#1C1B18", fontFamily: "var(--font-display)", fontSize: 18, fontWeight: 500 }}>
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
                background: "#FAF8F5",
                border: "1px solid #EAE5DA",
                borderRadius: 10,
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: 20,
              }}
            >
              <div>
                <div style={{ fontSize: 12, color: "#6E685C", textTransform: "uppercase", fontWeight: 600 }}>
                  Skor Kepercayaan Data (Overall Trust)
                </div>
                <div
                  style={{
                    fontSize: 28,
                    fontWeight: 700,
                    color: (selectedQualityTable.qualityScore ?? 100) >= 90 ? "#0D5C46" : "#8F5B14",
                    fontFamily: "var(--font-display)",
                  }}
                >
                  {(selectedQualityTable.qualityScore ?? 100).toFixed(1)}%
                </div>
              </div>
              <div style={{ textAlign: "right", fontSize: 12, color: "#57534A", display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6 }}>
                <div>Total Baris: {formatNumber(selectedQualityTable.rowsCount)} · Kolom: {selectedQualityTable.columnsCount}</div>
                <Space size="small">
                  <CanMutate><Button
                    size="small"
                    icon={<ScanOutlined />}
                    loading={rescanning}
                    onClick={() => handleRescanQuality(selectedQualityTable)}
                  >
                    Scan Ulang
                  </Button></CanMutate>
                  {activeTab === "bronze" && (
                    <CanMutate><Button
                      size="small"
                      type="primary"
                      icon={<ArrowUpOutlined />}
                      style={{ background: "#0D5C46", borderColor: "#0D5C46" }}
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
                    const barColor = score >= 95 ? "#0D5C46" : score >= 70 ? "#C4841D" : "#B42318";
                    const textColor = score >= 95 ? "#0D5C46" : score >= 70 ? "#8F5B14" : "#B42318";
                    return (
                      <div key={d.key}>
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 4 }}>
                          <span style={{ color: "#1C1B18", fontWeight: 500 }}>{d.label}</span>
                          <span style={{ color: textColor, fontWeight: 600, fontFamily: "var(--font-mono)" }}>
                            {score.toFixed(1)}%
                          </span>
                        </div>
                        <Progress
                          percent={score}
                          showInfo={false}
                          strokeColor={barColor}
                          trailColor="#EFECE4"
                          size="small"
                        />
                        <div style={{ fontSize: 12, color: "#6E685C", marginTop: 2 }}>{d.desc}</div>
                      </div>
                    );
                  })}

                  {issuesList.length > 0 && (
                    <div style={{ marginTop: 6, borderTop: "1px solid #EAE5DA", paddingTop: 12 }}>
                      <div style={{ fontSize: 12, fontWeight: 600, color: "#1C1B18", marginBottom: 8 }}>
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
                              background: iss.severity === "critical" ? "#FEF3F2" : "#FCF5E3",
                              border: `1px solid ${iss.severity === "critical" ? "#FECDCA" : "#EAD096"}`,
                              color: iss.severity === "critical" ? "#B42318" : "#8F5B14",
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
            <ArrowUpOutlined style={{ color: "#0D5C46", fontSize: 18 }} />
            <span style={{ color: "#1C1B18", fontFamily: "var(--font-display)", fontSize: 18, fontWeight: 500 }}>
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
          style: { background: "#0D5C46", borderColor: "#0D5C46" },
          disabled: promotePreviewLoading || (promoteMode === "strict" && promotePreview?.blockedReason),
        }}
        onOk={handleExecutePromote}
        width={600}
      >
        {promoteTable && (
          <div style={{ display: "flex", flexDirection: "column", gap: 16, paddingTop: 8 }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <div>
                <div style={{ fontSize: 12, fontWeight: 500, color: "#57534A", marginBottom: 4 }}>
                  Nama Tabel Target (Silver)
                </div>
                <Input
                  value={promoteTarget}
                  onChange={(e) => setPromoteTarget(e.target.value)}
                  placeholder={`silver_${promoteTable.tableName}`}
                />
              </div>
              <div>
                <div style={{ fontSize: 12, fontWeight: 500, color: "#57534A", marginBottom: 4 }}>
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

            <div style={{ padding: "10px 14px", background: "#FAF8F5", borderRadius: 10, border: "1px solid #EAE5DA" }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: "#1C1B18", marginBottom: 8 }}>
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
                <div style={{ fontSize: 12, color: "#6E685C", marginTop: 8 }}>
                  Menghitung simulasi baris bersih vs karantina...
                </div>
              </div>
            ) : promotePreview ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {promotePreview.blockedReason && (
                  <Alert type="warning" showIcon message={promotePreview.blockedReason} />
                )}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
                  <div style={{ padding: 12, borderRadius: 10, background: "#FAF8F5", border: "1px solid #EAE5DA" }}>
                    <div style={{ fontSize: 12, color: "#6E685C" }}>Total Baris Bronze</div>
                    <div style={{ fontSize: 20, fontWeight: 700, color: "#1C1B18" }}>
                      {formatNumber(promotePreview.totalRows)}
                    </div>
                  </div>
                  <div style={{ padding: 12, borderRadius: 10, background: "#E6F2EE", border: "1px solid #BCE3D6" }}>
                    <div style={{ fontSize: 12, color: "#0D5C46" }}>Masuk Silver (Bersih)</div>
                    <div style={{ fontSize: 20, fontWeight: 700, color: "#0D5C46" }}>
                      {formatNumber(promotePreview.cleanRowsCount)}
                    </div>
                  </div>
                  <div style={{ padding: 12, borderRadius: 10, background: "#FCF5E3", border: "1px solid #EAD096" }}>
                    <div style={{ fontSize: 12, color: "#8F5B14" }}>Masuk Quarantine</div>
                    <div style={{ fontSize: 20, fontWeight: 700, color: "#8F5B14" }}>
                      {formatNumber(promotePreview.quarantinedRowsCount)}
                    </div>
                  </div>
                </div>
                {promotePreview.reasonCounts && Object.keys(promotePreview.reasonCounts).length > 0 && (
                  <div style={{ fontSize: 12, color: "#57534A" }}>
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
