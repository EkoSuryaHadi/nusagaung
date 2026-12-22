"use client";

import { useIsMobile } from "@/hooks/useIsMobile";
import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Layout,
  Menu,
  Button,
  Badge,
  Avatar,
  Dropdown,
  Tooltip,
} from "antd";
import type { MenuProps } from "antd";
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
import { isStudioPathname, resolveBreadcrumbs } from "@/lib/antd-theme";
import CommandPalette from "./CommandPalette";
import NotificationCenter from "./NotificationCenter";
import { getStoredAuth, logoutClient } from "@/lib/auth-client";
import { pageTitle } from "@/lib/page-titles";
import TenantSelector from "./TenantSelector";

const { Header, Sider, Content } = Layout;

interface EnterpriseLayoutProps {
  children: React.ReactNode;
}

export function resolveSelectedNavKey(pathname: string, keys: string[]): string {
  return (
    keys.find((key) => pathname === key || pathname.startsWith(key + "/")) || pathname
  );
}

export default function EnterpriseLayout({ children }: EnterpriseLayoutProps) {
  const pathname = usePathname();
  const [desktopCollapsed, setDesktopCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const isMobile = useIsMobile();
  // On small screens the sidebar is a drawer: either fully open or fully hidden.
  const collapsed = isMobile ? !mobileOpen : desktopCollapsed;
  const setCollapsed = (value: boolean) =>
    isMobile ? setMobileOpen(!value) : setDesktopCollapsed(value);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  // Next re-applies the root <title> after hydration and navigation, so keep ours in place.
  useEffect(() => {
    const title = pageTitle(pathname);
    const apply = () => {
      if (document.title !== title) document.title = title;
    };
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const close = (e: KeyboardEvent) => e.key === "Escape" && setMobileOpen(false);
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [mobileOpen]);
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

  const ringkasanItems: NonNullable<MenuProps["items"]> = [
    {
      key: "/dashboard",
      icon: <DashboardOutlined />,
      label: <Link href="/dashboard">Dashboard</Link>,
    },
  ];

  const rekayasaItems: NonNullable<MenuProps["items"]> = [
    {
      key: "/sources",
      icon: <DatabaseOutlined />,
      label: <Link href="/sources">Sumber Data</Link>,
    },
    {
      key: "/pipelines",
      icon: <PartitionOutlined />,
      label: <Link href="/pipelines">Pipeline ETL</Link>,
    },
    {
      key: "/streaming",
      icon: <ThunderboltOutlined />,
      label: (
        <Link href="/streaming" style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
          <span>Monitor Streaming</span>
          <Badge status="processing" color="#0D5C46" />
        </Link>
      ),
    },
  ];

  const lakehouseItems: NonNullable<MenuProps["items"]> = [
    {
      key: "/lakehouse",
      icon: <DatabaseOutlined />,
      label: <Link href="/lakehouse">Penjelajah Lakehouse</Link>,
    },
    {
      key: "/lineage",
      icon: <BranchesOutlined />,
      label: <Link href="/lineage">Silsilah Data</Link>,
    },
    {
      key: "/health-monitor",
      icon: <HeartOutlined />,
      label: <Link href="/health-monitor">Kesehatan Mesin</Link>,
    },
  ];

  const analitikItems: NonNullable<MenuProps["items"]> = [
    {
      key: "/dashboards",
      icon: <BarChartOutlined />,
      label: <Link href="/dashboards">Penyusun Visual</Link>,
    },
    {
      key: "/tanya-data",
      icon: <RobotOutlined />,
      label: <Link href="/tanya-data">Tanya Data AI</Link>,
    },
    {
      key: "/reverse-etl",
      icon: <SendOutlined />,
      label: <Link href="/reverse-etl">Reverse ETL</Link>,
    },
  ];

  const adminItems: NonNullable<MenuProps["items"]> =
    userRole === "ADMIN"
      ? [
          {
            key: "/settings",
            icon: <SettingOutlined />,
            label: <Link href="/settings">Pengaturan</Link>,
          },
        ]
      : [];

  const menuItems: MenuProps["items"] = collapsed
    ? [
        ...ringkasanItems,
        ...rekayasaItems,
        ...lakehouseItems,
        ...analitikItems,
        ...adminItems,
      ]
    : [
        {
          type: "group",
          key: "grp-ringkasan",
          label: "RINGKASAN",
          children: ringkasanItems,
        },
        {
          type: "group",
          key: "grp-rekayasa",
          label: "REKAYASA DATA",
          children: rekayasaItems,
        },
        {
          type: "group",
          key: "grp-lakehouse",
          label: "LAKEHOUSE & TATA KELOLA",
          children: lakehouseItems,
        },
        {
          type: "group",
          key: "grp-analitik",
          label: "ANALITIK & AI",
          children: analitikItems,
        },
        ...(adminItems.length > 0
          ? [
              {
                type: "divider" as const,
                key: "div-admin",
              },
              ...adminItems,
            ]
          : []),
      ];

  const navKeys = [
    "/dashboard",
    "/sources",
    "/pipelines",
    "/streaming",
    "/lakehouse",
    "/lineage",
    "/health-monitor",
    "/dashboards",
    "/tanya-data",
    "/reverse-etl",
    ...(userRole === "ADMIN" ? ["/settings"] : []),
  ];

  const selectedKey = resolveSelectedNavKey(pathname, navKeys);
  const isStudio = isStudioPathname(pathname);
  const breadcrumbs = resolveBreadcrumbs(pathname);

  const userMenuItems: MenuProps = {
    items: [
      {
        key: "profile",
        icon: <UserOutlined />,
        label: (
          <span>
            {userName} ({userRole})
          </span>
        ),
        disabled: true,
      },
      {
        type: "divider",
      },
      {
        key: "logout",
        icon: <LogoutOutlined />,
        danger: true,
        label: "Keluar",
        onClick: () => logoutClient(),
      },
    ],
  };

  return (
    <Layout style={{ minHeight: "100vh", background: "#FAF8F5" }}>
      <a href="#konten-utama" className="skip-link">
        Lewati ke konten utama
      </a>
      {isMobile && mobileOpen && (
        <div
          aria-hidden="true"
          onClick={() => setMobileOpen(false)}
          style={{ position: "fixed", inset: 0, background: "rgba(28, 27, 24, 0.45)", zIndex: 99 }}
        />
      )}

      {/* Warm Stone Sidebar */}
      <Sider
        collapsible
        collapsed={collapsed}
        onCollapse={(val) => setCollapsed(val)}
        trigger={null}
        width={248}
        collapsedWidth={isMobile ? 0 : 68}
        style={{
          background: "#F4F0E8",
          borderRight: "1px solid #EAE5DA",
          position: "fixed",
          left: 0,
          top: 0,
          bottom: 0,
          zIndex: 100,
          overflow: "hidden",
          // Keeps the closed drawer out of the tab order and away from screen readers.
          visibility: isMobile && !mobileOpen ? "hidden" : "visible",
        }}
      >
        {/* Logo Brand Header */}
        <Link
          href="/dashboard"
          style={{
            height: 56,
            display: "flex",
            alignItems: "center",
            gap: 12,
            padding: collapsed ? "0 18px" : "0 20px",
            borderBottom: "1px solid #EAE5DA",
            textDecoration: "none",
          }}
        >
          <img
            src="/logo-emblem.png"
            alt="GaungNusa"
            style={{
              width: 30,
              height: 30,
              objectFit: "contain",
            }}
          />
          {!collapsed && (
            <div style={{ display: "flex", flexDirection: "column" }}>
              <span
                style={{
                  color: "#1C1B18",
                  fontFamily: "var(--font-display)",
                  fontSize: 18,
                  fontWeight: 600,
                  letterSpacing: "-0.01em",
                  lineHeight: 1.15,
                }}
              >
                GaungNusa
              </span>
              <span
                style={{
                  color: "#6E685C",
                  fontSize: 12,
                  letterSpacing: "0.1em",
                  textTransform: "uppercase",
                  fontWeight: 500,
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
          theme="light"
          mode="inline"
          selectedKeys={[selectedKey]}
          items={menuItems}
          style={{
            background: "transparent",
            borderRight: "none",
            marginTop: 8,
            paddingBottom: 60,
            overflowY: "auto",
            maxHeight: "calc(100vh - 152px)",
          }}
        />

        {/* Sider Bottom Collapse Bar */}
        <div
          style={{
            position: "absolute",
            bottom: 0,
            left: 0,
            right: 0,
            height: 48,
            borderTop: "1px solid #EAE5DA",
            display: "flex",
            alignItems: "center",
            justifyContent: collapsed ? "center" : "space-between",
            padding: collapsed ? "0" : "0 16px",
            background: "#F4F0E8",
          }}
        >
          {!collapsed && (
            <span
              style={{
                fontSize: 12,
                color: "#6E685C",
                textTransform: "uppercase",
                letterSpacing: "0.06em",
                fontWeight: 500,
              }}
            >
              DuckDB Scale
            </span>
          )}
          <Button
            type="text"
            icon={collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
            onClick={() => setCollapsed(!collapsed)}
            style={{ color: "#0D5C46" }}
            aria-label={collapsed ? "Perluas sidebar" : "Ciutkan sidebar"}
          />
        </div>
      </Sider>

      {/* Main Content Area */}
      <Layout
        style={{
          marginLeft: isMobile ? 0 : collapsed ? 68 : 248,
          minWidth: 0,
          transition: "margin-left 0.2s ease",
          background: "#FAF8F5",
          minHeight: "100vh",
        }}
      >
        {/* Top Header Bar */}
        <Header
          style={{
            padding: isMobile ? "0 8px" : "0 24px",
            gap: 8,
            background: "rgba(250, 248, 245, 0.92)",
            backdropFilter: "blur(10px)",
            borderBottom: "1px solid #EAE5DA",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            position: "sticky",
            top: 0,
            zIndex: 90,
            height: 56,
            lineHeight: "normal",
          }}
        >
          {isMobile && (
            <Button
              type="text"
              icon={<MenuUnfoldOutlined style={{ fontSize: 18, color: "#0D5C46" }} />}
              onClick={() => setMobileOpen(true)}
              aria-label="Buka menu"
              aria-expanded={mobileOpen}
              style={{ width: 44, height: 44, flexShrink: 0 }}
            />
          )}

          {/* Left: Breadcrumb Trail */}
          <nav
            aria-label="Jejak navigasi"
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              fontSize: 13,
              minWidth: 0,
              flex: 1,
              overflow: "hidden",
            }}
          >
            {(isMobile ? breadcrumbs.trail.slice(-1) : breadcrumbs.trail).map((segment, idx, shown) => {
              const isLast = idx === shown.length - 1;
              return (
                <React.Fragment key={`${segment}-${idx}`}>
                  {idx > 0 && (
                    <span style={{ color: "#6E685C", userSelect: "none" }}>/</span>
                  )}
                  <span
                    style={{
                      color: isLast ? "#1C1B18" : "#6E685C",
                      fontWeight: isLast ? 600 : 400,
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {segment}
                  </span>
                </React.Fragment>
              );
            })}
          </nav>

          {/* Right Tools: Search Pill, Engine Pill, Copilot Trigger, Notifications, User Avatar */}
          <div style={{ display: "flex", alignItems: "center", gap: isMobile ? 4 : 12, flexShrink: 0 }}>
            {/* Search Pill / Command Palette Launcher */}
            <Button
              icon={<SearchOutlined style={{ color: "#0D5C46" }} />}
              onClick={() => setPaletteOpen(true)}
              aria-label="Cari tabel, pipeline, perintah"
              style={{
                background: "#EFECE4",
                border: "1px solid #DDD6C7",
                color: "#57534A",
                borderRadius: 8,
                padding: "4px 12px",
                height: 34,
                display: "flex",
                alignItems: "center",
                gap: 8,
                fontSize: 13,
                boxShadow: "none",
              }}
            >
              {!isMobile && <span>Cari tabel, pipeline, perintah...</span>}
              {!isMobile && <kbd
                style={{
                  background: "#FFFFFF",
                  color: "#1C1B18",
                  border: "1px solid #DDD6C7",
                  padding: "1px 6px",
                  borderRadius: 4,
                  fontSize: 12,
                  fontFamily: "var(--font-mono)",
                }}
              >
                Ctrl+K
              </kbd>}
            </Button>

            {/* Status Engine Pill */}
            {!isMobile && <Tooltip title="Mesin DuckDB (spill & out-of-core) aktif">
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "4px 10px",
                  borderRadius: 16,
                  background: "#E6F2EE",
                  border: "1px solid #BCE3D6",
                  fontSize: 12,
                  fontWeight: 500,
                  color: "#0D5C46",
                  whiteSpace: "nowrap",
                }}
              >
                <span
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: "50%",
                    background: "#0D5C46",
                  }}
                />
                <span>DuckDB 10GB+ Aktif</span>
              </div>
            </Tooltip>}

            {/* AI Copilot Trigger */}
            <Tooltip title="Buka Gaung AI Copilot">
              <Button
                type="text"
                icon={<RobotOutlined style={{ fontSize: 18, color: "#0D5C46" }} />}
                onClick={() =>
                  window.dispatchEvent(new CustomEvent("gaung:toggle-copilot"))
                }
                aria-label="Buka/tutup Gaung AI Copilot"
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              />
            </Tooltip>

            {/* Notification Bell */}
            <Badge count={unreadNotifs} size="small" offset={[-2, 4]}>
              <Button
                type="text"
                icon={<BellOutlined style={{ fontSize: 18, color: "#57534A" }} />}
                onClick={() => setNotifOpen(true)}
                aria-label="Buka notifikasi"
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              />
            </Badge>

            {/* User Avatar */}
            <Dropdown menu={userMenuItems} placement="bottomRight" arrow>
              <div
                style={{
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <Avatar
                  style={{
                    backgroundColor: "#0D5C46",
                    color: "#FFFFFF",
                    fontWeight: 600,
                  }}
                >
                  {userName.charAt(0).toUpperCase()}
                </Avatar>
              </div>
            </Dropdown>
          </div>
        </Header>

        {/* Hybrid Page Body: Studio Canvas vs Editorial Canvas */}
        {isStudio ? (
          <Content
            id="konten-utama"
            tabIndex={-1}
            className="studio-canvas"
            style={{
              padding: 0,
              height: "calc(100vh - 56px)",
              overflow: "auto",
            }}
          >
            {children}
          </Content>
        ) : (
          <Content
            id="konten-utama"
            tabIndex={-1}
            style={{
              padding: isMobile ? "16px 12px" : "28px 36px",
              background: "#FAF8F5",
              minHeight: "calc(100vh - 56px)",
            }}
          >
            <div style={{ maxWidth: 1400, margin: "0 auto" }}>{children}</div>
          </Content>
        )}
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
  );
}
