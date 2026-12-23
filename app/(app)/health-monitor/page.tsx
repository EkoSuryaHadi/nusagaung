"use client";

import { useIsAdmin } from "@/hooks/useIsAdmin";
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
import PageHeader from "@/components/ui/PageHeader";
import { Heart as HeartIcon, Database as DatabaseIcon, Server as ServerIcon, Eraser, RotateCw, HardDrive } from "lucide-react";

export default function HealthMonitorPage() {
  const isAdmin = useIsAdmin();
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
    border: "1px solid var(--border-subtle)",
    borderRadius: 12,
    boxShadow: "var(--shadow-card)",
  };

  // Penyimpanan yang mati juga berarti sistem tidak sehat, walau API hanya menilai DuckDB dan PostgreSQL.
  const isHealthy = healthData?.status === "HEALTHY" && minio.status === "UP";
  const hostMemPct = system.usedMemoryPct || 0;

  return (
    <div style={{ maxWidth: 1400, margin: "0 auto" }} className="page-enter">
      <PageHeader
        title="Kesehatan Mesin"
        description="Kondisi DuckDB, PostgreSQL, dan penyimpanan saat ini. Diperbarui setiap 10 detik."
        badge={
            <Tag
              style={{
                background: isHealthy ? "var(--emerald-tint)" : "var(--gold-tint)",
                color: isHealthy ? "var(--emerald-700)" : "var(--gold-700)",
                border: `1px solid ${isHealthy ? "var(--emerald-border)" : "var(--gold-border)"}`,
                fontWeight: 600,
              }}
            >
              {healthData ? (isHealthy ? "Sehat" : "Perlu perhatian") : loadError ? "Tidak diketahui" : "Memeriksa…"}
            </Tag>
        }
        actions={
          <Space>
            <Button
              icon={<RotateCw size="1em" className="anticon" />}
              onClick={fetchHealth}
              loading={loading}
              style={{
                background: "#FFFFFF",
                borderColor: "var(--border-default)",
                color: "var(--text-primary)",
              }}
            >
              Muat Ulang
            </Button>
            {isAdmin && (
              <Button
                icon={<Eraser size="1em" className="anticon" />}
                onClick={confirmClearSpill}
                disabled={!healthData}
                loading={cleaning}
                style={{
                  background: "var(--danger-tint)",
                  borderColor: "var(--danger-border)",
                  color: "var(--danger-700)",
                  fontWeight: 600,
                }}
              >
                Kosongkan Spill
              </Button>
            )}
          </Space>
        }
      />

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
              title={<span style={{ color: "var(--text-secondary)", fontSize: 13 }}>Mesin DuckDB</span>}
              value={duckdb.status === "UP" ? "Aktif" : "Mati"}
              valueStyle={{
                color: duckdb.status === "UP" ? "var(--emerald-700)" : "var(--danger-700)",
                fontWeight: 700,
              }}
              prefix={<DatabaseIcon size="1em" className="anticon" />}
            />
            <div style={{ marginTop: 8, fontSize: 12, color: "var(--text-muted)" }}>
              Latensi: {duckdb.latencyMs ?? "—"} ms
            </div>
          </Card>
        </Col>

        <Col xs={24} sm={12} lg={6}>
          <Card style={cardStyle}>
            <Statistic
              title={<span style={{ color: "var(--text-secondary)", fontSize: 13 }}>Batas Memori</span>}
              value={duckdb.maxMemory || "—"}
              valueStyle={{ color: "var(--text-primary)", fontWeight: 700 }}
              prefix={<HeartIcon size="1em" className="anticon" style={{ color: "var(--emerald-700)" }} />}
            />
            <div style={{ marginTop: 8, fontSize: 12, color: "var(--text-muted)" }}>
              Thread dialokasikan: {duckdb.threads ?? "—"} inti
            </div>
          </Card>
        </Col>

        <Col xs={24} sm={12} lg={6}>
          <Card style={cardStyle}>
            <Statistic
              title={<span style={{ color: "var(--text-secondary)", fontSize: 13 }}>Ukuran Spill Disk</span>}
              value={duckdb.spillSizeFormatted || "—"}
              valueStyle={{ color: "var(--gold-700)", fontWeight: 700 }}
              prefix={<HardDrive size="1em" className="anticon" />}
            />
            <div style={{ marginTop: 8, fontSize: 12, color: "var(--text-muted)" }}>
              File sementara untuk query besar
            </div>
          </Card>
        </Col>

        <Col xs={24} sm={12} lg={6}>
          <Card style={cardStyle}>
            <Statistic
              title={<span style={{ color: "var(--text-secondary)", fontSize: 13 }}>Pemakaian Memori Host</span>}
              value={hostMemPct}
              suffix="%"
              valueStyle={{
                color: hostMemPct > 85 ? "var(--danger-700)" : "var(--emerald-700)",
                fontWeight: 700,
              }}
              prefix={<ServerIcon size="1em" className="anticon" />}
            />
            <Progress
              percent={hostMemPct}
              showInfo={false}
              aria-label="Pemakaian memori host"
              strokeColor={hostMemPct > 85 ? "var(--danger-700)" : "var(--emerald-700)"}
              trailColor="var(--bg-subtle)"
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
            title={<span style={{ color: "var(--text-primary)", fontWeight: 600 }}>Konfigurasi Mesin DuckDB</span>}
            style={{
              ...cardStyle,
              height: "100%",
            }}
          >
            <Descriptions column={1} bordered size="small">
              <Descriptions.Item label={<span style={{ color: "var(--text-secondary)", fontWeight: 500 }}>Lokasi Penyimpanan Database</span>}>
                <code
                  style={{
                    fontFamily: "var(--font-mono)",
                    color: "var(--text-primary)",
                    background: "var(--bg-sidebar)",
                    padding: "2px 6px",
                    borderRadius: 4,
                    fontSize: 12,
                  }}
                >
                  {duckdb.dbPath || "—"}
                </code>
              </Descriptions.Item>
              <Descriptions.Item label={<span style={{ color: "var(--text-secondary)", fontWeight: 500 }}>Direktori Spill Sementara</span>}>
                <code
                  style={{
                    fontFamily: "var(--font-mono)",
                    color: "var(--text-primary)",
                    background: "var(--bg-sidebar)",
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
            title={<span style={{ color: "var(--text-primary)", fontWeight: 600 }}>Infrastruktur & Layanan Lakehouse</span>}
            style={{
              ...cardStyle,
              height: "100%",
            }}
          >
            <Descriptions column={1} bordered size="small">
              <Descriptions.Item label={<span style={{ color: "var(--text-secondary)", fontWeight: 500 }}>PostgreSQL Metadata</span>}>
                <Tag
                  style={{
                    background: postgres.status === "UP" ? "var(--emerald-tint)" : "var(--danger-tint)",
                    color: postgres.status === "UP" ? "var(--emerald-700)" : "var(--danger-700)",
                    border: `1px solid ${postgres.status === "UP" ? "var(--emerald-border)" : "var(--danger-border)"}`,
                    fontWeight: 600,
                  }}
                >
                  {postgres.status === "UP" ? "Terhubung" : "Terputus"}
                </Tag>
                <span style={{ fontSize: 12, color: "var(--text-muted)", marginLeft: 8 }}>
                  Latensi: {postgres.latencyMs ?? "—"} ms
                </span>
              </Descriptions.Item>
              <Descriptions.Item label={<span style={{ color: "var(--text-secondary)", fontWeight: 500 }}>MinIO Object Storage</span>}>
                <Tag
                  style={{
                    background: minio.status === "UP" ? "var(--emerald-tint)" : "var(--danger-tint)",
                    color: minio.status === "UP" ? "var(--emerald-700)" : "var(--danger-700)",
                    border: `1px solid ${minio.status === "UP" ? "var(--emerald-border)" : "var(--danger-border)"}`,
                    fontWeight: 600,
                  }}
                >
                  {minio.status === "UP" ? "Terhubung" : "Terputus"}
                </Tag>
                <span style={{ fontSize: 12, color: "var(--text-muted)", marginLeft: 8, fontFamily: "var(--font-mono)" }}>
                  {minio.endpoint}
                </span>
              </Descriptions.Item>
              <Descriptions.Item label={<span style={{ color: "var(--text-secondary)", fontWeight: 500 }}>Bucket MinIO</span>}>
                <Space wrap direction="horizontal" size={[4, 4]}>
                  {minio.buckets?.map((b: string) => (
                    <Tag
                      key={b}
                      style={{
                        background: "var(--bg-sidebar)",
                        color: "var(--text-primary)",
                        border: "1px solid var(--border-subtle)",
                        fontFamily: "var(--font-mono)",
                        fontSize: 12,
                      }}
                    >
                      {b}
                    </Tag>
                  ))}
                </Space>
              </Descriptions.Item>
              <Descriptions.Item label={<span style={{ color: "var(--text-secondary)", fontWeight: 500 }}>Sistem operasi</span>}>
                <span style={{ color: "var(--text-primary)" }}>
                  {system.platform} ({system.cpus} inti)
                </span>
              </Descriptions.Item>
              <Descriptions.Item label={<span style={{ color: "var(--text-secondary)", fontWeight: 500 }}>RAM Sistem</span>}>
                <span style={{ color: "var(--text-primary)" }}>
                  {system.totalMemoryMb ? (system.totalMemoryMb / 1024).toFixed(1) + " GB" : "—"}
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
