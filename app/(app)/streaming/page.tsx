"use client";

import React, { useState, useEffect, useRef } from "react";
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
  ThunderboltOutlined,
  CloudUploadOutlined,
  DashboardOutlined,
  PlayCircleOutlined,
  PauseCircleOutlined,
  SendOutlined,
  SyncOutlined,
} from "@ant-design/icons";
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
    interval: `T-${throughputHistory.length - idx}`,
    eps: val,
  }));

  const tableColumns = [
    {
      title: "Waktu",
      dataIndex: "timestamp",
      key: "timestamp",
      width: 130,
      render: (text: string) => (
        <span style={{ fontFamily: "var(--font-mono)", color: "#6E685C", fontSize: 12 }}>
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
            background: "#FCF5E3",
            color: "#8F5B14",
            border: "1px solid #EAD096",
            fontWeight: 600,
          }}
        >
          {event}
        </Tag>
      ),
    },
    {
      title: "Source",
      dataIndex: "source",
      key: "source",
      width: 160,
      render: (source: string) => (
        <Tag
          style={{
            background: "#E6F2EE",
            color: "#0D5C46",
            border: "1px solid #BCE3D6",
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
            color: "#1C1B18",
            background: "#F4F0E8",
            border: "1px solid #EAE5DA",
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
              Monitor Streaming Real-Time
            </h1>
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "3px 10px",
                borderRadius: 999,
                background: "#E6F2EE",
                border: "1px solid #BCE3D6",
              }}
            >
              <Badge
                status="processing"
                color="#0D5C46"
                text={
                  <span style={{ color: "#0D5C46", fontWeight: 600, fontSize: 12, letterSpacing: "0.04em" }}>
                    BUS INGEST LANGSUNG
                  </span>
                }
              />
            </span>
          </div>
          <p style={{ color: "#57534A", margin: "6px 0 0 0", fontSize: 14 }}>
            Gateway micro-batching ke MinIO Bronze S3 dengan telemetri WebSocket.
          </p>
        </div>

        <Space>
          <Button
            icon={isPaused ? <PlayCircleOutlined /> : <PauseCircleOutlined />}
            onClick={() => setIsPaused(!isPaused)}
            style={{
              background: "#FFFFFF",
              borderColor: "#DDD6C7",
              color: "#1C1B18",
            }}
          >
            {isPaused ? "Lanjutkan Ticker" : "Jeda Ticker"}
          </Button>
          <Button
            type="primary"
            icon={<SendOutlined />}
            onClick={() => setIsTestModalOpen(true)}
            style={{
              background: "#0D5C46",
              borderColor: "#0D5C46",
              color: "#FFFFFF",
              fontWeight: 600,
            }}
          >
            Kirim Event Uji
          </Button>
        </Space>
      </div>

      {/* KPI Cards */}
      <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
        <Col xs={24} sm={12} lg={6}>
          <Card style={cardStyle}>
            <Statistic
              title={<span style={{ color: "#57534A", fontSize: 13 }}>Laju (EPS)</span>}
              value={telemetry.eventsPerSecond}
              suffix={<span style={{ fontSize: 14, color: "#0D5C46" }}>evt/s</span>}
              valueStyle={{ color: "#0D5C46", fontWeight: 700 }}
              prefix={<ThunderboltOutlined />}
            />
            <div style={{ marginTop: 8, fontSize: 12, color: "#6E685C" }}>
              Laju ingest per 1 detik
            </div>
          </Card>
        </Col>

        <Col xs={24} sm={12} lg={6}>
          <Card style={cardStyle}>
            <Statistic
              title={<span style={{ color: "#57534A", fontSize: 13 }}>Buffer Memori</span>}
              value={bufferStatus.queueLength}
              suffix={<span style={{ fontSize: 14, color: "#6E685C" }}>/ {bufferStatus.maxRecords}</span>}
              valueStyle={{ color: "#8F5B14", fontWeight: 700 }}
              prefix={<DashboardOutlined />}
            />
            <div style={{ marginTop: 8, fontSize: 12, color: "#6E685C" }}>
              Ditulis tiap 5.000 ms atau 5 ribu record
            </div>
          </Card>
        </Col>

        <Col xs={24} sm={12} lg={6}>
          <Card style={cardStyle}>
            <Statistic
              title={<span style={{ color: "#57534A", fontSize: 13 }}>Total Record Tersimpan</span>}
              value={bufferStatus.totalFlushed}
              valueStyle={{ color: "#1C1B18", fontWeight: 700 }}
              prefix={<CloudUploadOutlined style={{ color: "#0D5C46" }} />}
            />
            <div style={{ marginTop: 8, fontSize: 12, color: "#6E685C" }}>
              Diarsipkan ke Parquet S3 Bronze
            </div>
          </Card>
        </Col>

        <Col xs={24} sm={12} lg={6}>
          <Card style={cardStyle}>
            <Statistic
              title={<span style={{ color: "#57534A", fontSize: 13 }}>Pendengar Stream Aktif</span>}
              value={telemetry.activeSubscribers}
              valueStyle={{ color: "#3F4E63", fontWeight: 700 }}
              prefix={<SyncOutlined spin={!isPaused} style={{ color: "#0D5C46" }} />}
            />
            <div style={{ marginTop: 8, fontSize: 12, color: "#6E685C" }}>
              Kanal WebSocket & SSE
            </div>
          </Card>
        </Col>
      </Row>

      {/* Real-time Throughput AreaChart Visualization */}
      <Card
        title={
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ color: "#1C1B18", fontSize: 15, fontWeight: 600 }}>
              Aktivitas Laju Ingest (20 Interval Terakhir)
            </span>
            <Tag
              style={
                connection === "offline"
                  ? { background: "#FEF3F2", color: "#B42318", border: "1px solid #FECDCA", fontWeight: 600 }
                  : { background: "#E6F2EE", color: "#0D5C46", border: "1px solid #BCE3D6", fontWeight: 600 }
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
                  <stop offset="5%" stopColor="#0D5C46" stopOpacity={0.22} />
                  <stop offset="95%" stopColor="#E6F2EE" stopOpacity={0.05} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_STROKE} />
              <XAxis dataKey="interval" tick={CHART_AXIS_TICK} stroke={CHART_GRID_STROKE} />
              <YAxis tick={CHART_AXIS_TICK} stroke={CHART_GRID_STROKE} allowDecimals={false} />
              <RechartsTooltip
                contentStyle={CHART_TOOLTIP_STYLE}
                formatter={(val: any) => [`${val} events/sec`, "Throughput"]}
              />
              <Area
                type="monotone"
                dataKey="eps"
                stroke="#0D5C46"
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
            <span style={{ color: "#1C1B18", fontSize: 15, fontWeight: 600 }}>
              Ticker Event Streaming
            </span>
            <span style={{ fontSize: 12, color: "#6E685C" }}>
              Menampilkan {events.length} event terbaru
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
          <span style={{ fontFamily: "var(--font-display)", fontSize: 20, color: "#1C1B18" }}>
            Kirim Event Simulasi
          </span>
        }
        open={isTestModalOpen}
        onCancel={() => setIsTestModalOpen(false)}
        footer={null}
        styles={{
          content: {
            background: "#FFFFFF",
            border: "1px solid #EAE5DA",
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
            label={<span style={{ color: "#57534A", fontWeight: 500 }}>Nama Event</span>}
            rules={[{ required: true, message: "Isi nama event" }]}
          >
            <Input placeholder="misal: USER_LOGIN, SENSOR_READING" />
          </Form.Item>

          <Form.Item
            name="source"
            label={<span style={{ color: "#57534A", fontWeight: 500 }}>Source</span>}
          >
            <Input placeholder="misal: mobile_app, iot_hub" />
          </Form.Item>

          <Form.Item
            name="payload"
            label={<span style={{ color: "#57534A", fontWeight: 500 }}>Payload JSON</span>}
          >
            <Input.TextArea
              rows={4}
              placeholder="Payload JSON yang valid"
              style={{
                fontFamily: "var(--font-mono)",
                background: "#F4F0E8",
                color: "#1C1B18",
                borderColor: "#EAE5DA",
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
                  background: "#0D5C46",
                  borderColor: "#0D5C46",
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
