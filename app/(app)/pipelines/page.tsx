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
  Tooltip,
  Badge,
  message,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import {
  PartitionOutlined,
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
  ArrowRightOutlined,
  EditOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  ClockCircleOutlined,
} from "@ant-design/icons";
import { DeletePipelineButton } from "./delete-button";
import { RunPipelineButton } from "./run-button";
import { authFetch } from "@/lib/auth-client";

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
      if (!res.ok) throw new Error(`Failed to fetch pipelines (${res.status})`);
      const data = await res.json();
      setPipelines(data.pipelines ?? []);
    } catch (err: any) {
      message.error(err.message || "Failed to load pipelines");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    fetchPipelines();
  }, [fetchPipelines]);

  const handlePipelineDeleted = useCallback((id: number) => {
    setPipelines((prev) => prev.filter((p) => p.id !== id));
    message.success("Pipeline removed successfully");
  }, []);

  const filteredPipelines = useMemo(() => {
    return pipelines.filter((p) => {
      const matchesSearch = p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (p.description && p.description.toLowerCase().includes(searchQuery.toLowerCase()));
      const matchesStatus = statusFilter === "ALL" || p.status.toUpperCase() === statusFilter.toUpperCase();
      return matchesSearch && matchesStatus;
    });
  }, [pipelines, searchQuery, statusFilter]);

  const columns: ColumnsType<Pipeline> = [
    {
      title: "Pipeline Name",
      dataIndex: "name",
      key: "name",
      sorter: (a, b) => a.name.localeCompare(b.name),
      render: (name: string, record) => (
        <div>
          <Link
            href={`/pipelines/${record.id}`}
            style={{ fontWeight: 600, color: "#D4A853", textDecoration: "none", fontSize: 14 }}
          >
            {name}
          </Link>
          {record.description && (
            <div style={{ color: "#64748B", fontSize: 12, marginTop: 2 }}>
              {record.description}
            </div>
          )}
        </div>
      ),
    },
    {
      title: "Data Origin",
      key: "origin",
      width: 170,
      render: (_, record) => {
        if (record.source) {
          return <Tag color="cyan">{record.source.name}</Tag>;
        }
        if (record.steps?.[0]?.outputLayer) {
          return <Tag color="purple">Lakehouse: {record.steps[0].outputLayer}</Tag>;
        }
        return <span style={{ color: "#64748B" }}>—</span>;
      },
    },
    {
      title: "Workflow Steps",
      key: "steps",
      width: 140,
      render: (_, record) => (
        <span style={{ color: "#E2E8F0", fontSize: 13 }}>
          {record.steps?.length || 0} transformation{record.steps?.length !== 1 ? "s" : ""}
        </span>
      ),
    },
    {
      title: "Schedule Status",
      dataIndex: "status",
      key: "status",
      width: 130,
      render: (status: string) => {
        const isActive = status?.toUpperCase() === "ACTIVE";
        return (
          <Tag color={isActive ? "green" : "gold"}>
            {status}
          </Tag>
        );
      },
    },
    {
      title: "Last Run Execution",
      key: "lastRun",
      width: 180,
      render: (_, record) => {
        const lastRun = record.runs?.[0];
        if (!lastRun) {
          return <span style={{ color: "#64748B", fontSize: 12 }}>Never run</span>;
        }

        const isSuccess = lastRun.status === "SUCCESS";
        const isFailed = lastRun.status === "FAILED";

        return (
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            {isSuccess ? (
              <CheckCircleOutlined style={{ color: "#34D399" }} />
            ) : isFailed ? (
              <CloseCircleOutlined style={{ color: "#F87171" }} />
            ) : (
              <ClockCircleOutlined style={{ color: "#FBBF24" }} />
            )}
            <span style={{ fontSize: 12, color: "#E2E8F0" }}>
              {lastRun.status} · {timeAgo(lastRun.createdAt)}
            </span>
          </div>
        );
      },
    },
    {
      title: "Actions",
      key: "actions",
      width: 220,
      render: (_, record) => (
        <Space size="small">
          <RunPipelineButton
            pipelineId={record.id}
            pipelineName={record.name}
          />
          <Link href={`/pipelines/${record.id}`}>
            <Button size="small" icon={<EditOutlined />}>
              Edit
            </Button>
          </Link>
          <DeletePipelineButton
            pipelineId={record.id}
            pipelineName={record.name}
            onDeleted={handlePipelineDeleted}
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
            ETL / ELT Pipelines
          </h1>
          <p style={{ color: "#94A3B8", margin: "4px 0 0 0", fontSize: 13 }}>
            Automated transformation workflows, Bronze-to-Gold aggregations, and data pipelines.
          </p>
        </div>

        <Space>
          <Button
            icon={<ReloadOutlined />}
            onClick={fetchPipelines}
            loading={loading}
            style={{ borderColor: "rgba(212, 168, 83, 0.3)" }}
          >
            Refresh
          </Button>
          <Link href="/pipelines/new">
            <Button
              type="primary"
              icon={<PlusOutlined />}
              style={{
                background: "#D4A853",
                borderColor: "#D4A853",
                color: "#0F1117",
                fontWeight: 600,
              }}
            >
              New Pipeline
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
              placeholder="Search pipeline by name..."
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
                { value: "ALL", label: "All Statuses" },
                { value: "ACTIVE", label: "Active" },
                { value: "DRAFT", label: "Draft" },
              ]}
            />
          </Space>
          <span style={{ fontSize: 13, color: "#64748B" }}>
            Showing {filteredPipelines.length} of {pipelines.length} pipelines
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
        <Table<Pipeline>
          dataSource={filteredPipelines}
          columns={columns}
          rowKey="id"
          loading={loading}
          pagination={{ pageSize: 10, showSizeChanger: true }}
          locale={{ emptyText: "No pipelines configured. Click 'New Pipeline' to build your first workflow." }}
        />
      </Card>
    </div>
  );
}
