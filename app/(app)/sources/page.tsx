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
  message,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import {
  UploadOutlined,
  ReloadOutlined,
  SearchOutlined,
  EyeOutlined,
  ThunderboltOutlined,
} from "@ant-design/icons";
import DeleteSourceButton from "./delete-button";
import { authFetch } from "@/lib/auth-client";
import CanMutate from "@/components/CanMutate";
import ErrorState from "@/components/ui/ErrorState";

interface DataSource {
  isOwner?: boolean;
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

const TYPE_BADGE_STYLES: Record<string, { bg: string; color: string; border: string }> = {
  CSV: { bg: "#E6F2EE", color: "#0D5C46", border: "#BCE3D6" },
  EXCEL: { bg: "#E6F2EE", color: "#127358", border: "#BCE3D6" },
  JSON: { bg: "#EEF2F6", color: "#3F4E63", border: "#CFD8E3" },
  API: { bg: "#FDF0EB", color: "#9E472A", border: "#F3CEBF" },
  DATABASE: { bg: "#FCF5E3", color: "#8F5B14", border: "#EAD096" },
};

export default function SourcesPage() {
  const router = useRouter();
  const [sources, setSources] = useState<DataSource[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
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
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setSources(data.sources ?? data ?? []);
      setLoadError(false);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    fetchSources();
  }, [fetchSources]);

  const handleSourceDeleted = useCallback((id: number) => {
    setSources((prev) => prev.filter((s) => s.id !== id));
    message.success("Sumber data berhasil dihapus");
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
      title: "Nama Sumber Data",
      dataIndex: "name",
      key: "name",
      sorter: (a, b) => a.name.localeCompare(b.name),
      render: (name: string, record) => (
        <Link
          href={`/sources/${record.id}`}
          style={{ fontWeight: 600, color: "#0D5C46", textDecoration: "none" }}
        >
          {name}
        </Link>
      ),
    },
    {
      title: "Tipe Sumber",
      dataIndex: "type",
      key: "type",
      width: 140,
      render: (type: string) => {
        const style = TYPE_BADGE_STYLES[type.toUpperCase()] || {
          bg: "#F4F0E8",
          color: "#57534A",
          border: "#EAE5DA",
        };
        return (
          <Tag
            style={{
              fontWeight: 600,
              borderRadius: 6,
              background: style.bg,
              color: style.color,
              borderColor: style.border,
              marginInlineEnd: 0,
            }}
          >
            {type.toUpperCase()}
          </Tag>
        );
      },
    },
    {
      title: "Jumlah Baris",
      dataIndex: "rowsCount",
      key: "rowsCount",
      width: 130,
      sorter: (a, b) => (a.rowsCount || 0) - (b.rowsCount || 0),
      render: (count: number | null) => (
        <span style={{ fontFamily: "var(--font-mono)", color: "#1C1B18" }}>
          {count != null ? count.toLocaleString("id-ID") : "—"}
        </span>
      ),
    },
    {
      title: "Ukuran File",
      dataIndex: "fileSize",
      key: "fileSize",
      width: 120,
      sorter: (a, b) => (a.fileSize || 0) - (b.fileSize || 0),
      render: (bytes: number | null) => (
        <span style={{ color: "#57534A", fontSize: 13 }}>
          {formatBytes(bytes)}
        </span>
      ),
    },
    {
      title: "Dibuat",
      dataIndex: "createdAt",
      key: "createdAt",
      width: 170,
      sorter: (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
      render: (date: string) => (
        <span style={{ color: "#6E685C", fontSize: 12 }}>
          {formatDate(date)}
        </span>
      ),
    },
    {
      title: "Aksi",
      key: "actions",
      width: 230,
      render: (_, record) => (
        <Space size="small">
          <Link href={`/sources/${record.id}`}>
            <Button size="small" icon={<EyeOutlined />}>
              Lihat
            </Button>
          </Link>
          <CanMutate><Link href={`/pipelines/new?sourceId=${record.id}&sourceName=${encodeURIComponent(record.name)}`}>
            <Button
              size="small"
              type="primary"
              icon={<ThunderboltOutlined />}
            >
              Pipeline
            </Button>
          </Link></CanMutate>
          <CanMutate owner={record.isOwner}><DeleteSourceButton
            sourceId={record.id}
            sourceName={record.name}
            onDeleted={handleSourceDeleted}
          /></CanMutate>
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
            Sumber Data
          </h1>
          <p style={{ color: "#57534A", margin: "6px 0 0 0", fontSize: 14 }}>
            Manage raw data sources, file uploads, API endpoints, and direct database feeds.
          </p>
        </div>

        <Space>
          <Button
            icon={<ReloadOutlined />}
            onClick={fetchSources}
            loading={loading}
          >
            Muat Ulang
          </Button>
          <CanMutate><Link href="/sources/new">
            <Button
              type="primary"
              icon={<UploadOutlined />}
            >
              Unggah Baru
            </Button>
          </Link></CanMutate>
        </Space>
      </div>

      {loadError ? (
        <ErrorState title="Sumber data gagal dimuat" onRetry={fetchSources} retrying={loading} />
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
          <Space wrap size="middle">
            <Input
              prefix={<SearchOutlined style={{ color: "#6E685C" }} />}
              placeholder="Cari sumber berdasarkan nama..."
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
                { value: "ALL", label: "Semua Tipe" },
                { value: "CSV", label: "File CSV" },
                { value: "EXCEL", label: "Excel (.xlsx)" },
                { value: "JSON", label: "Dokumen JSON" },
                { value: "API", label: "Feed REST API" },
                { value: "DATABASE", label: "Database Langsung" },
              ]}
            />
          </Space>
          <span style={{ fontSize: 13, color: "#6E685C" }}>
            Menampilkan {filteredSources.length} of {sources.length} sumber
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
        <Table<DataSource>
          dataSource={filteredSources}
          columns={columns}
          rowKey="id"
          loading={loading}
          pagination={{ pageSize: 10, showSizeChanger: true }}
          locale={{ emptyText: "No data sources found. Click 'Upload New' to connect a data source." }}
        />
      </Card>
        </>
      )}
    </div>
  );
}
