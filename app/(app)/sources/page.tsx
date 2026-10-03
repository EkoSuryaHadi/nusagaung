"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Table,
  Tag,
  Button,
  Input,
  Select,
  Space,
  Card,
  Tooltip,
  Modal,
  message,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import {
  UploadOutlined,
  ReloadOutlined,
  SearchOutlined,
  EyeOutlined,
  ThunderboltOutlined,
  DatabaseOutlined,
  FileTextOutlined,
  FileExcelOutlined,
  ApiOutlined,
  FilterOutlined,
} from "@ant-design/icons";
import DeleteSourceButton from "./delete-button";
import { authFetch } from "@/lib/auth-client";

interface DataSource {
  id: number;
  name: string;
  type: string; // CSV | EXCEL | JSON | API | DATABASE
  status: string;
  fileName: string | null;
  fileSize: number | null;
  rowsCount: number | null;
  columnsCount: number | null;
  lastSyncAt: string | null;
  createdAt: string;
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

function formatDate(iso: string | null): string {
  if (!iso) return "Never";
  return new Date(iso).toLocaleString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const TYPE_COLORS: Record<string, string> = {
  CSV: "green",
  EXCEL: "cyan",
  JSON: "blue",
  API: "purple",
  DATABASE: "gold",
};

export default function SourcesPage() {
  const router = useRouter();
  const [sources, setSources] = useState<DataSource[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedType, setSelectedType] = useState<string>("ALL");

  const fetchSources = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch("/api/sources");
      if (res.status === 401) {
        router.push("/login");
        return;
      }
      if (!res.ok) throw new Error(`Failed to fetch sources (${res.status})`);
      const data = await res.json();
      setSources(data.sources ?? data ?? []);
    } catch (err: any) {
      message.error(err.message || "Failed to load sources");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    fetchSources();
  }, [fetchSources]);

  const handleSourceDeleted = useCallback((id: number) => {
    setSources((prev) => prev.filter((s) => s.id !== id));
    message.success("Source successfully removed");
  }, []);

  const filteredSources = useMemo(() => {
    return sources.filter((item) => {
      const matchesSearch = item.name.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesType = selectedType === "ALL" || item.type.toUpperCase() === selectedType.toUpperCase();
      return matchesSearch && matchesType;
    });
  }, [sources, searchQuery, selectedType]);

  const columns: ColumnsType<DataSource> = [
    {
      title: "Data Source Name",
      dataIndex: "name",
      key: "name",
      sorter: (a, b) => a.name.localeCompare(b.name),
      render: (name: string, record) => (
        <Link
          href={`/sources/${record.id}`}
          style={{ fontWeight: 600, color: "#D4A853", textDecoration: "none" }}
        >
          {name}
        </Link>
      ),
    },
    {
      title: "Source Type",
      dataIndex: "type",
      key: "type",
      width: 140,
      render: (type: string) => {
        const color = TYPE_COLORS[type.toUpperCase()] || "default";
        return (
          <Tag color={color} style={{ fontWeight: 600, borderRadius: 4 }}>
            {type.toUpperCase()}
          </Tag>
        );
      },
    },
    {
      title: "Row Count",
      dataIndex: "rowsCount",
      key: "rowsCount",
      width: 130,
      sorter: (a, b) => (a.rowsCount || 0) - (b.rowsCount || 0),
      render: (count: number | null) => (
        <span style={{ fontFamily: "monospace", color: "#E2E8F0" }}>
          {count != null ? count.toLocaleString("id-ID") : "—"}
        </span>
      ),
    },
    {
      title: "File Size",
      dataIndex: "fileSize",
      key: "fileSize",
      width: 120,
      sorter: (a, b) => (a.fileSize || 0) - (b.fileSize || 0),
      render: (bytes: number | null) => (
        <span style={{ color: "#94A3B8", fontSize: 13 }}>
          {formatBytes(bytes)}
        </span>
      ),
    },
    {
      title: "Created At",
      dataIndex: "createdAt",
      key: "createdAt",
      width: 170,
      sorter: (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
      render: (date: string) => (
        <span style={{ color: "#64748B", fontSize: 12 }}>
          {formatDate(date)}
        </span>
      ),
    },
    {
      title: "Actions",
      key: "actions",
      width: 220,
      render: (_, record) => (
        <Space size="small">
          <Link href={`/sources/${record.id}`}>
            <Button size="small" icon={<EyeOutlined />}>
              View
            </Button>
          </Link>
          <Link href={`/pipelines/new?sourceId=${record.id}&sourceName=${encodeURIComponent(record.name)}`}>
            <Button
              size="small"
              type="primary"
              icon={<ThunderboltOutlined />}
              style={{ background: "#D4A853", borderColor: "#D4A853", color: "#0F1117" }}
            >
              Pipeline
            </Button>
          </Link>
          <DeleteSourceButton
            sourceId={record.id}
            sourceName={record.name}
            onDeleted={handleSourceDeleted}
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
          <h1 style={{ fontSize: 24, fontWeight: 700, color: "#F8FAFC", margin: 0 }}>
            Data Sources
          </h1>
          <p style={{ color: "#94A3B8", margin: "4px 0 0 0", fontSize: 13 }}>
            Manage raw data sources, file uploads, API endpoints, and direct database feeds.
          </p>
        </div>

        <Space>
          <Button
            icon={<ReloadOutlined />}
            onClick={fetchSources}
            loading={loading}
            style={{ borderColor: "rgba(212, 168, 83, 0.3)" }}
          >
            Refresh
          </Button>
          <Link href="/sources/new">
            <Button
              type="primary"
              icon={<UploadOutlined />}
              style={{
                background: "#D4A853",
                borderColor: "#D4A853",
                color: "#0F1117",
                fontWeight: 600,
              }}
            >
              Upload New
            </Button>
          </Link>
        </Space>
      </div>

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
          <Space wrap size="middle">
            <Input
              prefix={<SearchOutlined style={{ color: "#D4A853" }} />}
              placeholder="Search source by name..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{ width: 280 }}
              allowClear
            />
            <Select
              value={selectedType}
              onChange={(val) => setSelectedType(val)}
              style={{ width: 160 }}
              options={[
                { value: "ALL", label: "All Types" },
                { value: "CSV", label: "CSV Files" },
                { value: "EXCEL", label: "Excel (.xlsx)" },
                { value: "JSON", label: "JSON Documents" },
                { value: "API", label: "REST API Feeds" },
                { value: "DATABASE", label: "Direct Database" },
              ]}
            />
          </Space>
          <span style={{ fontSize: 13, color: "#64748B" }}>
            Showing {filteredSources.length} of {sources.length} sources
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
        <Table<DataSource>
          dataSource={filteredSources}
          columns={columns}
          rowKey="id"
          loading={loading}
          pagination={{ pageSize: 10, showSizeChanger: true }}
          locale={{ emptyText: "No data sources found. Click 'Upload New' to connect a data source." }}
        />
      </Card>
    </div>
  );
}
