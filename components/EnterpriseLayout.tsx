"use client";

import { useIsMobile } from "@/hooks/useIsMobile";
import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Layout,
  Menu,
  Button,
  Badge,
  Avatar,
} from "antd";
import type { MenuProps } from "antd";
import { isStudioPathname, resolveBreadcrumbs } from "@/lib/antd-theme";
import CommandPalette from "./CommandPalette";
import NotificationCenter from "./NotificationCenter";
import { getStoredAuth, logoutClient } from "@/lib/auth-client";
import { pageTitle } from "@/lib/page-titles";
import TenantSelector from "./TenantSelector";
import { Gauge as GaugeIcon, Database as DatabaseIcon, Workflow as WorkflowIcon, Zap as ZapIcon, Heart as HeartIcon, GitBranch, Send as SendIcon, Bot as BotIcon, MessagesSquare, ChartColumn, Settings as SettingsIcon, Search as SearchIcon, Bell as BellIcon, LogOut, User as UserIcon, PanelLeftOpen, PanelLeftClose } from "lucide-react";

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
  const [unreadNotifs, setUnreadNotifs] = useState(0);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const [userRole, setUserRole] = useState("ADMIN");
  const [userName, setUserName] = useState("Admin User");
  const [userEmail, setUserEmail] = useState("");

  useEffect(() => {
    setUserMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!userMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setUserMenuOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleEscape);
    };
  }, [userMenuOpen]);

  useEffect(() => {
    const auth = getStoredAuth();
    if (auth?.session?.role) {
      setUserRole(auth.session.role.toUpperCase());
    }
    if (auth?.session?.name || auth?.session?.email) {
      setUserName(auth.session.name || auth.session.email);
    }
    if (auth?.session?.email) {
      setUserEmail(auth.session.email);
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
      icon: <GaugeIcon size="1em" className="anticon" />,
      label: <Link href="/dashboard">Beranda</Link>,
    },
  ];

  const rekayasaItems: NonNullable<MenuProps["items"]> = [
    {
      key: "/sources",
      icon: <DatabaseIcon size="1em" className="anticon" />,
      label: <Link href="/sources">Sumber Data</Link>,
    },
    {
      key: "/pipelines",
      icon: <WorkflowIcon size="1em" className="anticon" />,
      label: <Link href="/pipelines">Pipeline ETL</Link>,
    },
    {
      key: "/streaming",
      icon: <ZapIcon size="1em" className="anticon" />,
      label: (
        <Link href="/streaming" style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
          <span>Monitor Streaming</span>
          <Badge status="processing" color="var(--emerald-700)" />
        </Link>
      ),
    },
  ];

  const lakehouseItems: NonNullable<MenuProps["items"]> = [
    {
      key: "/lakehouse",
      icon: <DatabaseIcon size="1em" className="anticon" />,
      label: <Link href="/lakehouse">Penjelajah Lakehouse</Link>,
    },
    {
      key: "/lineage",
      icon: <GitBranch size="1em" className="anticon" />,
      label: <Link href="/lineage">Silsilah Data</Link>,
    },
    {
      key: "/health-monitor",
      icon: <HeartIcon size="1em" className="anticon" />,
      label: <Link href="/health-monitor">Kesehatan Mesin</Link>,
    },
  ];

  const analitikItems: NonNullable<MenuProps["items"]> = [
    {
      key: "/dashboards",
      icon: <ChartColumn size="1em" className="anticon" />,
      label: <Link href="/dashboards">Dashboard</Link>,
    },
    {
      key: "/tanya-data",
      icon: <BotIcon size="1em" className="anticon" />,
      label: <Link href="/tanya-data">Tanya Data</Link>,
    },
    {
      key: "/reverse-etl",
      icon: <SendIcon size="1em" className="anticon" />,
      label: <Link href="/reverse-etl">Reverse ETL</Link>,
    },
  ];

  const adminItems: NonNullable<MenuProps["items"]> =
    userRole === "ADMIN"
      ? [
          {
            key: "/settings",
            icon: <SettingsIcon size="1em" className="anticon" />,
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

  return (
    <Layout style={{ minHeight: "100vh", background: "var(--bg-root)" }}>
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
          background: "var(--bg-sidebar)",
          borderRight: "1px solid var(--border-subtle)",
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
            borderBottom: "1px solid var(--border-subtle)",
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
                  color: "var(--text-primary)",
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
                  color: "var(--text-muted)",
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
            maxHeight: collapsed ? "calc(100vh - 160px)" : "calc(100vh - 152px)",
          }}
        />

        {/* Sider Bottom Collapse Bar */}
        <div
          style={{
            position: "absolute",
            bottom: 0,
            left: 0,
            right: 0,
            height: collapsed ? 88 : 48,
            borderTop: "1px solid var(--border-subtle)",
            display: "flex",
            flexDirection: collapsed ? "column" : "row",
            alignItems: "center",
            justifyContent: collapsed ? "center" : "space-between",
            padding: collapsed ? "0" : "0 12px",
            background: "var(--bg-sidebar)",
          }}
        >
          <Button
            type="text"
            danger
            icon={<LogOut size="1em" className="anticon" />}
            onClick={() => logoutClient()}
            aria-label="Keluar dari akun"
            title="Keluar dari akun"
          >
            {collapsed ? null : "Keluar"}
          </Button>
          <Button
            type="text"
            icon={collapsed ? <PanelLeftOpen size="1em" className="anticon" /> : <PanelLeftClose size="1em" className="anticon" />}
            onClick={() => setCollapsed(!collapsed)}
            style={{ color: "var(--emerald-700)" }}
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
          background: "var(--bg-root)",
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
            borderBottom: "1px solid var(--border-subtle)",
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
              icon={<PanelLeftOpen size="1em" className="anticon" style={{ fontSize: 18, color: "var(--emerald-700)" }} />}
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
                    <span style={{ color: "var(--text-muted)", userSelect: "none" }}>/</span>
                  )}
                  <span
                    style={{
                      color: isLast ? "var(--text-primary)" : "var(--text-muted)",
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
              icon={<SearchIcon size="1em" className="anticon" style={{ color: "var(--emerald-700)" }} />}
              onClick={() => setPaletteOpen(true)}
              aria-label="Cari tabel, pipeline, perintah"
              style={{
                background: "var(--bg-subtle)",
                border: "1px solid var(--border-default)",
                color: "var(--text-secondary)",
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
                  color: "var(--text-primary)",
                  border: "1px solid var(--border-default)",
                  padding: "1px 6px",
                  borderRadius: 4,
                  fontSize: 12,
                  fontFamily: "var(--font-mono)",
                }}
              >
                Ctrl+K
              </kbd>}
            </Button>

            {/* Asisten: satu-satunya pintu masuk, supaya tidak ada tombol mengambang yang menutupi konten */}
            <Button
              type="text"
              icon={<MessagesSquare size="1em" className="anticon" style={{ fontSize: 18, color: "var(--emerald-700)" }} />}
              onClick={() => window.dispatchEvent(new CustomEvent("gaung:toggle-copilot"))}
              aria-label="Buka/tutup Gaung AI Copilot"
              style={{ color: "var(--emerald-700)", fontWeight: 500 }}
            >
              {!isMobile && "Gaung AI"}
            </Button>

            {/* Notification Bell */}
            <Badge count={unreadNotifs} size="small" offset={[-2, 4]}>
              <Button
                type="text"
                icon={<BellIcon size="1em" className="anticon" style={{ fontSize: 18, color: "var(--text-secondary)" }} />}
                onClick={() => setNotifOpen(true)}
                aria-label="Buka notifikasi"
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              />
            </Badge>

            {/* User Avatar Menu (native popover — immune to AntD v5 Dropdown / React 19 trigger bugs) */}
            <div ref={userMenuRef} style={{ position: "relative" }}>
              <button
                type="button"
                aria-label={`Menu akun ${userName}`}
                aria-haspopup="menu"
                aria-expanded={userMenuOpen}
                onClick={() => setUserMenuOpen((prev) => !prev)}
                style={{
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  background: "none",
                  border: "none",
                  padding: 0,
                  borderRadius: "50%",
                }}
              >
                <Avatar
                  style={{
                    backgroundColor: "var(--emerald-700)",
                    color: "#FFFFFF",
                    fontWeight: 600,
                  }}
                >
                  {userName.charAt(0).toUpperCase()}
                </Avatar>
              </button>

              {userMenuOpen && (
                <div
                  role="menu"
                  aria-label="Menu akun"
                  style={{
                    position: "absolute",
                    right: 0,
                    top: "calc(100% + 8px)",
                    minWidth: 220,
                    background: "#FFFFFF",
                    border: "1px solid var(--border-subtle)",
                    borderRadius: 12,
                    boxShadow: "0 12px 32px rgba(28, 27, 24, 0.12)",
                    padding: 6,
                    zIndex: 200,
                    display: "flex",
                    flexDirection: "column",
                    gap: 2,
                  }}
                >
                  <div
                    style={{
                      padding: "8px 10px",
                      display: "flex",
                      alignItems: "center",
                      gap: 10,
                    }}
                  >
                    <UserIcon size={15} style={{ color: "var(--text-muted)", flexShrink: 0 }} />
                    <div style={{ minWidth: 0, display: "flex", flexDirection: "column" }}>
                      <span
                        style={{
                          fontSize: 13,
                          fontWeight: 600,
                          color: "var(--text-primary)",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        {userName}
                      </span>
                      <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
                        {userEmail && userEmail !== userName ? `${userEmail} · ${userRole}` : userRole}
                      </span>
                    </div>
                  </div>

                  <div style={{ height: 1, background: "var(--border-subtle)", margin: "4px 0" }} />

                  {userRole === "ADMIN" && (
                    <Link
                      href="/settings"
                      role="menuitem"
                      onClick={() => setUserMenuOpen(false)}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        padding: "8px 10px",
                        borderRadius: 8,
                        fontSize: 13,
                        color: "var(--text-primary)",
                        textDecoration: "none",
                      }}
                    >
                      <SettingsIcon size={15} style={{ color: "var(--text-secondary)" }} />
                      Pengaturan
                    </Link>
                  )}

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setUserMenuOpen(false);
                      logoutClient();
                    }}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      padding: "8px 10px",
                      borderRadius: 8,
                      fontSize: 13,
                      color: "var(--danger-700)",
                      background: "none",
                      border: "none",
                      cursor: "pointer",
                      width: "100%",
                      textAlign: "left",
                    }}
                  >
                    <LogOut size={15} />
                    Keluar
                  </button>
                </div>
              )}
            </div>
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
              background: "var(--bg-root)",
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
