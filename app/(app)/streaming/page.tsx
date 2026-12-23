"use client";

import CanMutate from "@/components/CanMutate";
import React, { useState, useEffect, useRef } from "react";
import PageHeader from "@/components/ui/PageHeader";
import {
  Card,
  Row,
  Col,
  Statistic,
  Table,
  Tag,
  Button,
  Space,
  Input,
  Modal,
  Form,
  Badge,
  message,
} from "antd";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  ResponsiveContainer,
  CHART_TOOLTIP_STYLE,
  CHART_AXIS_TICK,
  CHART_GRID_STROKE,
} from "@/components/charts";
import { Zap as ZapIcon, CloudUpload, Gauge as GaugeIcon, CirclePlay, CirclePause, Send as SendIcon, RefreshCw } from "lucide-react";

interface StreamEventItem {
  id: string;
  event: string;
  source: string;
  payload: Record<string, any>;
  timestamp: string;
}

export default function StreamingMonitorPage() {
  const [telemetry, setTelemetry] = useState({
    eventsPerSecond: 0,
    activeSubscribers: 1,
    uptimeSeconds: 0,
    totalBroadcasted: 0,
  });

  const [bufferStatus, setBufferStatus] = useState({
    queueLength: 0,
    totalIngested: 0,
    totalFlushed: 0,
    maxRecords: 5000,
    lastFlushTime: null as string | null,
    lastS3Path: null as string | null,
  });

  const [events, setEvents] = useState<StreamEventItem[]>([]);
  const [connection, setConnection] = useState<"checking" | "online" | "offline">("checking");
  const [isPaused, setIsPaused] = useState(false);
  const [isTestModalOpen, setIsTestModalOpen] = useState(false);
  const [injecting, setInjecting] = useState(false);
  const [throughputHistory, setThroughputHistory] = useState<number[]>(new Array(20).fill(0));
  const isPausedRef = useRef(isPaused);
  isPausedRef.current = isPaused;

  const [form] = Form.useForm();

  // Poll status & subscribe to SSE
  useEffect(() => {
    // 1. Fetch initial buffer status
    const fetchStatus = async () => {
      try {
        const res = await fetch("/api/sources/stream-ingest");
        if (res.ok) {
          const data = await res.json();
          if (data.bufferStatus) {
            setBufferStatus(data.bufferStatus);
          }
        }

        const streamRes = await fetch("/api/stream");
        if (streamRes.ok) {
          const sData = await streamRes.json();
          if (sData.telemetry) {
            setTelemetry(sData.telemetry);
            setThroughputHistory((prev) => [
              ...prev.slice(1),
              Number(sData.telemetry.eventsPerSecond) || 0,
            ]);
          }
        }
        setConnection(res.ok && streamRes.ok ? "online" : "offline");
      } catch {
        setConnection("offline");
      }
    };

    fetchStatus();
    const interval = setInterval(fetchStatus, 3000);

    // 2. Real-time SSE listener
    let eventSource: EventSource | null = null;
    try {
      eventSource = new EventSource("/api/stream?sse=true");

      eventSource.addEventListener("stream-ingest", (e: MessageEvent) => {
        if (isPausedRef.current) return;
        try {
          const data = JSON.parse(e.data);
          const newItem: StreamEventItem = {
            id: `evt-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
            event: data.event || "UNKNOWN_EVENT",
            source: data.source || "stream_client",
            payload: data.payload || {},
            timestamp: data.timestamp || new Date().toLocaleTimeString(),
          };
          setEvents((prev) => [newItem, ...prev.slice(0, 49)]);
        } catch {}
      });

      eventSource.addEventListener("telemetry", (e: MessageEvent) => {
        try {
          const data = JSON.parse(e.data);
          // Kanal ini juga membawa kabar pipeline yang tidak berisi angka laju.
          if (typeof data.eventsPerSecond === "number") setTelemetry(data);
        } catch {}
      });
    } catch {}

    return () => {
      clearInterval(interval);
      if (eventSource) eventSource.close();
    };
  }, []);

  // Send Test Stream Event
  const handleInjectEvent = async (values: any) => {
    setInjecting(true);
    try {
      let parsedPayload = {};
      try {
        parsedPayload = values.payload ? JSON.parse(values.payload) : { sample: "test_data" };
      } catch {
        parsedPayload = { raw: values.payload };
      }

      const res = await fetch("/api/sources/stream-ingest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          event: values.event || "PAYMENT_PROCESSED",
          source: values.source || "simulated_iot",
          payload: parsedPayload,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        message.success("Event berhasil dikirim!");
        if (data.bufferStatus) setBufferStatus(data.bufferStatus);
        setIsTestModalOpen(false);
        form.resetFields();
      } else {
        message.error("Gagal mengirim event");
      }
    } catch (e: any) {
      message.error(e.message);
    } finally {
      setInjecting(false);
    }
  };

  const chartData = throughputHistory.map((val, idx) => ({
    interval: idx === throughputHistory.length - 1 ? "Kini" : `-${(throughputHistory.length - 1 - idx) * 3} dtk`,
    eps: val,
  }));

  const tableColumns = [
    {
      title: "Waktu",
      dataIndex: "timestamp",
      key: "timestamp",
      width: 130,
      render: (text: string) => (
        <span style={{ fontFamily: "var(--font-mono)", color: "var(--text-muted)", fontSize: 12 }}>
          {text}
        </span>
      ),
    },
    {
      title: "Jenis Event",
      dataIndex: "event",
      key: "event",
      width: 220,
      render: (event: string) => (
        <Tag
          style={{
            background: "var(--gold-tint)",
            color: "var(--gold-700)",
            border: "1px solid var(--gold-border)",
            fontWeight: 600,
          }}
        >
          {event}
        </Tag>
      ),
    },
    {
      title: "Sumber",
      dataIndex: "source",
      key: "source",
      width: 160,
      render: (source: string) => (
        <Tag
          style={{
            background: "var(--emerald-tint)",
            color: "var(--emerald-700)",
            border: "1px solid var(--emerald-border)",
            fontWeight: 500,
          }}
        >
          {source}
        </Tag>
      ),
    },
    {
      title: "Pratinjau Payload",
      dataIndex: "payload",
      key: "payload",
      render: (payload: any) => (
        <div
          style={{
            fontFamily: "var(--font-mono)",
            color: "var(--text-primary)",
            background: "var(--bg-sidebar)",
            border: "1px solid var(--border-subtle)",
            borderRadius: 6,
            padding: "4px 10px",
            fontSize: 12,
            display: "inline-block",
            maxWidth: "100%",
            overflowX: "auto",
          }}
        >
          {JSON.stringify(payload)}
        </div>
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
        title="Monitor Streaming"
        description="Event yang masuk dan ditulis ke Bronze secara berkala."
        actions={
          <Space>
            <Button
              icon={isPaused ? <CirclePlay size="1em" className="anticon" /> : <CirclePause size="1em" className="anticon" />}
              onClick={() => setIsPaused(!isPaused)}
              style={{
                background: "#FFFFFF",
                borderColor: "var(--border-default)",
                color: "var(--text-primary)",
              }}
            >
              {isPaused ? "Lanjutkan" : "Jeda"}
            </Button>
            <CanMutate>
            <Button
              type="primary"
              icon={<SendIcon size="1em" className="anticon" />}
              onClick={() => setIsTestModalOpen(true)}
              style={{
                background: "var(--emerald-700)",
                borderColor: "var(--emerald-700)",
                color: "#FFFFFF",
                fontWeight: 600,
              }}
            >
              Kirim Event Uji
            </Button>
            </CanMutate>
          </Space>
        }
      />

      {/* KPI Cards */}
      <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
        <Col xs={24} sm={12} lg={6}>
          <Card style={cardStyle}>
            <Statistic
              title={<span style={{ color: "var(--text-secondary)", fontSize: 13 }}>Laju</span>}
              value={telemetry.eventsPerSecond}
              suffix={<span style={{ fontSize: 14, color: "var(--emerald-700)" }}>event/dtk</span>}
              valueStyle={{ color: "var(--emerald-700)", fontWeight: 700 }}
              prefix={<ZapIcon size="1em" className="anticon" />}
            />
            <div style={{ marginTop: 8, fontSize: 12, color: "var(--text-muted)" }}>
              Laju ingest per 1 detik
            </div>
          </Card>
        </Col>

        <Col xs={24} sm={12} lg={6}>
          <Card style={cardStyle}>
            <Statistic
              title={<span style={{ color: "var(--text-secondary)", fontSize: 13 }}>Buffer Memori</span>}
              value={bufferStatus.queueLength}
              suffix={<span style={{ fontSize: 14, color: "var(--text-muted)" }}>/ {bufferStatus.maxRecords}</span>}
              valueStyle={{ color: "var(--gold-700)", fontWeight: 700 }}
              prefix={<GaugeIcon size="1em" className="anticon" />}
            />
            <div style={{ marginTop: 8, fontSize: 12, color: "var(--text-muted)" }}>
              Ditulis tiap 5 detik atau 5.000 baris
            </div>
          </Card>
        </Col>

        <Col xs={24} sm={12} lg={6}>
          <Card style={cardStyle}>
            <Statistic
              title={<span style={{ color: "var(--text-secondary)", fontSize: 13 }}>Baris tersimpan</span>}
              value={bufferStatus.totalFlushed}
              valueStyle={{ color: "var(--text-primary)", fontWeight: 700 }}
              prefix={<CloudUpload size="1em" className="anticon" style={{ color: "var(--emerald-700)" }} />}
            />
            <div style={{ marginTop: 8, fontSize: 12, color: "var(--text-muted)" }}>
              Tersimpan di Bronze
            </div>
          </Card>
        </Col>

        <Col xs={24} sm={12} lg={6}>
          <Card style={cardStyle}>
            <Statistic
              title={<span style={{ color: "var(--text-secondary)", fontSize: 13 }}>Klien terhubung</span>}
              value={telemetry.activeSubscribers}
              valueStyle={{ color: "var(--silver-700)", fontWeight: 700 }}
              prefix={<RefreshCw size="1em" className={isPaused ? "anticon" : "anticon animate-spin"} style={{ color: "var(--emerald-700)" }} />}
            />
            <div style={{ marginTop: 8, fontSize: 12, color: "var(--text-muted)" }}>
              Kanal WebSocket & SSE
            </div>
          </Card>
        </Col>
      </Row>

      {/* Real-time Throughput AreaChart Visualization */}
      <Card
        title={
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ color: "var(--text-primary)", fontSize: 15, fontWeight: 600 }}>
              Laju event, 1 menit terakhir
            </span>
            <Tag
              style={
                connection === "offline"
                  ? { background: "var(--danger-tint)", color: "var(--danger-700)", border: "1px solid var(--danger-border)", fontWeight: 600 }
                  : { background: "var(--emerald-tint)", color: "var(--emerald-700)", border: "1px solid var(--emerald-border)", fontWeight: 600 }
              }
            >
              {connection === "online" ? "Terhubung" : connection === "offline" ? "Terputus" : "Memeriksa…"}
            </Tag>
          </div>
        }
        style={{
          ...cardStyle,
          marginBottom: 24,
        }}
      >
        <div style={{ width: "100%", height: 180 }}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
              <defs>
                <linearGradient id="streamThroughputFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="var(--emerald-700)" stopOpacity={0.22} />
                  <stop offset="95%" stopColor="var(--emerald-tint)" stopOpacity={0.05} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_STROKE} />
              <XAxis dataKey="interval" tick={CHART_AXIS_TICK} stroke={CHART_GRID_STROKE} />
              <YAxis tick={CHART_AXIS_TICK} stroke={CHART_GRID_STROKE} allowDecimals={false} />
              <RechartsTooltip
                contentStyle={CHART_TOOLTIP_STYLE}
                formatter={(val: any) => [`${val} event/dtk`, "Laju"]}
              />
              <Area
                type="monotone"
                dataKey="eps"
                stroke="var(--emerald-700)"
                strokeWidth={2.25}
                fill="url(#streamThroughputFill)"
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </Card>

      {/* Real-time Ingestion Feed Table */}
      <Card
        title={
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ color: "var(--text-primary)", fontSize: 15, fontWeight: 600 }}>
              Event terbaru
            </span>
            <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
              {events.length} event
            </span>
          </div>
        }
        style={cardStyle}
      >
        <Table
          dataSource={events}
          columns={tableColumns}
          rowKey="id"
          pagination={{ pageSize: 10 }}
          locale={{ emptyText: "Belum ada event. Kirim event uji untuk melihat data masuk." }}
          size="middle"
        />
      </Card>

      {/* Modal for Ingesting Test Event */}
      <Modal
        title={
          <span style={{ fontFamily: "var(--font-display)", fontSize: 20, color: "var(--text-primary)" }}>
            Kirim Event Simulasi
          </span>
        }
        open={isTestModalOpen}
        onCancel={() => setIsTestModalOpen(false)}
        footer={null}
        styles={{
          content: {
            background: "#FFFFFF",
            border: "1px solid var(--border-subtle)",
            borderRadius: 12,
          },
        }}
      >
        <Form
          form={form}
          layout="vertical"
          onFinish={handleInjectEvent}
          initialValues={{
            event: "ORDER_CREATED",
            source: "payment_gateway",
            payload: JSON.stringify(
              { order_id: "ORD-" + Math.floor(Math.random() * 9000 + 1000), amount: 150000, currency: "IDR" },
              null,
              2
            ),
          }}
        >
          <Form.Item
            name="event"
            label={<span style={{ color: "var(--text-secondary)", fontWeight: 500 }}>Nama Event</span>}
            rules={[{ required: true, message: "Isi nama event" }]}
          >
            <Input placeholder="misal: USER_LOGIN, SENSOR_READING" />
          </Form.Item>

          <Form.Item
            name="source"
            label={<span style={{ color: "var(--text-secondary)", fontWeight: 500 }}>Source</span>}
          >
            <Input placeholder="misal: mobile_app, iot_hub" />
          </Form.Item>

          <Form.Item
            name="payload"
            label={<span style={{ color: "var(--text-secondary)", fontWeight: 500 }}>Payload JSON</span>}
          >
            <Input.TextArea
              rows={4}
              placeholder="Payload JSON yang valid"
              style={{
                fontFamily: "var(--font-mono)",
                background: "var(--bg-sidebar)",
                color: "var(--text-primary)",
                borderColor: "var(--border-subtle)",
              }}
            />
          </Form.Item>

          <Form.Item style={{ marginBottom: 0, textAlign: "right" }}>
            <Space>
              <Button onClick={() => setIsTestModalOpen(false)}>Batal</Button>
              <Button
                type="primary"
                htmlType="submit"
                loading={injecting}
                style={{
                  background: "var(--emerald-700)",
                  borderColor: "var(--emerald-700)",
                  color: "#FFFFFF",
                  fontWeight: 600,
                }}
              >
                Kirim ke Buffer Stream
              </Button>
            </Space>
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
