"use client";

import React, { useState, useEffect } from "react";
import {
  Card,
  Row,
  Col,
  Statistic,
  Progress,
  Tag,
  Button,
  Space,
  Descriptions,
  Badge,
  message,
} from "antd";
import {
  HeartOutlined,
  DatabaseOutlined,
  CloudServerOutlined,
  ClearOutlined,
  ReloadOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  HddOutlined,
} from "@ant-design/icons";

export default function HealthMonitorPage() {
  const [loading, setLoading] = useState(true);
  const [cleaning, setCleaning] = useState(false);
  const [healthData, setHealthData] = useState<any>(null);

  const fetchHealth = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/health-monitor");
      if (res.ok) {
        const data = await res.json();
        setHealthData(data);
      }
    } catch (err: any) {
      message.error("Failed to load health telemetry: " + err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchHealth();
    const interval = setInterval(fetchHealth, 10000);
    return () => clearInterval(interval);
  }, []);

  const handleClearSpill = async () => {
    setCleaning(true);
    try {
      const res = await fetch("/api/health-monitor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "clear-spill" }),
      });
      if (res.ok) {
        const data = await res.json();
        message.success(data.message || "DuckDB temp spill directory cleared!");
        fetchHealth();
      } else {
        message.error("Failed to clear spill directory");
      }
    } catch (e: any) {
      message.error(e.message);
    } finally {
      setCleaning(false);
    }
  };

  const duckdb = healthData?.duckdb || {};
  const system = healthData?.system || {};
  const postgres = healthData?.postgres || {};
  const minio = healthData?.minio || {};

  return (
    <div style={{ maxWidth: 1400, margin: "0 auto" }}>
      {/* Header Bar */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 24,
        }}
      >
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <h1 style={{ fontSize: 24, fontWeight: 700, color: "#F8FAFC", margin: 0 }}>
              System & DuckDB Engine Health Monitor
            </h1>
            <Tag color={healthData?.status === "HEALTHY" ? "green" : "gold"} style={{ fontWeight: 600 }}>
              {healthData?.status || "CHECKING..."}
            </Tag>
          </div>
          <p style={{ color: "#94A3B8", margin: "4px 0 0 0", fontSize: 13 }}>
            Real-time analytics engine telemetry, out-of-core spill capacity, and storage health.
          </p>
        </div>

        <Space>
          <Button
            icon={<ReloadOutlined />}
            onClick={fetchHealth}
            loading={loading}
            style={{ borderColor: "rgba(212, 168, 83, 0.3)" }}
          >
            Refresh
          </Button>
          <Button
            type="primary"
            danger
            icon={<ClearOutlined />}
            onClick={handleClearSpill}
            loading={cleaning}
            style={{ fontWeight: 600 }}
          >
            Purge Temp Spill
          </Button>
        </Space>
      </div>

      {/* KPI Cards */}
      <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
        <Col xs={24} sm={12} lg={6}>
          <Card
            style={{
              background: "#161922",
              border: "1px solid rgba(212, 168, 83, 0.15)",
              borderRadius: 8,
            }}
          >
            <Statistic
              title={<span style={{ color: "#94A3B8" }}>DuckDB Engine</span>}
              value={duckdb.status === "UP" ? "ONLINE" : "OFFLINE"}
              valueStyle={{ color: duckdb.status === "UP" ? "#34D399" : "#F87171", fontWeight: 700 }}
              prefix={<DatabaseOutlined />}
            />
            <div style={{ marginTop: 8, fontSize: 11, color: "#64748B" }}>
              Latency: {duckdb.latencyMs || 0}ms (Query Guarded)
            </div>
          </Card>
        </Col>

        <Col xs={24} sm={12} lg={6}>
          <Card
            style={{
              background: "#161922",
              border: "1px solid rgba(212, 168, 83, 0.15)",
              borderRadius: 8,
            }}
          >
            <Statistic
              title={<span style={{ color: "#94A3B8" }}>Memory Limit</span>}
              value={duckdb.maxMemory || "4GB"}
              valueStyle={{ color: "#D4A853", fontWeight: 700 }}
              prefix={<HeartOutlined />}
            />
            <div style={{ marginTop: 8, fontSize: 11, color: "#64748B" }}>
              Threads allocated: {duckdb.threads || 4} cores
            </div>
          </Card>
        </Col>

        <Col xs={24} sm={12} lg={6}>
          <Card
            style={{
              background: "#161922",
              border: "1px solid rgba(212, 168, 83, 0.15)",
              borderRadius: 8,
            }}
          >
            <Statistic
              title={<span style={{ color: "#94A3B8" }}>Out-of-Core Spill Size</span>}
              value={duckdb.spillSizeFormatted || "0.00 MB"}
              valueStyle={{ color: "#60A5FA", fontWeight: 700 }}
              prefix={<HddOutlined />}
            />
            <div style={{ marginTop: 8, fontSize: 11, color: "#64748B" }}>
              Disk spill ready for 10GB+ scale
            </div>
          </Card>
        </Col>

        <Col xs={24} sm={12} lg={6}>
          <Card
            style={{
              background: "#161922",
              border: "1px solid rgba(212, 168, 83, 0.15)",
              borderRadius: 8,
            }}
          >
            <Statistic
              title={<span style={{ color: "#94A3B8" }}>Host Memory Usage</span>}
              value={system.usedMemoryPct || 0}
              suffix="%"
              valueStyle={{ color: (system.usedMemoryPct || 0) > 85 ? "#F87171" : "#34D399", fontWeight: 700 }}
              prefix={<CloudServerOutlined />}
            />
            <Progress
              percent={system.usedMemoryPct || 0}
              showInfo={false}
              strokeColor="#D4A853"
              size="small"
              style={{ marginTop: 8 }}
            />
          </Card>
        </Col>
      </Row>

      {/* Engine & Storage Telemetry Details */}
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={12}>
          <Card
            title={<span style={{ color: "#F1F5F9", fontWeight: 600 }}>DuckDB Persistent Engine Config</span>}
            style={{
              background: "#161922",
              border: "1px solid rgba(212, 168, 83, 0.15)",
              borderRadius: 8,
              height: "100%",
            }}
          >
            <Descriptions column={1} bordered size="small">
              <Descriptions.Item label={<span style={{ color: "#94A3B8" }}>Database Storage Path</span>}>
                <span style={{ fontFamily: "monospace", color: "#E2E8F0" }}>{duckdb.dbPath || "./data/gaungnusa.duckdb"}</span>
              </Descriptions.Item>
              <Descriptions.Item label={<span style={{ color: "#94A3B8" }}>Temp Disk Spill Directory</span>}>
                <span style={{ fontFamily: "monospace", color: "#E2E8F0" }}>{duckdb.tempDir || "./data/duckdb_temp"}</span>
              </Descriptions.Item>
              <Descriptions.Item label={<span style={{ color: "#94A3B8" }}>Out-of-Core Spill Limit</span>}>
                <Tag color="gold">4GB Max Memory</Tag>
              </Descriptions.Item>
              <Descriptions.Item label={<span style={{ color: "#94A3B8" }}>Query Guard Timeout</span>}>
                <Tag color="blue">60,000 ms Default</Tag>
              </Descriptions.Item>
              <Descriptions.Item label={<span style={{ color: "#94A3B8" }}>Parquet Spill Compression</span>}>
                <Tag color="cyan">SNAPPY Columnar</Tag>
              </Descriptions.Item>
            </Descriptions>
          </Card>
        </Col>

        <Col xs={24} lg={12}>
          <Card
            title={<span style={{ color: "#F1F5F9", fontWeight: 600 }}>Infrastructure & Lakehouse Services</span>}
            style={{
              background: "#161922",
              border: "1px solid rgba(212, 168, 83, 0.15)",
              borderRadius: 8,
              height: "100%",
            }}
          >
            <Descriptions column={1} bordered size="small">
              <Descriptions.Item label={<span style={{ color: "#94A3B8" }}>PostgreSQL Metadata</span>}>
                <Tag color={postgres.status === "UP" ? "green" : "red"}>
                  {postgres.status === "UP" ? "CONNECTED" : "DISCONNECTED"}
                </Tag>
                <span style={{ fontSize: 12, color: "#64748B", marginLeft: 8 }}>
                  Latency: {postgres.latencyMs || 0}ms
                </span>
              </Descriptions.Item>
              <Descriptions.Item label={<span style={{ color: "#94A3B8" }}>MinIO Object Storage</span>}>
                <Tag color="green">ONLINE</Tag>
                <span style={{ fontSize: 12, color: "#64748B", marginLeft: 8 }}>
                  {minio.endpoint}
                </span>
              </Descriptions.Item>
              <Descriptions.Item label={<span style={{ color: "#94A3B8" }}>MinIO Lakehouse Buckets</span>}>
                <Space wrap direction="horizontal" size={[4, 4]}>
                  {minio.buckets?.map((b: string) => (
                    <Tag key={b} color="purple">{b}</Tag>
                  ))}
                </Space>
              </Descriptions.Item>
              <Descriptions.Item label={<span style={{ color: "#94A3B8" }}>Host OS Platform</span>}>
                <span style={{ color: "#E2E8F0" }}>{system.platform} ({system.cpus} Cores)</span>
              </Descriptions.Item>
              <Descriptions.Item label={<span style={{ color: "#94A3B8" }}>System RAM Allocated</span>}>
                <span style={{ color: "#E2E8F0" }}>
                  {system.totalMemoryMb ? (system.totalMemoryMb / 1024).toFixed(1) + " GB Total" : "N/A"}
                </span>
              </Descriptions.Item>
            </Descriptions>
          </Card>
        </Col>
      </Row>
    </div>
  );
}
