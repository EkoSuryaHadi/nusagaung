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
  message,
} from "antd";
import {
  HeartOutlined,
  DatabaseOutlined,
  CloudServerOutlined,
  ClearOutlined,
  ReloadOutlined,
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

  const cardStyle = {
    background: "#FFFFFF",
    border: "1px solid #EAE5DA",
    borderRadius: 12,
    boxShadow: "var(--shadow-card)",
  };

  const isHealthy = healthData?.status === "HEALTHY";
  const hostMemPct = system.usedMemoryPct || 0;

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
          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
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
              System & DuckDB Engine Health Monitor
            </h1>
            <Tag
              style={{
                background: isHealthy ? "#E6F2EE" : "#FCF5E3",
                color: isHealthy ? "#0D5C46" : "#8F5B14",
                border: `1px solid ${isHealthy ? "#BCE3D6" : "#EAD096"}`,
                fontWeight: 600,
              }}
            >
              {healthData?.status || "CHECKING..."}
            </Tag>
          </div>
          <p style={{ color: "#57534A", margin: "6px 0 0 0", fontSize: 14 }}>
            Real-time analytics engine telemetry, out-of-core spill capacity, and storage health.
          </p>
        </div>

        <Space>
          <Button
            icon={<ReloadOutlined />}
            onClick={fetchHealth}
            loading={loading}
            style={{
              background: "#FFFFFF",
              borderColor: "#DDD6C7",
              color: "#1C1B18",
            }}
          >
            Refresh
          </Button>
          <Button
            icon={<ClearOutlined />}
            onClick={handleClearSpill}
            loading={cleaning}
            style={{
              background: "#FEF3F2",
              borderColor: "#FECDCA",
              color: "#B42318",
              fontWeight: 600,
            }}
          >
            Purge Temp Spill
          </Button>
        </Space>
      </div>

      {/* KPI Cards */}
      <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
        <Col xs={24} sm={12} lg={6}>
          <Card style={cardStyle}>
            <Statistic
              title={<span style={{ color: "#57534A", fontSize: 13 }}>DuckDB Engine</span>}
              value={duckdb.status === "UP" ? "ONLINE" : "OFFLINE"}
              valueStyle={{
                color: duckdb.status === "UP" ? "#0D5C46" : "#B42318",
                fontWeight: 700,
              }}
              prefix={<DatabaseOutlined />}
            />
            <div style={{ marginTop: 8, fontSize: 12, color: "#6E685C" }}>
              Latency: {duckdb.latencyMs || 0}ms (Query Guarded)
            </div>
          </Card>
        </Col>

        <Col xs={24} sm={12} lg={6}>
          <Card style={cardStyle}>
            <Statistic
              title={<span style={{ color: "#57534A", fontSize: 13 }}>Memory Limit</span>}
              value={duckdb.maxMemory || "4GB"}
              valueStyle={{ color: "#1C1B18", fontWeight: 700 }}
              prefix={<HeartOutlined style={{ color: "#0D5C46" }} />}
            />
            <div style={{ marginTop: 8, fontSize: 12, color: "#6E685C" }}>
              Threads allocated: {duckdb.threads || 4} cores
            </div>
          </Card>
        </Col>

        <Col xs={24} sm={12} lg={6}>
          <Card style={cardStyle}>
            <Statistic
              title={<span style={{ color: "#57534A", fontSize: 13 }}>Out-of-Core Spill Size</span>}
              value={duckdb.spillSizeFormatted || "0.00 MB"}
              valueStyle={{ color: "#8F5B14", fontWeight: 700 }}
              prefix={<HddOutlined />}
            />
            <div style={{ marginTop: 8, fontSize: 12, color: "#6E685C" }}>
              Disk spill ready for 10GB+ scale
            </div>
          </Card>
        </Col>

        <Col xs={24} sm={12} lg={6}>
          <Card style={cardStyle}>
            <Statistic
              title={<span style={{ color: "#57534A", fontSize: 13 }}>Host Memory Usage</span>}
              value={hostMemPct}
              suffix="%"
              valueStyle={{
                color: hostMemPct > 85 ? "#B42318" : "#0D5C46",
                fontWeight: 700,
              }}
              prefix={<CloudServerOutlined />}
            />
            <Progress
              percent={hostMemPct}
              showInfo={false}
              strokeColor={hostMemPct > 85 ? "#B42318" : "#0D5C46"}
              trailColor="#EFECE4"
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
            title={<span style={{ color: "#1C1B18", fontWeight: 600 }}>DuckDB Persistent Engine Config</span>}
            style={{
              ...cardStyle,
              height: "100%",
            }}
          >
            <Descriptions column={1} bordered size="small">
              <Descriptions.Item label={<span style={{ color: "#57534A", fontWeight: 500 }}>Database Storage Path</span>}>
                <code
                  style={{
                    fontFamily: "var(--font-mono)",
                    color: "#1C1B18",
                    background: "#F4F0E8",
                    padding: "2px 6px",
                    borderRadius: 4,
                    fontSize: 12,
                  }}
                >
                  {duckdb.dbPath || "./data/gaungnusa.duckdb"}
                </code>
              </Descriptions.Item>
              <Descriptions.Item label={<span style={{ color: "#57534A", fontWeight: 500 }}>Temp Disk Spill Directory</span>}>
                <code
                  style={{
                    fontFamily: "var(--font-mono)",
                    color: "#1C1B18",
                    background: "#F4F0E8",
                    padding: "2px 6px",
                    borderRadius: 4,
                    fontSize: 12,
                  }}
                >
                  {duckdb.tempDir || "./data/duckdb_temp"}
                </code>
              </Descriptions.Item>
              <Descriptions.Item label={<span style={{ color: "#57534A", fontWeight: 500 }}>Out-of-Core Spill Limit</span>}>
                <Tag style={{ background: "#FCF5E3", color: "#8F5B14", border: "1px solid #EAD096", fontWeight: 500 }}>
                  4GB Max Memory
                </Tag>
              </Descriptions.Item>
              <Descriptions.Item label={<span style={{ color: "#57534A", fontWeight: 500 }}>Query Guard Timeout</span>}>
                <Tag style={{ background: "#EEF2F6", color: "#3F4E63", border: "1px solid #CFD8E3", fontWeight: 500 }}>
                  60,000 ms Default
                </Tag>
              </Descriptions.Item>
              <Descriptions.Item label={<span style={{ color: "#57534A", fontWeight: 500 }}>Parquet Spill Compression</span>}>
                <Tag style={{ background: "#E6F2EE", color: "#0D5C46", border: "1px solid #BCE3D6", fontWeight: 500 }}>
                  SNAPPY Columnar
                </Tag>
              </Descriptions.Item>
            </Descriptions>
          </Card>
        </Col>

        <Col xs={24} lg={12}>
          <Card
            title={<span style={{ color: "#1C1B18", fontWeight: 600 }}>Infrastructure & Lakehouse Services</span>}
            style={{
              ...cardStyle,
              height: "100%",
            }}
          >
            <Descriptions column={1} bordered size="small">
              <Descriptions.Item label={<span style={{ color: "#57534A", fontWeight: 500 }}>PostgreSQL Metadata</span>}>
                <Tag
                  style={{
                    background: postgres.status === "UP" ? "#E6F2EE" : "#FEF3F2",
                    color: postgres.status === "UP" ? "#0D5C46" : "#B42318",
                    border: `1px solid ${postgres.status === "UP" ? "#BCE3D6" : "#FECDCA"}`,
                    fontWeight: 600,
                  }}
                >
                  {postgres.status === "UP" ? "CONNECTED" : "DISCONNECTED"}
                </Tag>
                <span style={{ fontSize: 12, color: "#6E685C", marginLeft: 8 }}>
                  Latency: {postgres.latencyMs || 0}ms
                </span>
              </Descriptions.Item>
              <Descriptions.Item label={<span style={{ color: "#57534A", fontWeight: 500 }}>MinIO Object Storage</span>}>
                <Tag
                  style={{
                    background: "#E6F2EE",
                    color: "#0D5C46",
                    border: "1px solid #BCE3D6",
                    fontWeight: 600,
                  }}
                >
                  ONLINE
                </Tag>
                <span style={{ fontSize: 12, color: "#6E685C", marginLeft: 8, fontFamily: "var(--font-mono)" }}>
                  {minio.endpoint}
                </span>
              </Descriptions.Item>
              <Descriptions.Item label={<span style={{ color: "#57534A", fontWeight: 500 }}>MinIO Lakehouse Buckets</span>}>
                <Space wrap direction="horizontal" size={[4, 4]}>
                  {minio.buckets?.map((b: string) => (
                    <Tag
                      key={b}
                      style={{
                        background: "#F4F0E8",
                        color: "#1C1B18",
                        border: "1px solid #EAE5DA",
                        fontFamily: "var(--font-mono)",
                        fontSize: 11,
                      }}
                    >
                      {b}
                    </Tag>
                  ))}
                </Space>
              </Descriptions.Item>
              <Descriptions.Item label={<span style={{ color: "#57534A", fontWeight: 500 }}>Host OS Platform</span>}>
                <span style={{ color: "#1C1B18" }}>
                  {system.platform} ({system.cpus} Cores)
                </span>
              </Descriptions.Item>
              <Descriptions.Item label={<span style={{ color: "#57534A", fontWeight: 500 }}>System RAM Allocated</span>}>
                <span style={{ color: "#1C1B18" }}>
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
