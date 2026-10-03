"use client";

import React, { useEffect, useState, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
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
  Tooltip,
  message,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import {
  DatabaseOutlined,
  AppstoreOutlined,
  HddOutlined,
  ReloadOutlined,
  SearchOutlined,
  EyeOutlined,
  SafetyCertificateOutlined,
  ThunderboltOutlined,
  TrophyOutlined,
} from "@ant-design/icons";
import { authFetch } from "@/lib/auth-client";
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

export default function LakehousePage() {
  const router = useRouter();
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

  const handleTableDeleted = useCallback((tableName: string) => {
    setTables((prev) => prev.filter((t) => t.tableName !== tableName));
    setLayerCounts((prev) => ({
      ...prev,
      [activeTab]: Math.max(0, prev[activeTab] - 1),
    }));
    message.success(`Table ${tableName} removed`);
  }, [activeTab]);

  const filteredTables = useMemo(() => {
    return tables.filter((t) =>
      t.displayName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      t.tableName.toLowerCase().includes(searchQuery.toLowerCase())
    );
  }, [tables, searchQuery]);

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
            style={{ fontWeight: 600, color: "#D4A853", textDecoration: "none", fontSize: 14 }}
          >
            {name}
          </Link>
          <div style={{ color: "#64748B", fontSize: 11, fontFamily: "monospace" }}>
            {record.tableName}
          </div>
        </div>
      ),
    },
    {
      title: "Layer",
      key: "layer",
      width: 110,
      render: () => {
        const color = activeTab === "gold" ? "gold" : activeTab === "silver" ? "cyan" : "orange";
        return (
          <Tag color={color} style={{ textTransform: "uppercase", fontWeight: 600 }}>
            {activeTab}
          </Tag>
        );
      },
    },
    {
      title: "Row Count",
      dataIndex: "rowsCount",
      key: "rowsCount",
      width: 140,
      sorter: (a, b) => a.rowsCount - b.rowsCount,
      render: (rows: number) => (
        <span style={{ fontFamily: "monospace", color: "#E2E8F0" }}>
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
        <span style={{ color: "#94A3B8" }}>
          {cols} columns
        </span>
      ),
    },
    {
      title: "Storage Size",
      dataIndex: "sizeBytes",
      key: "sizeBytes",
      width: 130,
      sorter: (a, b) => a.sizeBytes - b.sizeBytes,
      render: (size: number) => (
        <span style={{ color: "#94A3B8" }}>
          {formatBytes(size)}
        </span>
      ),
    },
    {
      title: "Quality Audit",
      key: "qualityScore",
      width: 150,
      render: (_, record) => {
        if (record.qualityScore == null) {
          return <span style={{ color: "#64748B", fontSize: 12 }}>Not Audited</span>;
        }
        const score = record.qualityScore;
        const color = score >= 90 ? "#34D399" : "#FBBF24";

        return (
          <Button
            size="small"
            icon={<SafetyCertificateOutlined style={{ color }} />}
            onClick={() => setSelectedQualityTable(record)}
            style={{ borderColor: color, color }}
          >
            {score.toFixed(0)}% Score
          </Button>
        );
      },
    },
    {
      title: "Actions",
      key: "actions",
      width: 160,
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
    <div style={{ maxWidth: 1400, margin: "0 auto" }}>
      {/* Header Bar */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 24,
          flexWrap: "wrap",
          gap: 16,
        }}
      >
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <h1 style={{ fontSize: 24, fontWeight: 700, color: "#F8FAFC", margin: 0 }}>
              Lakehouse Explorer
            </h1>
            <Tag color="gold">MEDALLION ARCHITECTURE</Tag>
          </div>
          <p style={{ color: "#94A3B8", margin: "4px 0 0 0", fontSize: 13 }}>
            Inspect columnar Parquet storage and relational metadata across Bronze, Silver, and Gold layers.
          </p>
        </div>

        <Space>
          <Button
            icon={<ReloadOutlined />}
            onClick={() => fetchTables(activeTab)}
            loading={loading}
            style={{ borderColor: "rgba(212, 168, 83, 0.3)" }}
          >
            Refresh
          </Button>
          <Link href="/pipelines/new">
            <Button
              type="primary"
              icon={<ThunderboltOutlined />}
              style={{
                background: "#D4A853",
                borderColor: "#D4A853",
                color: "#0F1117",
                fontWeight: 600,
              }}
            >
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
              <span>
                <DatabaseOutlined style={{ marginRight: 6 }} />
                Bronze Layer (Raw Ingest)
                <Badge count={layerCounts.bronze} style={{ backgroundColor: "#D4A853", marginLeft: 8 }} />
              </span>
            ),
          },
          {
            key: "silver",
            label: (
              <span>
                <AppstoreOutlined style={{ marginRight: 6 }} />
                Silver Layer (Cleaned & Validated)
                <Badge count={layerCounts.silver} style={{ backgroundColor: "#60A5FA", marginLeft: 8 }} />
              </span>
            ),
          },
          {
            key: "gold",
            label: (
              <span>
                <TrophyOutlined style={{ marginRight: 6 }} />
                Gold Layer (Curated & Aggregated)
                <Badge count={layerCounts.gold} style={{ backgroundColor: "#34D399", marginLeft: 8 }} />
              </span>
            ),
          },
        ]}
      />

      {/* Filter Toolbar */}
      <Card
        style={{
          background: "#161922",
          border: "1px solid rgba(212, 168, 83, 0.15)",
          borderRadius: 8,
          marginBottom: 16,
        }}
        styles={{ body: { padding: "12px 16px" } }}
      >
        <Space wrap style={{ width: "100%", justifyContent: "space-between" }}>
          <Input
            prefix={<SearchOutlined style={{ color: "#D4A853" }} />}
            placeholder={`Search ${activeTab} tables by name...`}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ width: 320 }}
            allowClear
          />
          <span style={{ fontSize: 13, color: "#64748B" }}>
            Showing {filteredTables.length} tables in {activeTab.toUpperCase()}
          </span>
        </Space>
      </Card>

      {/* Pro Data Table */}
      <Card
        style={{
          background: "#161922",
          border: "1px solid rgba(212, 168, 83, 0.15)",
          borderRadius: 8,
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
            <SafetyCertificateOutlined style={{ color: "#D4A853", fontSize: 20 }} />
            <span style={{ color: "#E2E8F0" }}>
              Audit Kualitas Data (5 Dimensi) — {selectedQualityTable?.displayName}
            </span>
          </div>
        }
        open={!!selectedQualityTable}
        onCancel={() => setSelectedQualityTable(null)}
        footer={null}
        width={560}
        styles={{
          content: {
            background: "#161922",
            border: "1px solid rgba(212, 168, 83, 0.25)",
            borderRadius: 8,
          },
        }}
      >
        {selectedQualityTable && (
          <div>
            <div
              style={{
                padding: "14px 18px",
                background: "rgba(212, 168, 83, 0.08)",
                border: "1px solid rgba(212, 168, 83, 0.2)",
                borderRadius: 8,
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: 20,
              }}
            >
              <div>
                <div style={{ fontSize: 11, color: "#94A3B8", textTransform: "uppercase" }}>
                  Skor Kepercayaan Data (Overall Trust)
                </div>
                <div
                  style={{
                    fontSize: 28,
                    fontWeight: 700,
                    color: (selectedQualityTable.qualityScore ?? 100) >= 90 ? "#34D399" : "#D4A853",
                  }}
                >
                  {(selectedQualityTable.qualityScore ?? 100).toFixed(1)}%
                </div>
              </div>
              <div style={{ textAlign: "right", fontSize: 12, color: "#94A3B8" }}>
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
                    return (
                      <div key={d.key}>
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 4 }}>
                          <span style={{ color: "#E2E8F0", fontWeight: 500 }}>{d.label}</span>
                          <span style={{ color: score >= 90 ? "#34D399" : "#D4A853", fontWeight: 600 }}>
                            {score.toFixed(1)}%
                          </span>
                        </div>
                        <Progress
                          percent={score}
                          showInfo={false}
                          strokeColor={score >= 90 ? "#34D399" : "#D4A853"}
                          size="small"
                        />
                        <div style={{ fontSize: 11, color: "#64748B", marginTop: 2 }}>{d.desc}</div>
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
