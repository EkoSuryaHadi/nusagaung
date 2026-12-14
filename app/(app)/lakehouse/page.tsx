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
} from "@ant-design/icons";
import { authFetch } from "@/lib/auth-client";
import { MEDALLION_BADGE_STYLES } from "@/lib/antd-theme";
import DataQualityBadge from "@/components/DataQualityBadge";
import LakehouseDeleteButton from "./delete-button";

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
  const [searchQuery, setSearchQuery] = useState("");
  const [layerCounts, setLayerCounts] = useState<Record<Layer, number>>({
    bronze: 0,
    silver: 0,
    gold: 0,
  });
  const [selectedQualityTable, setSelectedQualityTable] = useState<LakehouseTableSummary | null>(null);

  const fetchTables = useCallback(async (layer: Layer) => {
    setLoading(true);
    try {
      const res = await authFetch(`/api/lakehouse/${layer}`);
      if (!res.ok) throw new Error("Failed to load tables");
      const data = await res.json();
      setTables(data.tables || []);
      setLayerCounts((prev) => ({
        ...prev,
        [layer]: (data.tables || []).length,
      }));
    } catch (err: any) {
      message.error(err.message || "Failed to fetch tables");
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
      title: "Table Display Name",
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
          <div style={{ color: "#6E685C", fontSize: 11, fontFamily: "var(--font-mono)" }}>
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
      title: "Row Count",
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
      title: "Column Count",
      dataIndex: "columnsCount",
      key: "columnsCount",
      width: 130,
      render: (cols: number) => (
        <span style={{ color: "#57534A" }}>{cols} columns</span>
      ),
    },
    {
      title: "Storage Size",
      dataIndex: "sizeBytes",
      key: "sizeBytes",
      width: 130,
      sorter: (a, b) => a.sizeBytes - b.sizeBytes,
      render: (size: number) => (
        <span style={{ color: "#57534A" }}>{formatBytes(size)}</span>
      ),
    },
    {
      title: "Quality Audit",
      key: "qualityScore",
      width: 185,
      render: (_, record) => {
        if (record.qualityScore == null) {
          return <span style={{ color: "#6E685C", fontSize: 12 }}>Not Audited</span>;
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
      title: "Actions",
      key: "actions",
      width: 170,
      render: (_, record) => (
        <Space size="small">
          <Link href={`/lakehouse/${activeTab}/${record.tableName}`}>
            <Button size="small" icon={<EyeOutlined />}>
              Preview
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
              Lakehouse Explorer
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
              MEDALLION ARCHITECTURE
            </Tag>
          </div>
          <p style={{ color: "#57534A", margin: "6px 0 0 0", fontSize: 14 }}>
            Inspect columnar Parquet storage and relational metadata across Bronze, Silver, and Gold layers.
          </p>
        </div>

        <Space>
          <Button
            icon={<ReloadOutlined />}
            onClick={() => fetchTables(activeTab)}
            loading={loading}
          >
            Refresh
          </Button>
          <Link href="/pipelines/new">
            <Button type="primary" icon={<ThunderboltOutlined />}>
              Transform Pipeline
            </Button>
          </Link>
        </Space>
      </div>

      {/* Layer Navigation Tabs */}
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
            Showing {filteredTables.length} tables in {activeTab.toUpperCase()}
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
                <div style={{ fontSize: 11, color: "#6E685C", textTransform: "uppercase", fontWeight: 600 }}>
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
              <div style={{ textAlign: "right", fontSize: 12, color: "#57534A" }}>
                <div>Total Baris: {formatNumber(selectedQualityTable.rowsCount)}</div>
                <div>Kolom: {selectedQualityTable.columnsCount}</div>
              </div>
            </div>

            {(() => {
              let details: Record<string, number> = {
                completeness: 100,
                uniqueness: 100,
                consistency: 100,
                freshness: 100,
                accuracy: 100,
              };
              if (selectedQualityTable.qualityDetails) {
                try {
                  details = { ...details, ...JSON.parse(selectedQualityTable.qualityDetails) };
                } catch {}
              }

              const dims = [
                { key: "completeness", label: "Kelengkapan (Completeness)", desc: "Rasio data non-null pada seluruh kolom" },
                { key: "uniqueness", label: "Keunikan (Uniqueness)", desc: "Bebas dari duplikasi baris identik" },
                { key: "consistency", label: "Konsistensi (Consistency)", desc: "Kepatuhan terhadap format tipe data" },
                { key: "freshness", label: "Kesegaran (Freshness)", desc: "Ketepatan waktu dan recency pembaruan data" },
                { key: "accuracy", label: "Akurasi (Accuracy)", desc: "Kelayakan rentang nilai dan batas wajar" },
              ];

              return (
                <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                  {dims.map((d) => {
                    const score = details[d.key] ?? 100;
                    const barColor = score >= 90 ? "#0D5C46" : "#C4841D";
                    const textColor = score >= 90 ? "#0D5C46" : "#8F5B14";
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
                        <div style={{ fontSize: 11, color: "#6E685C", marginTop: 2 }}>{d.desc}</div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>
        )}
      </Modal>
    </div>
  );
}
