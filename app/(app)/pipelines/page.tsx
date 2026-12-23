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
import { DeletePipelineButton } from "./delete-button";
import { RunPipelineButton } from "./run-button";
import { authFetch } from "@/lib/auth-client";
import { MEDALLION_BADGE_STYLES } from "@/lib/antd-theme";
import CanMutate from "@/components/CanMutate";
import StatusBadge, { statusLabel } from "@/components/ui/StatusBadge";
import { timeAgo } from "@/lib/relative-time";
import { useIsMobile } from "@/hooks/useIsMobile";
import ErrorState from "@/components/ui/ErrorState";
import PageHeader from "@/components/ui/PageHeader";
import { Plus as PlusIcon, RotateCw, Search as SearchIcon, Eye as EyeIcon, CircleCheck, CircleX, Clock as ClockIcon } from "lucide-react";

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

export default function PipelinesPage() {
  const router = useRouter();
  const isMobile = useIsMobile("(max-width: 767px)");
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
            style={{ fontWeight: 600, color: "var(--emerald-700)", textDecoration: "none", fontSize: 14 }}
          >
            {name}
          </Link>
          {record.description && (
            <div style={{ color: "var(--text-muted)", fontSize: 12, marginTop: 2 }}>
              {record.description}
            </div>
          )}
          {isMobile && (
            <div style={{ color: "var(--text-secondary)", fontSize: 12, marginTop: 4 }}>
              {record.runs?.[0]
                ? `${statusLabel(record.runs[0].status)} · ${timeAgo(record.runs[0].createdAt)}`
                : "Belum pernah dijalankan"}
            </div>
          )}
        </div>
      ),
    },
    {
      title: "Asal Data",
      responsive: ["lg"],
      key: "origin",
      width: 180,
      render: (_, record) => {
        if (record.source) {
          return (
            <Tag
              style={{
                background: "var(--emerald-tint)",
                color: "var(--emerald-700)",
                border: "1px solid var(--emerald-border)",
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
        return <span style={{ color: "var(--text-muted)" }}>—</span>;
      },
    },
    {
      title: "Langkah",
      responsive: ["lg"],
      key: "steps",
      width: 150,
      render: (_, record) => (
        <span style={{ color: "var(--text-primary)", fontSize: 13 }}>
          {record.steps?.length || 0} langkah
        </span>
      ),
    },
    {
      title: "Status",
      responsive: ["md"],
      dataIndex: "status",
      key: "status",
      width: 130,
      render: (status: string) => <StatusBadge status={status} />,
    },
    {
      title: "Eksekusi Terakhir",
      responsive: ["md"],
      key: "lastRun",
      width: 190,
      render: (_, record) => {
        const lastRun = record.runs?.[0];
        if (!lastRun) {
          return <span style={{ color: "var(--text-muted)", fontSize: 12 }}>Belum pernah dijalankan</span>;
        }

        const isSuccess = lastRun.status === "SUCCESS";
        const isFailed = lastRun.status === "FAILED";

        return (
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            {isSuccess ? (
              <CircleCheck size="1em" className="anticon" style={{ color: "var(--emerald-700)" }} />
            ) : isFailed ? (
              <CircleX size="1em" className="anticon" style={{ color: "var(--danger-700)" }} />
            ) : (
              <ClockIcon size="1em" className="anticon" style={{ color: "var(--gold-700)" }} />
            )}
            <span style={{ fontSize: 12, color: "var(--text-primary)" }}>
              {statusLabel(lastRun.status)} · <span style={{ color: "var(--text-muted)" }}>{timeAgo(lastRun.createdAt)}</span>
            </span>
          </div>
        );
      },
    },
    {
      title: "Aksi",
      key: "actions",
      width: isMobile ? 160 : 240,
      render: (_, record) => (
        <Space size="small">
          <CanMutate owner={record.isOwner}><RunPipelineButton pipelineId={record.id} pipelineName={record.name} /></CanMutate>
          {!isMobile && (
            <Link href={`/pipelines/${record.id}`}>
              <Button size="small" icon={<EyeIcon size="1em" className="anticon" />}>
                Lihat
              </Button>
            </Link>
          )}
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
    border: "1px solid var(--border-subtle)",
    borderRadius: 12,
    boxShadow: "var(--shadow-card)",
  };

  return (
    <div style={{ maxWidth: 1400, margin: "0 auto" }} className="page-enter">
      <PageHeader
        title="Pipeline ETL"
        description="Alur yang membersihkan dan mengolah data dari Bronze sampai Gold."
        actions={
          <Space>
            <Button
              icon={<RotateCw size="1em" className="anticon" />}
              onClick={fetchPipelines}
              loading={loading}
              style={{
                background: "#FFFFFF",
                borderColor: "var(--border-default)",
                color: "var(--text-primary)",
              }}
            >
              Muat Ulang
            </Button>
            <CanMutate><Link href="/pipelines/new">
              <Button
                type="primary"
                icon={<PlusIcon size="1em" className="anticon" />}
                style={{
                  background: "var(--emerald-700)",
                  borderColor: "var(--emerald-700)",
                  color: "#FFFFFF",
                  fontWeight: 600,
                }}
              >
                Pipeline Baru
              </Button>
            </Link></CanMutate>
          </Space>
        }
      />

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
              prefix={<SearchIcon size="1em" className="anticon" style={{ color: "var(--text-muted)" }} />}
              placeholder="Cari pipeline berdasarkan nama..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{ width: 280 }}
              allowClear
            />
            <Select
              value={statusFilter}
              aria-label="Saring menurut status"
              onChange={(val) => setStatusFilter(val)}
              style={{ width: 150 }}
              options={[
                { value: "ALL", label: "Semua Status" },
                { value: "ACTIVE", label: "Aktif" },
                { value: "DRAFT", label: "Draf" },
              ]}
            />
          </Space>
          <span style={{ fontSize: 13, color: "var(--text-muted)" }}>
            Menampilkan {filteredPipelines.length} dari {pipelines.length} pipeline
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
            emptyText: pipelines.length
              ? "Tidak ada pipeline yang cocok dengan pencarian."
              : "Belum ada pipeline. Pilih Pipeline Baru untuk membuat alur pertama.",
          }}
        />
      </Card>
        </>
      )}
    </div>
  );
}
