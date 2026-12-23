"use client";

import React, { useState, useEffect } from "react";
import { Drawer, Button, List, Tag, Empty } from "antd";
import { Bell as BellIcon, CircleCheck, CircleAlert, CircleX, Info as InfoIcon, Trash2 } from "lucide-react";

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
  const [notifications, setNotifications] = useState<StreamNotification[]>([]);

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
            title: data.title || "Peringatan sistem",
            message: data.message || JSON.stringify(data),
            severity: data.severity || data.level || "WARN",
            timestamp: new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }),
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
            timestamp: new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }),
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
        return <CircleX size="1em" className="anticon" style={{ color: "var(--danger-700)" }} />;
      case "WARN":
        return <CircleAlert size="1em" className="anticon" style={{ color: "#B45309" }} />;
      case "SUCCESS":
        return <CircleCheck size="1em" className="anticon" style={{ color: "#15803D" }} />;
      default:
        return <InfoIcon size="1em" className="anticon" style={{ color: "var(--emerald-700)" }} />;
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
            <BellIcon size="1em" className="anticon" style={{ color: "var(--emerald-700)" }} />
            <span style={{ color: "var(--text-primary)", fontWeight: 600 }}>Pusat Notifikasi</span>
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <Button
              size="small"
              type="text"
              onClick={markAllAsRead}
              style={{ color: "var(--emerald-700)", fontSize: 12, fontWeight: 500 }}
            >
              Tandai Dibaca
            </Button>
            <Button
              size="small"
              type="text"
              danger
              icon={<Trash2 size="1em" className="anticon" />}
              onClick={clearHistory}
              style={{ fontSize: 12 }}
            >
              Bersihkan
            </Button>
          </div>
        </div>
      }
      placement="right"
      onClose={onClose}
      open={open}
      width={380}
      styles={{
        header: { background: "#FFFFFF", borderBottom: "1px solid var(--border-subtle)" },
        body: { background: "var(--bg-root)", padding: "14px 16px" },
      }}
    >
      {notifications.length === 0 ? (
        <Empty description="Belum ada notifikasi. Kegagalan pipeline akan muncul di sini." style={{ marginTop: 60 }} />
      ) : (
        <List
          itemLayout="vertical"
          dataSource={notifications}
          renderItem={(item) => (
            <div
              key={item.id}
              style={{
                background: "#FFFFFF",
                border: item.read ? "1px solid var(--border-subtle)" : "1px solid var(--emerald-border)",
                borderLeft: item.read ? "1px solid var(--border-subtle)" : "3px solid var(--emerald-700)",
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
                  <span style={{ fontWeight: 600, fontSize: 13, color: "var(--text-primary)" }}>
                    {item.title}
                  </span>
                </div>
                <Tag color={getTagColor(item.severity)} style={{ margin: 0, fontSize: 12 }}>
                  {item.severity}
                </Tag>
              </div>
              <p style={{ margin: 0, fontSize: 12, color: "var(--text-secondary)", lineHeight: 1.45 }}>
                {item.message}
              </p>
              <span style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 6, display: "block" }}>
                {item.timestamp}
              </span>
            </div>
          )}
        />
      )}
    </Drawer>
  );
}
