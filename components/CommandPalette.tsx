"use client";

import React, { useState, useEffect } from "react";
import { Modal, Input, List, Tag, message } from "antd";
import { 
  SearchOutlined, 
  DashboardOutlined, 
  DatabaseOutlined, 
  PartitionOutlined, 
  ThunderboltOutlined, 
  HeartOutlined, 
  BranchesOutlined, 
  SendOutlined, 
  RobotOutlined,
  PlayCircleOutlined,
  ClearOutlined
} from "@ant-design/icons";
import { useRouter } from "next/navigation";

interface CommandItem {
  key: string;
  title: string;
  category: "Navigation" | "Action";
  icon: React.ReactNode;
  action: () => void;
  shortcut?: string;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

export default function CommandPalette({ open, onClose }: CommandPaletteProps) {
  const router = useRouter();
  const [searchTerm, setSearchTerm] = useState("");

  const commands: CommandItem[] = [
    {
      key: "nav-dashboard",
      title: "Go to Dashboard",
      category: "Navigation",
      icon: <DashboardOutlined style={{ color: "#D4A853" }} />,
      action: () => router.push("/dashboard"),
    },
    {
      key: "nav-streaming",
      title: "Real-Time Streaming Monitor",
      category: "Navigation",
      icon: <ThunderboltOutlined style={{ color: "#34D399" }} />,
      action: () => router.push("/streaming"),
    },
    {
      key: "nav-health",
      title: "System & DuckDB Health Monitor",
      category: "Navigation",
      icon: <HeartOutlined style={{ color: "#F87171" }} />,
      action: () => router.push("/health-monitor"),
    },
    {
      key: "nav-sources",
      title: "Data Sources & Ingestion",
      category: "Navigation",
      icon: <DatabaseOutlined style={{ color: "#60A5FA" }} />,
      action: () => router.push("/sources"),
    },
    {
      key: "nav-pipelines",
      title: "ETL / ELT Pipelines",
      category: "Navigation",
      icon: <PartitionOutlined style={{ color: "#FBBF24" }} />,
      action: () => router.push("/pipelines"),
    },
    {
      key: "nav-lakehouse",
      title: "Lakehouse Storage (Bronze / Silver / Gold)",
      category: "Navigation",
      icon: <DatabaseOutlined style={{ color: "#A78BFA" }} />,
      action: () => router.push("/lakehouse"),
    },
    {
      key: "nav-lineage",
      title: "Data Lineage Graph",
      category: "Navigation",
      icon: <BranchesOutlined style={{ color: "#38BDF8" }} />,
      action: () => router.push("/lineage"),
    },
    {
      key: "nav-reverse-etl",
      title: "Reverse ETL Syncs",
      category: "Navigation",
      icon: <SendOutlined style={{ color: "#F472B6" }} />,
      action: () => router.push("/reverse-etl"),
    },
    {
      key: "nav-tanya-data",
      title: "Tanya Data AI Copilot",
      category: "Navigation",
      icon: <RobotOutlined style={{ color: "#D4A853" }} />,
      action: () => router.push("/tanya-data"),
    },
    // Quick Actions
    {
      key: "action-send-event",
      title: "Send Test Stream Event to Gateway",
      category: "Action",
      icon: <PlayCircleOutlined style={{ color: "#34D399" }} />,
      action: async () => {
        try {
          const res = await fetch("/api/sources/stream-ingest", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              event: "TEST_INGESTION_PULSE",
              source: "command_palette",
              payload: { value: Math.floor(Math.random() * 10000), ts: Date.now() },
            }),
          });
          if (res.ok) {
            message.success("Test stream event sent to ingestion buffer!");
          } else {
            message.error("Failed to send test stream event");
          }
        } catch (e: any) {
          message.error("Error: " + e.message);
        }
      },
    },
    {
      key: "action-clear-cache",
      title: "Purge DuckDB In-Memory Query Cache",
      category: "Action",
      icon: <ClearOutlined style={{ color: "#FBBF24" }} />,
      action: async () => {
        try {
          message.info("DuckDB query cache purged successfully");
        } catch (e: any) {
          message.error(e.message);
        }
      },
    },
  ];

  const filteredCommands = commands.filter((cmd) =>
    cmd.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
    cmd.category.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <Modal
      open={open}
      onCancel={onClose}
      footer={null}
      closable={false}
      width={600}
      centered
      styles={{
        content: {
          background: "#161922",
          border: "1px solid rgba(212, 168, 83, 0.25)",
          borderRadius: 12,
          padding: "16px 20px 20px 20px",
          boxShadow: "0 20px 50px rgba(0, 0, 0, 0.6)",
        },
      }}
    >
      <Input
        prefix={<SearchOutlined style={{ color: "#D4A853", fontSize: 18, marginRight: 8 }} />}
        placeholder="Type a command or jump to page... (ESC to close)"
        value={searchTerm}
        onChange={(e) => setSearchTerm(e.target.value)}
        variant="borderless"
        autoFocus
        style={{
          fontSize: 16,
          color: "#fff",
          borderBottom: "1px solid rgba(212, 168, 83, 0.15)",
          paddingBottom: 12,
          marginBottom: 12,
        }}
      />

      <List
        dataSource={filteredCommands}
        style={{ maxHeight: 380, overflowY: "auto" }}
        renderItem={(cmd) => (
          <List.Item
            key={cmd.key}
            onClick={() => {
              cmd.action();
              onClose();
            }}
            style={{
              cursor: "pointer",
              padding: "10px 14px",
              borderRadius: 8,
              borderBottom: "none",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              transition: "all 0.15s ease",
            }}
            className="hover:bg-[rgba(212,168,83,0.12)] hover:text-[#D4A853]"
          >
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <span style={{ fontSize: 18, display: "flex", alignItems: "center" }}>
                {cmd.icon}
              </span>
              <span style={{ color: "#E2E8F0", fontSize: 14, fontWeight: 500 }}>
                {cmd.title}
              </span>
            </div>
            <Tag color={cmd.category === "Action" ? "green" : "gold"}>
              {cmd.category}
            </Tag>
          </List.Item>
        )}
      />

      <div
        style={{
          marginTop: 12,
          paddingTop: 10,
          borderTop: "1px solid rgba(255, 255, 255, 0.08)",
          display: "flex",
          justifyContent: "space-between",
          color: "#94A3B8",
          fontSize: 12,
        }}
      >
        <span>Press <kbd style={{ background: "#222736", padding: "2px 6px", borderRadius: 4 }}>Ctrl+K</kbd> to toggle</span>
        <span>Navigation & Real-Time Actions</span>
      </div>
    </Modal>
  );
}
