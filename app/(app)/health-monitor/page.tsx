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
  Modal,
  message,
} from "antd";
import ErrorState from "@/components/ui/ErrorState";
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
  const [loadError, setLoadError] = useState(false);
  const [modal, modalHolder] = Modal.useModal();

  const fetchHealth = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/health-monitor");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setHealthData(await res.json());
      setLoadError(false);
    } catch {
      // Status lama tidak lagi bisa dipercaya, jadi jangan ditampilkan sebagai kondisi sekarang.
      setHealthData(null);
      setLoadError(true);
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
        message.success(data.message || "Direktori spill sementara DuckDB dikosongkan!");
        fetchHealth();
      } else {
        message.error("Gagal mengosongkan direktori spill");
      }
    } catch (e: any) {
      message.error(e.message);
    } finally {
      setCleaning(false);
    }
  };

  const confirmClearSpill = () =>
    modal.confirm({
      title: "Kosongkan direktori spill?",
      content: "Query besar yang sedang berjalan bisa gagal karena file sementaranya dihapus.",
      okText: "Kosongkan",
      cancelText: "Batal",
      okButtonProps: { danger: true },
      onOk: handleClearSpill,
    });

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

  // Penyimpanan yang mati juga berarti sistem tidak sehat, walau API hanya menilai DuckDB dan PostgreSQL.
  const isHealthy = healthData?.status === "HEALTHY" && minio.status === "UP";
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
              Monitor Kesehatan Sistem & Mesin DuckDB
            </h1>
            <Tag
              style={{
                background: isHealthy ? "#E6F2EE" : "#FCF5E3",
                color: isHealthy ? "#0D5C46" : "#8F5B14",
                border: `1px solid ${isHealthy ? "#BCE3D6" : "#EAD096"}`,
                fontWeight: 600,
              }}
            >
              {healthData ? (isHealthy ? "Sehat" : "Perlu perhatian") : loadError ? "Tidak diketahui" : "Memeriksa…"}
            </Tag>
          </div>
          <p style={{ color: "#57534A", margin: "6px 0 0 0", fontSize: 14 }}>
            Telemetri mesin analitik, kapasitas spill, dan kesehatan penyimpanan secara real-time.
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
            Muat Ulang
          </Button>
          <Button
            icon={<ClearOutlined />}
            onClick={confirmClearSpill}
            disabled={!healthData}
            loading={cleaning}
            style={{
              background: "#FEF3F2",
              borderColor: "#FECDCA",
              color: "#B42318",
              fontWeight: 600,
            }}
          >
            Kosongkan Spill
          </Button>
        </Space>
      </div>

      {modalHolder}
      {!healthData ? (
        loadError ? (
          <ErrorState
            title="Status sistem tidak dapat dimuat"
            message="Kondisi layanan saat ini tidak diketahui. Halaman mencoba lagi setiap 10 detik."
            onRetry={fetchHealth}
            retrying={loading}
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4" aria-busy="true">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="skeleton" style={{ height: 128, borderRadius: 12 }} />
            ))}
          </div>
        )
      ) : (
      <>
      {/* KPI Cards */}
      <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
        <Col xs={24} sm={12} lg={6}>
          <Card style={cardStyle}>
            <Statistic
              title={<span style={{ color: "#57534A", fontSize: 13 }}>Mesin DuckDB</span>}
              value={duckdb.status === "UP" ? "ONLINE" : "OFFLINE"}
              valueStyle={{
                color: duckdb.status === "UP" ? "#0D5C46" : "#B42318",
                fontWeight: 700,
              }}
              prefix={<DatabaseOutlined />}
            />
            <div style={{ marginTop: 8, fontSize: 12, color: "#6E685C" }}>
              Latensi: {duckdb.latencyMs || 0}ms (Query Guarded)
            </div>
          </Card>
        </Col>

        <Col xs={24} sm={12} lg={6}>
          <Card style={cardStyle}>
            <Statistic
              title={<span style={{ color: "#57534A", fontSize: 13 }}>Batas Memori</span>}
              value={duckdb.maxMemory || "—"}
              valueStyle={{ color: "#1C1B18", fontWeight: 700 }}
              prefix={<HeartOutlined style={{ color: "#0D5C46" }} />}
            />
            <div style={{ marginTop: 8, fontSize: 12, color: "#6E685C" }}>
              Thread dialokasikan: {duckdb.threads ?? "—"} inti
            </div>
          </Card>
        </Col>

        <Col xs={24} sm={12} lg={6}>
          <Card style={cardStyle}>
            <Statistic
              title={<span style={{ color: "#57534A", fontSize: 13 }}>Ukuran Spill Disk</span>}
              value={duckdb.spillSizeFormatted || "—"}
              valueStyle={{ color: "#8F5B14", fontWeight: 700 }}
              prefix={<HddOutlined />}
            />
            <div style={{ marginTop: 8, fontSize: 12, color: "#6E685C" }}>
              Spill disk siap untuk skala 10GB+
            </div>
          </Card>
        </Col>

        <Col xs={24} sm={12} lg={6}>
          <Card style={cardStyle}>
            <Statistic
              title={<span style={{ color: "#57534A", fontSize: 13 }}>Pemakaian Memori Host</span>}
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
              aria-label="Pemakaian memori host"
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
            title={<span style={{ color: "#1C1B18", fontWeight: 600 }}>Konfigurasi Mesin DuckDB</span>}
            style={{
              ...cardStyle,
              height: "100%",
            }}
          >
            <Descriptions column={1} bordered size="small">
              <Descriptions.Item label={<span style={{ color: "#57534A", fontWeight: 500 }}>Lokasi Penyimpanan Database</span>}>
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
                  {duckdb.dbPath || "—"}
                </code>
              </Descriptions.Item>
              <Descriptions.Item label={<span style={{ color: "#57534A", fontWeight: 500 }}>Direktori Spill Sementara</span>}>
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
                  {duckdb.tempDir || "—"}
                </code>
              </Descriptions.Item>
            </Descriptions>
          </Card>
        </Col>

        <Col xs={24} lg={12}>
          <Card
            title={<span style={{ color: "#1C1B18", fontWeight: 600 }}>Infrastruktur & Layanan Lakehouse</span>}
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
                  {postgres.status === "UP" ? "TERHUBUNG" : "TERPUTUS"}
                </Tag>
                <span style={{ fontSize: 12, color: "#6E685C", marginLeft: 8 }}>
                  Latensi: {postgres.latencyMs || 0}ms
                </span>
              </Descriptions.Item>
              <Descriptions.Item label={<span style={{ color: "#57534A", fontWeight: 500 }}>MinIO Object Storage</span>}>
                <Tag
                  style={{
                    background: minio.status === "UP" ? "#E6F2EE" : "#FEF3F2",
                    color: minio.status === "UP" ? "#0D5C46" : "#B42318",
                    border: `1px solid ${minio.status === "UP" ? "#BCE3D6" : "#FECDCA"}`,
                    fontWeight: 600,
                  }}
                >
                  {minio.status === "UP" ? "TERHUBUNG" : "TERPUTUS"}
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
                        fontSize: 12,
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
              <Descriptions.Item label={<span style={{ color: "#57534A", fontWeight: 500 }}>RAM Sistem</span>}>
                <span style={{ color: "#1C1B18" }}>
                  {system.totalMemoryMb ? (system.totalMemoryMb / 1024).toFixed(1) + " GB Total" : "N/A"}
                </span>
              </Descriptions.Item>
            </Descriptions>
          </Card>
        </Col>
      </Row>
      </>
      )}
    </div>
  );
}
