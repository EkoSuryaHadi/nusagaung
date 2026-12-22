"use client";

import React, { useState, useEffect } from "react";
import { Drawer, Button, List, Tag, Empty } from "antd";
import {
  BellOutlined,
  CheckCircleOutlined,
  ExclamationCircleOutlined,
  CloseCircleOutlined,
  InfoCircleOutlined,
  DeleteOutlined,
} from "@ant-design/icons";

export interface StreamNotification {
  id: string;
  title: string;
  message: string;
  severity: "INFO" | "SUCCESS" | "WARN" | "ERROR";
  timestamp: string;
  read: boolean;
}

interface NotificationCenterProps {
  open: boolean;
  onClose: () => void;
  onCountChange?: (count: number) => void;
}

export default function NotificationCenter({
  open,
  onClose,
  onCountChange,
}: NotificationCenterProps) {
  const [notifications, setNotifications] = useState<StreamNotification[]>([
    {
      id: "init-1",
      title: "DuckDB Engine Initialized",
      message: "Persistent disk storage and out-of-core spill directory active (4GB limit).",
      severity: "SUCCESS",
      timestamp: new Date().toLocaleTimeString(),
      read: false,
    },
    {
      id: "init-2",
      title: "WebSocket Bus Ready",
      message: "Streaming ingestion channel listening for events.",
      severity: "INFO",
      timestamp: new Date().toLocaleTimeString(),
      read: false,
    },
  ]);

  // Connect to SSE stream for live alerts
  useEffect(() => {
    let eventSource: EventSource | null = null;
    try {
      eventSource = new EventSource("/api/stream?sse=true");

      eventSource.addEventListener("alerts", (e: MessageEvent) => {
        try {
          const data = JSON.parse(e.data);
          const newNotification: StreamNotification = {
            id: `alert-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
            title: data.title || "System Alert",
            message: data.message || JSON.stringify(data),
            severity: data.severity || "WARN",
            timestamp: new Date().toLocaleTimeString(),
            read: false,
          };
          setNotifications((prev) => [newNotification, ...prev]);
        } catch {}
      });

      eventSource.addEventListener("pipeline-events", (e: MessageEvent) => {
        try {
          const data = JSON.parse(e.data);
          const newNotification: StreamNotification = {
            id: `pipe-${Date.now()}`,
            title: `Pipeline: ${data.pipelineName || "ETL Run"}`,
            message: `Status: ${data.status || "Running"}`,
            severity: data.status === "FAILED" ? "ERROR" : "SUCCESS",
            timestamp: new Date().toLocaleTimeString(),
            read: false,
          };
          setNotifications((prev) => [newNotification, ...prev]);
        } catch {}
      });
    } catch {}

    return () => {
      if (eventSource) eventSource.close();
    };
  }, []);

  // Update unread count
  useEffect(() => {
    const unreadCount = notifications.filter((n) => !n.read).length;
    if (onCountChange) {
      onCountChange(unreadCount);
    }
  }, [notifications, onCountChange]);

  const markAllAsRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  const clearHistory = () => {
    setNotifications([]);
  };

  const getSeverityIcon = (sev: string) => {
    switch (sev) {
      case "ERROR":
        return <CloseCircleOutlined style={{ color: "#B42318" }} />;
      case "WARN":
        return <ExclamationCircleOutlined style={{ color: "#B45309" }} />;
      case "SUCCESS":
        return <CheckCircleOutlined style={{ color: "#15803D" }} />;
      default:
        return <InfoCircleOutlined style={{ color: "#0D5C46" }} />;
    }
  };

  const getTagColor = (sev: string) => {
    switch (sev) {
      case "ERROR":
        return "red";
      case "WARN":
        return "gold";
      case "SUCCESS":
        return "green";
      default:
        return "cyan";
    }
  };

  return (
    <Drawer
      title={
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <BellOutlined style={{ color: "#0D5C46" }} />
            <span style={{ color: "#1C1B18", fontWeight: 600 }}>Notification Center</span>
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <Button
              size="small"
              type="text"
              onClick={markAllAsRead}
              style={{ color: "#0D5C46", fontSize: 12, fontWeight: 500 }}
            >
              Mark Read
            </Button>
            <Button
              size="small"
              type="text"
              danger
              icon={<DeleteOutlined />}
              onClick={clearHistory}
              style={{ fontSize: 12 }}
            >
              Clear
            </Button>
          </div>
        </div>
      }
      placement="right"
      onClose={onClose}
      open={open}
      width={380}
      styles={{
        header: { background: "#FFFFFF", borderBottom: "1px solid #EAE5DA" },
        body: { background: "#FAF8F5", padding: "14px 16px" },
      }}
    >
      {notifications.length === 0 ? (
        <Empty description="No notifications" style={{ marginTop: 60 }} />
      ) : (
        <List
          itemLayout="vertical"
          dataSource={notifications}
          renderItem={(item) => (
            <div
              key={item.id}
              style={{
                background: "#FFFFFF",
                border: item.read ? "1px solid #EAE5DA" : "1px solid #BCE3D6",
                borderLeft: item.read ? "1px solid #EAE5DA" : "3px solid #0D5C46",
                borderRadius: 8,
                padding: "12px 14px",
                marginBottom: 10,
                position: "relative",
                boxShadow: "var(--shadow-card)",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: 4,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  {getSeverityIcon(item.severity)}
                  <span style={{ fontWeight: 600, fontSize: 13, color: "#1C1B18" }}>
                    {item.title}
                  </span>
                </div>
                <Tag color={getTagColor(item.severity)} style={{ margin: 0, fontSize: 12 }}>
                  {item.severity}
                </Tag>
              </div>
              <p style={{ margin: 0, fontSize: 12, color: "#57534A", lineHeight: 1.45 }}>
                {item.message}
              </p>
              <span style={{ fontSize: 12, color: "#6E685C", marginTop: 6, display: "block" }}>
                {item.timestamp}
              </span>
            </div>
          )}
        />
      )}
    </Drawer>
  );
}
