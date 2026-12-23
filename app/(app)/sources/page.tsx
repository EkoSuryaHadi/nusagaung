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
import DeleteSourceButton from "./delete-button";
import { authFetch } from "@/lib/auth-client";
import { useIsMobile } from "@/hooks/useIsMobile";
import CanMutate from "@/components/CanMutate";
import ErrorState from "@/components/ui/ErrorState";
import PageHeader from "@/components/ui/PageHeader";
import { Upload as UploadIcon, RotateCw, Search as SearchIcon, Zap as ZapIcon } from "lucide-react";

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
  if (!iso) return "Belum pernah";
  return new Date(iso).toLocaleString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const TYPE_BADGE_STYLES: Record<string, { bg: string; color: string; border: string }> = {
  CSV: { bg: "var(--emerald-tint)", color: "var(--emerald-700)", border: "var(--emerald-border)" },
  EXCEL: { bg: "var(--emerald-tint)", color: "var(--emerald-600)", border: "var(--emerald-border)" },
  JSON: { bg: "var(--silver-tint)", color: "var(--silver-700)", border: "var(--silver-border)" },
  API: { bg: "var(--bronze-tint)", color: "var(--bronze-700)", border: "var(--bronze-border)" },
  DATABASE: { bg: "var(--gold-tint)", color: "var(--gold-700)", border: "var(--gold-border)" },
};

export default function SourcesPage() {
  const router = useRouter();
  const isMobile = useIsMobile("(max-width: 767px)");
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
        <div style={{ wordBreak: "break-word" }}>
        <Link
          href={`/sources/${record.id}`}
          style={{ fontWeight: 600, color: "var(--emerald-700)", textDecoration: "none" }}
        >
          {name}
        </Link>
        {isMobile && (
          <div style={{ color: "var(--text-muted)", fontSize: 12, marginTop: 2 }}>
            {record.type} · {record.rowsCount != null ? `${record.rowsCount.toLocaleString("id-ID")} baris` : "jumlah baris belum diketahui"}
          </div>
        )}
        </div>
      ),
    },
    {
      title: "Tipe Sumber",
      responsive: ["md"],
      dataIndex: "type",
      key: "type",
      width: 140,
      render: (type: string) => {
        const style = TYPE_BADGE_STYLES[type.toUpperCase()] || {
          bg: "var(--bg-sidebar)",
          color: "var(--text-secondary)",
          border: "var(--border-subtle)",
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
      title: "Baris",
      align: "right",
      responsive: ["md"],
      dataIndex: "rowsCount",
      key: "rowsCount",
      width: 130,
      sorter: (a, b) => (a.rowsCount || 0) - (b.rowsCount || 0),
      render: (count: number | null) => (
        <span style={{ fontFamily: "var(--font-mono)", color: "var(--text-primary)" }}>
          {count != null ? count.toLocaleString("id-ID") : "—"}
        </span>
      ),
    },
    {
      title: "Ukuran",
      align: "right",
      responsive: ["lg"],
      dataIndex: "fileSize",
      key: "fileSize",
      width: 120,
      sorter: (a, b) => (a.fileSize || 0) - (b.fileSize || 0),
      render: (bytes: number | null) => (
        <span style={{ color: "var(--text-secondary)", fontSize: 13 }}>
          {formatBytes(bytes)}
        </span>
      ),
    },
    {
      title: "Dibuat",
      responsive: ["lg"],
      dataIndex: "createdAt",
      key: "createdAt",
      width: 170,
      sorter: (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
      render: (date: string) => (
        <span style={{ color: "var(--text-muted)", fontSize: 12 }}>
          {formatDate(date)}
        </span>
      ),
    },
    {
      title: "Aksi",
      key: "actions",
      width: isMobile ? 130 : 200,
      render: (_, record) => (
        <Space size="small">
          <CanMutate><Link href={`/pipelines/new?sourceId=${record.id}&sourceName=${encodeURIComponent(record.name)}`}>
            <Button
              size="small"
              icon={<ZapIcon size="1em" className="anticon" />}
            >
              {isMobile ? "Olah" : "Buat pipeline"}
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
    <div style={{ maxWidth: 1400, margin: "0 auto", }}>
      <PageHeader
        title="Sumber Data"
        description="File, Google Sheets, API, dan database yang menjadi asal data Anda."
        actions={
          <Space>
            <Button
              icon={<RotateCw size="1em" className="anticon" />}
              onClick={fetchSources}
              loading={loading}
            >
              Muat Ulang
            </Button>
            <CanMutate><Link href="/sources/new">
              <Button
                type="primary"
                icon={<UploadIcon size="1em" className="anticon" />}
              >
                Tambah Sumber
              </Button>
            </Link></CanMutate>
          </Space>
        }
      />

      {loadError ? (
        <ErrorState title="Sumber data gagal dimuat" onRetry={fetchSources} retrying={loading} />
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
          <Space wrap size="middle">
            <Input
              prefix={<SearchIcon size="1em" className="anticon" style={{ color: "var(--text-muted)" }} />}
              placeholder="Cari sumber berdasarkan nama..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{ width: 280 }}
              allowClear
            />
            <Select
              value={selectedType}
              aria-label="Saring menurut tipe"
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
          <span style={{ fontSize: 13, color: "var(--text-muted)" }}>
            Menampilkan {filteredSources.length} dari {sources.length} sumber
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
        <Table<DataSource>
          dataSource={filteredSources}
          columns={columns}
          rowKey="id"
          loading={loading}
          pagination={{ pageSize: 10, showSizeChanger: true }}
          locale={{ emptyText: sources.length ? "Tidak ada sumber yang cocok dengan pencarian." : "Belum ada sumber data. Pilih Tambah Sumber untuk memulai." }}
        />
      </Card>
        </>
      )}
    </div>
  );
}
