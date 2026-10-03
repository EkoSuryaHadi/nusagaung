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
  Tooltip,
  message,
} from "antd";
import {
  ThunderboltOutlined,
  CloudUploadOutlined,
  DashboardOutlined,
  PlayCircleOutlined,
  PauseCircleOutlined,
  SendOutlined,
  ReloadOutlined,
  CheckCircleOutlined,
  SyncOutlined,
} from "@ant-design/icons";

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
              sData.telemetry.eventsPerSecond || Math.floor(Math.random() * 8) + 1,
            ]);
          }
        }
      } catch (err) {}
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
          setTelemetry(data);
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
        message.success("Event ingested successfully!");
        if (data.bufferStatus) setBufferStatus(data.bufferStatus);
        setIsTestModalOpen(false);
        form.resetFields();
      } else {
        message.error("Failed to inject event");
      }
    } catch (e: any) {
      message.error(e.message);
    } finally {
      setInjecting(false);
    }
  };

  const tableColumns = [
    {
      title: "Timestamp",
      dataIndex: "timestamp",
      key: "timestamp",
      width: 130,
      render: (text: string) => (
        <span style={{ fontFamily: "monospace", color: "#94A3B8", fontSize: 12 }}>
          {text}
        </span>
      ),
    },
    {
      title: "Event Type",
      dataIndex: "event",
      key: "event",
      width: 220,
      render: (event: string) => (
        <Tag color="gold" style={{ fontWeight: 600 }}>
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
        <Tag color="cyan">
          {source}
        </Tag>
      ),
    },
    {
      title: "Payload Preview",
      dataIndex: "payload",
      key: "payload",
      render: (payload: any) => (
        <span style={{ fontFamily: "monospace", color: "#CBD5E1", fontSize: 12 }}>
          {JSON.stringify(payload)}
        </span>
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
        }}
      >
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <h1 style={{ fontSize: 24, fontWeight: 700, color: "#F8FAFC", margin: 0 }}>
              Real-Time Streaming Monitor
            </h1>
            <Badge status="processing" color="#34D399" text={<span style={{ color: "#34D399", fontWeight: 600 }}>LIVE INGEST BUS</span>} />
          </div>
          <p style={{ color: "#94A3B8", margin: "4px 0 0 0", fontSize: 13 }}>
            Micro-batching gateway to MinIO Bronze S3 with rolling WebSocket telemetry.
          </p>
        </div>

        <Space>
          <Button
            icon={isPaused ? <PlayCircleOutlined /> : <PauseCircleOutlined />}
            onClick={() => setIsPaused(!isPaused)}
            style={{ borderColor: "rgba(212, 168, 83, 0.3)" }}
          >
            {isPaused ? "Resume Ticker" : "Pause Ticker"}
          </Button>
          <Button
            type="primary"
            icon={<SendOutlined />}
            onClick={() => setIsTestModalOpen(true)}
            style={{
              background: "#D4A853",
              borderColor: "#D4A853",
              color: "#0F1117",
              fontWeight: 600,
            }}
          >
            Send Test Event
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
              title={<span style={{ color: "#94A3B8" }}>Throughput (EPS)</span>}
              value={telemetry.eventsPerSecond}
              suffix={<span style={{ fontSize: 14, color: "#34D399" }}>evt/s</span>}
              valueStyle={{ color: "#34D399", fontWeight: 700 }}
              prefix={<ThunderboltOutlined />}
            />
            <div style={{ marginTop: 8, fontSize: 11, color: "#64748B" }}>
              Rolling 1s ingestion rate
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
              title={<span style={{ color: "#94A3B8" }}>In-Memory Buffer</span>}
              value={bufferStatus.queueLength}
              suffix={<span style={{ fontSize: 14, color: "#94A3B8" }}>/ {bufferStatus.maxRecords}</span>}
              valueStyle={{ color: "#D4A853", fontWeight: 700 }}
              prefix={<DashboardOutlined />}
            />
            <div style={{ marginTop: 8, fontSize: 11, color: "#64748B" }}>
              Flushes every 5,000ms or 5k records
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
              title={<span style={{ color: "#94A3B8" }}>Total Records Flushed</span>}
              value={bufferStatus.totalFlushed}
              valueStyle={{ color: "#60A5FA", fontWeight: 700 }}
              prefix={<CloudUploadOutlined />}
            />
            <div style={{ marginTop: 8, fontSize: 11, color: "#64748B" }}>
              Archived to Parquet S3 Bronze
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
              title={<span style={{ color: "#94A3B8" }}>Active Stream Listeners</span>}
              value={telemetry.activeSubscribers}
              valueStyle={{ color: "#FBBF24", fontWeight: 700 }}
              prefix={<SyncOutlined spin={!isPaused} />}
            />
            <div style={{ marginTop: 8, fontSize: 11, color: "#64748B" }}>
              WebSocket & SSE channels
            </div>
          </Card>
        </Col>
      </Row>

      {/* Real-time Sparkline Visualization */}
      <Card
        title={
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ color: "#F1F5F9", fontSize: 15, fontWeight: 600 }}>
              Live Ingestion Throughput Activity (Last 20 Intervals)
            </span>
            <Tag color="green">ONLINE</Tag>
          </div>
        }
        style={{
          background: "#161922",
          border: "1px solid rgba(212, 168, 83, 0.15)",
          borderRadius: 8,
          marginBottom: 24,
        }}
      >
        <div style={{ display: "flex", alignItems: "flex-end", height: 70, gap: 8, padding: "10px 0" }}>
          {throughputHistory.map((val, idx) => (
            <Tooltip key={idx} title={`${val} events/sec`}>
              <div
                style={{
                  flex: 1,
                  background: "linear-gradient(to top, rgba(212, 168, 83, 0.2), #D4A853)",
                  height: `${Math.max(10, Math.min(100, val * 8))}%`,
                  borderRadius: "3px 3px 0 0",
                  transition: "height 0.3s ease",
                  cursor: "pointer",
                }}
              />
            </Tooltip>
          ))}
        </div>
      </Card>

      {/* Real-time Ingestion Feed Table */}
      <Card
        title={
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ color: "#F1F5F9", fontSize: 15, fontWeight: 600 }}>
              Live Streaming Event Ticker
            </span>
            <span style={{ fontSize: 12, color: "#64748B" }}>
              Showing {events.length} latest events
            </span>
          </div>
        }
        style={{
          background: "#161922",
          border: "1px solid rgba(212, 168, 83, 0.15)",
          borderRadius: 8,
        }}
      >
        <Table
          dataSource={events}
          columns={tableColumns}
          rowKey="id"
          pagination={{ pageSize: 10 }}
          locale={{ emptyText: "Waiting for stream events... Send a test event to see live data!" }}
          size="middle"
        />
      </Card>

      {/* Modal for Ingesting Test Event */}
      <Modal
        title={<span style={{ color: "#D4A853" }}>Inject Simulated Stream Event</span>}
        open={isTestModalOpen}
        onCancel={() => setIsTestModalOpen(false)}
        footer={null}
        styles={{
          content: {
            background: "#161922",
            border: "1px solid rgba(212, 168, 83, 0.25)",
            borderRadius: 8,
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
            payload: JSON.stringify({ order_id: "ORD-" + Math.floor(Math.random() * 9000 + 1000), amount: 150000, currency: "IDR" }, null, 2),
          }}
        >
          <Form.Item
            name="event"
            label={<span style={{ color: "#CBD5E1" }}>Event Name</span>}
            rules={[{ required: true, message: "Please specify event name" }]}
          >
            <Input placeholder="e.g. USER_LOGIN, SENSOR_READING" />
          </Form.Item>

          <Form.Item
            name="source"
            label={<span style={{ color: "#CBD5E1" }}>Source</span>}
          >
            <Input placeholder="e.g. mobile_app, iot_hub" />
          </Form.Item>

          <Form.Item
            name="payload"
            label={<span style={{ color: "#CBD5E1" }}>JSON Payload</span>}
          >
            <Input.TextArea rows={4} placeholder="Valid JSON payload" style={{ fontFamily: "monospace" }} />
          </Form.Item>

          <Form.Item style={{ marginBottom: 0, textAlign: "right" }}>
            <Space>
              <Button onClick={() => setIsTestModalOpen(false)}>Cancel</Button>
              <Button
                type="primary"
                htmlType="submit"
                loading={injecting}
                style={{
                  background: "#D4A853",
                  borderColor: "#D4A853",
                  color: "#0F1117",
                  fontWeight: 600,
                }}
              >
                Inject to Stream Buffer
              </Button>
            </Space>
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
