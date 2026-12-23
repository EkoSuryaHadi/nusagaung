"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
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
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
  EditOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  ClockCircleOutlined,
} from "@ant-design/icons";
import { DeletePipelineButton } from "./delete-button";
import { RunPipelineButton } from "./run-button";
import { authFetch } from "@/lib/auth-client";
import { MEDALLION_BADGE_STYLES } from "@/lib/antd-theme";
import CanMutate from "@/components/CanMutate";
import ErrorState from "@/components/ui/ErrorState";

interface PipelineStep {
  id: number;
  pipelineId: number;
  order: number;
  type: string;
  config: string;
  inputLayer: string | null;
  outputLayer: string | null;
  outputTable: string | null;
}

interface PipelineRun {
  id: number;
  pipelineId: number;
  status: string;
  startedAt: string | null;
  finishedAt: string | null;
  duration: number | null;
  rowsInput: number | null;
  rowsOutput: number | null;
  errorMessage: string | null;
  createdAt: string;
}

interface Pipeline {
  isOwner?: boolean;
  id: number;
  name: string;
  description: string | null;
  schedule: string | null;
  status: string;
  createdAt: string;
  updatedAt: string;
  steps: PipelineStep[];
  runs: PipelineRun[];
  source: { name: string } | null;
}

function timeAgo(date: string | Date): string {
  const now = Date.now();
  const diff = now - new Date(date).getTime();
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export default function PipelinesPage() {
  const router = useRouter();
  const [pipelines, setPipelines] = useState<Pipeline[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");

  const fetchPipelines = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch("/api/pipelines");
      if (res.status === 401) {
        router.push("/login");
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setPipelines(data.pipelines ?? []);
      setLoadError(false);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    fetchPipelines();
  }, [fetchPipelines]);

  const handlePipelineDeleted = useCallback((id: number) => {
    setPipelines((prev) => prev.filter((p) => p.id !== id));
    message.success("Pipeline berhasil dihapus");
  }, []);

  const filteredPipelines = useMemo(() => {
    return pipelines.filter((p) => {
      const matchesSearch =
        p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (p.description && p.description.toLowerCase().includes(searchQuery.toLowerCase()));
      const matchesStatus =
        statusFilter === "ALL" || p.status.toUpperCase() === statusFilter.toUpperCase();
      return matchesSearch && matchesStatus;
    });
  }, [pipelines, searchQuery, statusFilter]);

  const columns: ColumnsType<Pipeline> = [
    {
      title: "Nama Pipeline",
      dataIndex: "name",
      key: "name",
      sorter: (a, b) => a.name.localeCompare(b.name),
      render: (name: string, record) => (
        <div>
          <Link
            href={`/pipelines/${record.id}`}
            style={{ fontWeight: 600, color: "#0D5C46", textDecoration: "none", fontSize: 14 }}
          >
            {name}
          </Link>
          {record.description && (
            <div style={{ color: "#6E685C", fontSize: 12, marginTop: 2 }}>
              {record.description}
            </div>
          )}
        </div>
      ),
    },
    {
      title: "Data Origin",
      key: "origin",
      width: 180,
      render: (_, record) => {
        if (record.source) {
          return (
            <Tag
              style={{
                background: "#E6F2EE",
                color: "#0D5C46",
                border: "1px solid #BCE3D6",
                fontWeight: 500,
              }}
            >
              {record.source.name}
            </Tag>
          );
        }
        const layer = record.steps?.[0]?.outputLayer?.toUpperCase() as keyof typeof MEDALLION_BADGE_STYLES | undefined;
        if (layer) {
          const badge = MEDALLION_BADGE_STYLES[layer] || MEDALLION_BADGE_STYLES.SILVER;
          return (
            <Tag
              style={{
                background: badge.bg,
                color: badge.text,
                border: `1px solid ${badge.border}`,
                fontWeight: 500,
              }}
            >
              Lakehouse: {record.steps[0].outputLayer}
            </Tag>
          );
        }
        return <span style={{ color: "#6E685C" }}>—</span>;
      },
    },
    {
      title: "Langkah Alur",
      key: "steps",
      width: 150,
      render: (_, record) => (
        <span style={{ color: "#1C1B18", fontSize: 13 }}>
          {record.steps?.length || 0} transformasi{record.steps?.length !== 1 ? "s" : ""}
        </span>
      ),
    },
    {
      title: "Status Jadwal",
      dataIndex: "status",
      key: "status",
      width: 130,
      render: (status: string) => {
        const isActive = status?.toUpperCase() === "ACTIVE";
        return (
          <Tag
            style={{
              background: isActive ? "#E6F2EE" : "#FCF5E3",
              color: isActive ? "#0D5C46" : "#8F5B14",
              border: `1px solid ${isActive ? "#BCE3D6" : "#EAD096"}`,
              fontWeight: 600,
            }}
          >
            {status}
          </Tag>
        );
      },
    },
    {
      title: "Eksekusi Terakhir",
      key: "lastRun",
      width: 190,
      render: (_, record) => {
        const lastRun = record.runs?.[0];
        if (!lastRun) {
          return <span style={{ color: "#6E685C", fontSize: 12 }}>Belum pernah dijalankan</span>;
        }

        const isSuccess = lastRun.status === "SUCCESS";
        const isFailed = lastRun.status === "FAILED";

        return (
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            {isSuccess ? (
              <CheckCircleOutlined style={{ color: "#0D5C46" }} />
            ) : isFailed ? (
              <CloseCircleOutlined style={{ color: "#B42318" }} />
            ) : (
              <ClockCircleOutlined style={{ color: "#8F5B14" }} />
            )}
            <span style={{ fontSize: 12, color: "#1C1B18" }}>
              {lastRun.status} · <span style={{ color: "#6E685C" }}>{timeAgo(lastRun.createdAt)}</span>
            </span>
          </div>
        );
      },
    },
    {
      title: "Aksi",
      key: "actions",
      width: 220,
      render: (_, record) => (
        <Space size="small">
          <CanMutate owner={record.isOwner}><RunPipelineButton pipelineId={record.id} pipelineName={record.name} /></CanMutate>
          <CanMutate owner={record.isOwner}><Link href={`/pipelines/${record.id}`}>
            <Button size="small" icon={<EditOutlined />}>
              Ubah
            </Button>
          </Link></CanMutate>
          <CanMutate owner={record.isOwner}><DeletePipelineButton
            pipelineId={record.id}
            pipelineName={record.name}
            onDeleted={handlePipelineDeleted}
          /></CanMutate>
        </Space>
      ),
    },
  ];

  const cardStyle = {
    background: "#FFFFFF",
    border: "1px solid #EAE5DA",
    borderRadius: 12,
    boxShadow: "var(--shadow-card)",
  };

  return (
    <div style={{ maxWidth: 1400, margin: "0 auto" }} className="page-enter">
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
          <h1
            style={{
              fontFamily: "var(--font-display)",
              fontSize: 30,
              fontWeight: 500,
              color: "#1C1B18",
              margin: 0,
              lineHeight: 1.2,
            }}
          >
            Pipeline ETL / ELT
          </h1>
          <p style={{ color: "#57534A", margin: "6px 0 0 0", fontSize: 14 }}>
            Automated transformation workflows, Bronze-to-Gold aggregations, and data pipelines.
          </p>
        </div>

        <Space>
          <Button
            icon={<ReloadOutlined />}
            onClick={fetchPipelines}
            loading={loading}
            style={{
              background: "#FFFFFF",
              borderColor: "#DDD6C7",
              color: "#1C1B18",
            }}
          >
            Muat Ulang
          </Button>
          <CanMutate><Link href="/pipelines/new">
            <Button
              type="primary"
              icon={<PlusOutlined />}
              style={{
                background: "#0D5C46",
                borderColor: "#0D5C46",
                color: "#FFFFFF",
                fontWeight: 600,
              }}
            >
              Pipeline Baru
            </Button>
          </Link></CanMutate>
        </Space>
      </div>

      {loadError ? (
        <ErrorState title="Pipeline gagal dimuat" onRetry={fetchPipelines} retrying={loading} />
      ) : (
        <>
      {/* Filter Toolbar */}
      <Card
        style={{
          ...cardStyle,
          marginBottom: 16,
        }}
        styles={{ body: { padding: "12px 16px" } }}
      >
        <Space wrap style={{ width: "100%", justifyContent: "space-between" }}>
          <Space wrap size="middle">
            <Input
              prefix={<SearchOutlined style={{ color: "#6E685C" }} />}
              placeholder="Cari pipeline berdasarkan nama..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{ width: 280 }}
              allowClear
            />
            <Select
              value={statusFilter}
              onChange={(val) => setStatusFilter(val)}
              style={{ width: 150 }}
              options={[
                { value: "ALL", label: "Semua Status" },
                { value: "ACTIVE", label: "Aktif" },
                { value: "DRAFT", label: "Draft" },
              ]}
            />
          </Space>
          <span style={{ fontSize: 13, color: "#6E685C" }}>
            Menampilkan {filteredPipelines.length} of {pipelines.length} pipelines
          </span>
        </Space>
      </Card>

      {/* Pro Data Table */}
      <Card style={cardStyle} styles={{ body: { padding: 0, overflow: "hidden" } }}>
        <Table<Pipeline>
          dataSource={filteredPipelines}
          columns={columns}
          rowKey="id"
          loading={loading}
          pagination={{ pageSize: 10, showSizeChanger: true }}
          locale={{
            emptyText: "Belum ada pipeline. Klik 'Pipeline Baru' untuk membuat alur pertama.",
          }}
        />
      </Card>
        </>
      )}
    </div>
  );
}
