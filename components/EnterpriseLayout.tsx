"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { 
  ConfigProvider, 
  Layout, 
  Menu, 
  Button, 
  Badge, 
  Avatar, 
  Dropdown, 
  Tooltip,
  theme 
} from "antd";
import {
  DashboardOutlined,
  DatabaseOutlined,
  PartitionOutlined,
  ThunderboltOutlined,
  HeartOutlined,
  BranchesOutlined,
  SendOutlined,
  RobotOutlined,
  BarChartOutlined,
  SettingOutlined,
  SearchOutlined,
  BellOutlined,
  LogoutOutlined,
  UserOutlined,
  MenuUnfoldOutlined,
  MenuFoldOutlined,
} from "@ant-design/icons";
import { enterpriseDarkTheme } from "@/lib/antd-theme";
import CommandPalette from "./CommandPalette";
import NotificationCenter from "./NotificationCenter";
import { getStoredAuth, logoutClient } from "@/lib/auth-client";
import TenantSelector from "./TenantSelector";

const { Header, Sider, Content } = Layout;

interface EnterpriseLayoutProps {
  children: React.ReactNode;
}

export default function EnterpriseLayout({ children }: EnterpriseLayoutProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [unreadNotifs, setUnreadNotifs] = useState(2);
  const [userRole, setUserRole] = useState("ADMIN");
  const [userName, setUserName] = useState("Admin User");

  useEffect(() => {
    const auth = getStoredAuth();
    if (auth?.session?.role) {
      setUserRole(auth.session.role.toUpperCase());
    }
    if (auth?.session?.name || auth?.session?.email) {
      setUserName(auth.session.name || auth.session.email);
    }

    // Keyboard shortcut for Command Palette (Ctrl+K or Cmd+K)
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const menuItems = [
    {
      key: "/dashboard",
      icon: <DashboardOutlined />,
      label: <Link href="/dashboard">Dashboard</Link>,
    },
    {
      key: "/sources",
      icon: <DatabaseOutlined />,
      label: <Link href="/sources">Data Sources</Link>,
    },
    {
      key: "/pipelines",
      icon: <PartitionOutlined />,
      label: <Link href="/pipelines">ETL Pipelines</Link>,
    },
    {
      key: "/lakehouse",
      icon: <DatabaseOutlined style={{ color: "#A78BFA" }} />,
      label: <Link href="/lakehouse">Lakehouse</Link>,
    },
    {
      key: "/streaming",
      icon: <ThunderboltOutlined style={{ color: "#34D399" }} />,
      label: (
        <Link href="/streaming">
          Streaming Monitor
          <Badge status="processing" color="#34D399" style={{ marginLeft: 8 }} />
        </Link>
      ),
    },
    {
      key: "/health-monitor",
      icon: <HeartOutlined style={{ color: "#F87171" }} />,
      label: <Link href="/health-monitor">Engine Health</Link>,
    },
    {
      key: "/lineage",
      icon: <BranchesOutlined />,
      label: <Link href="/lineage">Data Lineage</Link>,
    },
    {
      key: "/reverse-etl",
      icon: <SendOutlined />,
      label: <Link href="/reverse-etl">Reverse ETL</Link>,
    },
    {
      key: "/tanya-data",
      icon: <RobotOutlined style={{ color: "#D4A853" }} />,
      label: <Link href="/tanya-data">Tanya Data AI</Link>,
    },
    {
      key: "/dashboards",
      icon: <BarChartOutlined />,
      label: <Link href="/dashboards">Visual Builder</Link>,
    },
    ...(userRole === "ADMIN"
      ? [
          {
            key: "/settings",
            icon: <SettingOutlined />,
            label: <Link href="/settings">Settings</Link>,
          },
        ]
      : []),
  ];

  const selectedKey = menuItems.find((item) =>
    pathname === item.key || pathname.startsWith(item.key + "/")
  )?.key || pathname;

  const userMenuItems = {
    items: [
      {
        key: "profile",
        icon: <UserOutlined />,
        label: <span>{userName} ({userRole})</span>,
        disabled: true,
      },
      {
        type: "divider" as const,
      },
      {
        key: "logout",
        icon: <LogoutOutlined />,
        danger: true,
        label: "Sign Out",
        onClick: () => logoutClient(),
      },
    ],
  };

  return (
    <ConfigProvider theme={enterpriseDarkTheme}>
      <Layout style={{ minHeight: "100vh", background: "#0F1117" }}>
        {/* Sidebar */}
        <Sider
          collapsible
          collapsed={collapsed}
          onCollapse={(val) => setCollapsed(val)}
          trigger={null}
          width={240}
          collapsedWidth={70}
          style={{
            background: "#161922",
            borderRight: "1px solid rgba(212, 168, 83, 0.15)",
            position: "fixed",
            left: 0,
            top: 0,
            bottom: 0,
            zIndex: 100,
          }}
        >
          {/* Logo Brand Header */}
          <Link
            href="/dashboard"
            style={{
              height: 64,
              display: "flex",
              alignItems: "center",
              gap: 12,
              padding: collapsed ? "0 18px" : "0 20px",
              borderBottom: "1px solid rgba(212, 168, 83, 0.15)",
              textDecoration: "none",
            }}
          >
            <img
              src="/logo-emblem.png"
              alt="GaungNusa"
              style={{
                width: 32,
                height: 32,
                objectFit: "contain",
                filter: "drop-shadow(0 2px 8px rgba(212, 168, 83, 0.3))",
              }}
            />
            {!collapsed && (
              <div style={{ display: "flex", flexDirection: "column" }}>
                <span
                  style={{
                    color: "#D4A853",
                    fontSize: 18,
                    fontWeight: 600,
                    letterSpacing: "-0.01em",
                    lineHeight: 1.1,
                  }}
                >
                  GaungNusa
                </span>
                <span
                  style={{
                    color: "#64748B",
                    fontSize: 9,
                    letterSpacing: "0.1em",
                    textTransform: "uppercase",
                  }}
                >
                  Enterprise Lakehouse
                </span>
              </div>
            )}
          </Link>

          {!collapsed && <TenantSelector />}

          {/* Sider Navigation Menu */}
          <Menu
            theme="dark"
            mode="inline"
            selectedKeys={[selectedKey]}
            items={menuItems}
            style={{
              background: "transparent",
              borderRight: "none",
              marginTop: 10,
              paddingBottom: 60,
              overflowY: "auto",
              maxHeight: "calc(100vh - 140px)",
            }}
          />

          {/* Sider Bottom Toggle Button */}
          <div
            style={{
              position: "absolute",
              bottom: 0,
              left: 0,
              right: 0,
              height: 48,
              borderTop: "1px solid rgba(212, 168, 83, 0.15)",
              display: "flex",
              alignItems: "center",
              justifyContent: collapsed ? "center" : "space-between",
              padding: collapsed ? "0" : "0 16px",
              background: "#161922",
            }}
          >
            {!collapsed && (
              <span style={{ fontSize: 11, color: "#64748B", textTransform: "uppercase" }}>
                Engine: DuckDB Scale
              </span>
            )}
            <Button
              type="text"
              icon={collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
              onClick={() => setCollapsed(!collapsed)}
              style={{ color: "#D4A853" }}
            />
          </div>
        </Sider>

        {/* Main Content Area */}
        <Layout
          style={{
            marginLeft: collapsed ? 70 : 240,
            transition: "margin-left 0.2s ease",
            background: "#0F1117",
            minHeight: "100vh",
          }}
        >
          {/* Header Bar */}
          <Header
            style={{
              padding: "0 24px",
              background: "#161922",
              borderBottom: "1px solid rgba(212, 168, 83, 0.15)",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              position: "sticky",
              top: 0,
              zIndex: 90,
              height: 64,
            }}
          >
            {/* Quick Action / Command Palette Launcher */}
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <Button
                icon={<SearchOutlined style={{ color: "#D4A853" }} />}
                onClick={() => setPaletteOpen(true)}
                style={{
                  background: "rgba(212, 168, 83, 0.08)",
                  border: "1px solid rgba(212, 168, 83, 0.25)",
                  color: "#E2E8F0",
                  borderRadius: 8,
                  padding: "4px 14px",
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <span>Command Palette</span>
                <kbd
                  style={{
                    background: "rgba(0,0,0,0.4)",
                    color: "#D4A853",
                    padding: "1px 5px",
                    borderRadius: 4,
                    fontSize: 11,
                  }}
                >
                  Ctrl+K
                </kbd>
              </Button>
            </div>

            {/* Right Tools: Streaming status, Notification Bell, User Avatar */}
            <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
              {/* Streaming Pulsing Badge */}
              <Tooltip title="DuckDB Persistent Spill & Out-of-Core Engine Online">
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "4px 10px",
                    borderRadius: 16,
                    background: "rgba(52, 211, 153, 0.1)",
                    border: "1px solid rgba(52, 211, 153, 0.3)",
                    fontSize: 12,
                    color: "#34D399",
                  }}
                >
                  <span
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: "50%",
                      background: "#34D399",
                      boxShadow: "0 0 8px #34D399",
                    }}
                  />
                  <span>Engine 10GB+ Active</span>
                </div>
              </Tooltip>

              {/* Notification Bell */}
              <Badge count={unreadNotifs} size="small" offset={[-2, 4]}>
                <Button
                  type="text"
                  icon={<BellOutlined style={{ fontSize: 18, color: "#E2E8F0" }} />}
                  onClick={() => setNotifOpen(true)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                />
              </Badge>

              {/* User Avatar */}
              <Dropdown menu={userMenuItems} placement="bottomRight" arrow>
                <div style={{ cursor: "pointer", display: "flex", alignItems: "center", gap: 8 }}>
                  <Avatar
                    style={{
                      backgroundColor: "#D4A853",
                      color: "#0F1117",
                      fontWeight: 600,
                    }}
                  >
                    {userName.charAt(0).toUpperCase()}
                  </Avatar>
                </div>
              </Dropdown>
            </div>
          </Header>

          {/* Page Body */}
          <Content
            style={{
              padding: "24px 28px",
              background: "#0F1117",
              minHeight: "calc(100vh - 64px)",
            }}
          >
            {children}
          </Content>
        </Layout>

        {/* Global Command Palette Modal */}
        <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />

        {/* Notification Center Drawer */}
        <NotificationCenter
          open={notifOpen}
          onClose={() => setNotifOpen(false)}
          onCountChange={(count) => setUnreadNotifs(count)}
        />
      </Layout>
    </ConfigProvider>
  );
}
