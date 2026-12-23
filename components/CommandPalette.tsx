"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { Modal, message } from "antd";
import type { InputRef } from "antd";
import { Input } from "antd";
import { useRouter } from "next/navigation";
import { authFetch, logoutClient } from "@/lib/auth-client";
import { useCanMutate } from "@/hooks/useCanMutate";
import type { SearchResult } from "@/app/api/search/route";
import { ChartColumn, GitBranch, Gauge as GaugeIcon, Database as DatabaseIcon, Heart as HeartIcon, Workflow as WorkflowIcon, CirclePlay, Plus as PlusIcon, Bot as BotIcon, Search as SearchIcon, Send as SendIcon, Table2, Zap as ZapIcon, LogOut } from "lucide-react";

interface CommandItem {
  key: string;
  title: string;
  subtitle?: string;
  group: "Data" | "Halaman" | "Aksi";
  icon: React.ReactNode;
  keywords?: string;
  action: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

const RESULT_ICONS: Record<SearchResult["type"], React.ReactNode> = {
  table: <Table2 size="1em" className="anticon" />,
  pipeline: <WorkflowIcon size="1em" className="anticon" />,
  source: <DatabaseIcon size="1em" className="anticon" />,
  dashboard: <ChartColumn size="1em" className="anticon" />,
};

const PAGES: { href: string; title: string; icon: React.ReactNode; keywords?: string }[] = [
  { href: "/dashboard", title: "Beranda", icon: <GaugeIcon size="1em" className="anticon" />, keywords: "ringkasan home" },
  { href: "/sources", title: "Sumber Data", icon: <DatabaseIcon size="1em" className="anticon" />, keywords: "unggah upload ingest" },
  { href: "/pipelines", title: "Pipeline ETL", icon: <WorkflowIcon size="1em" className="anticon" />, keywords: "transformasi" },
  { href: "/streaming", title: "Monitor Streaming", icon: <ZapIcon size="1em" className="anticon" />, keywords: "event real-time" },
  { href: "/lakehouse", title: "Penjelajah Lakehouse", icon: <DatabaseIcon size="1em" className="anticon" />, keywords: "bronze silver gold tabel" },
  { href: "/lineage", title: "Silsilah Data", icon: <GitBranch size="1em" className="anticon" />, keywords: "lineage dampak" },
  { href: "/health-monitor", title: "Kesehatan Mesin", icon: <HeartIcon size="1em" className="anticon" />, keywords: "duckdb minio status" },
  { href: "/dashboards", title: "Dashboard", icon: <ChartColumn size="1em" className="anticon" />, keywords: "penyusun visual grafik laporan" },
  { href: "/tanya-data", title: "Tanya Data", icon: <BotIcon size="1em" className="anticon" />, keywords: "ai sql pertanyaan" },
  { href: "/reverse-etl", title: "Reverse ETL", icon: <SendIcon size="1em" className="anticon" />, keywords: "webhook kirim" },
];

export default function CommandPalette({ open, onClose }: CommandPaletteProps) {
  const router = useRouter();
  const canEdit = useCanMutate();
  const listId = useId();
  const inputRef = useRef<InputRef>(null);
  const [term, setTerm] = useState("");
  const [active, setActive] = useState(0);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searchState, setSearchState] = useState<"idle" | "loading" | "error">("idle");

  const query = term.trim();

  useEffect(() => {
    if (!open || query.length < 2) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setSearchState("loading");
      try {
        const res = await authFetch(`/api/search?q=${encodeURIComponent(query)}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (cancelled) return;
        setResults(data.results ?? []);
        setSearchState("idle");
      } catch {
        if (cancelled) return;
        setResults([]);
        setSearchState("error");
      }
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, query]);

  const sendTestEvent = async () => {
    try {
      const res = await authFetch("/api/sources/stream-ingest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          event: "TEST_INGESTION_PULSE",
          source: "command_palette",
          payload: { value: Math.floor(Math.random() * 10000), ts: Date.now() },
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      message.success("Event uji terkirim.");
    } catch {
      message.error("Event uji gagal dikirim. Coba lagi.");
    }
  };

  const commands: CommandItem[] = [
    ...PAGES.map((p) => ({
      key: p.href,
      title: p.title,
      group: "Halaman" as const,
      icon: p.icon,
      keywords: p.keywords,
      action: () => router.push(p.href),
    })),
    ...(canEdit
      ? [
          { key: "new-source", title: "Tambah sumber data", icon: <PlusIcon size="1em" className="anticon" />, action: () => router.push("/sources/new") },
          { key: "new-pipeline", title: "Buat pipeline", icon: <PlusIcon size="1em" className="anticon" />, action: () => router.push("/pipelines/new") },
          { key: "new-dashboard", title: "Buat dashboard", icon: <PlusIcon size="1em" className="anticon" />, action: () => router.push("/dashboards/new") },
          { key: "test-event", title: "Kirim event uji streaming", icon: <CirclePlay size="1em" className="anticon" />, action: sendTestEvent },
        ].map((c) => ({ ...c, group: "Aksi" as const }))
      : []),
    {
      key: "logout",
      title: "Keluar dari akun",
      keywords: "logout log out sign out",
      group: "Aksi" as const,
      icon: <LogOut size="1em" className="anticon" />,
      action: logoutClient,
    },
  ];

  const needle = query.toLowerCase();
  const items: CommandItem[] = [
    ...(query.length >= 2
      ? results.map((r) => ({
          key: `${r.type}-${r.href}`,
          title: r.title,
          subtitle: r.subtitle,
          group: "Data" as const,
          icon: RESULT_ICONS[r.type],
          action: () => router.push(r.href),
        }))
      : []),
    ...commands.filter((c) => `${c.title} ${c.keywords ?? ""}`.toLowerCase().includes(needle)),
  ];
  const current = Math.min(active, Math.max(items.length - 1, 0));
  const optionId = (i: number) => `${listId}-${i}`;

  const run = (item: CommandItem | undefined) => {
    if (!item) return;
    onClose();
    item.action();
  };

  const move = (next: number) => {
    setActive(next);
    document.getElementById(optionId(next))?.scrollIntoView({ block: "nearest" });
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" && items.length) {
      e.preventDefault();
      move((current + 1) % items.length);
    } else if (e.key === "ArrowUp" && items.length) {
      e.preventDefault();
      move((current - 1 + items.length) % items.length);
    } else if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      e.preventDefault();
      run(items[current]);
    }
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      footer={null}
      closable={false}
      width={600}
      style={{ top: 96 }}
      title={<span className="sr-only">Cari dan jalankan perintah</span>}
      afterOpenChange={(isOpen) => {
        if (isOpen) {
          inputRef.current?.focus();
        } else {
          setTerm("");
          setActive(0);
          setResults([]);
          setSearchState("idle");
        }
      }}
      styles={{ header: { margin: 0, height: 0 }, content: { padding: 16 } }}
    >
      <Input
        ref={inputRef}
        prefix={<SearchIcon size="1em" className="anticon" style={{ color: "var(--emerald-700)", fontSize: 18, marginRight: 8 }} />}
        placeholder="Cari tabel, pipeline, sumber data, dashboard, atau halaman"
        value={term}
        onChange={(e) => {
          setTerm(e.target.value);
          setActive(0);
        }}
        onKeyDown={onKeyDown}
        variant="borderless"
        role="combobox"
        aria-label="Cari"
        aria-expanded={items.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={items.length ? optionId(current) : undefined}
        style={{ fontSize: 16, paddingBottom: 12, borderBottom: "1px solid var(--border-subtle)", borderRadius: 0 }}
      />

      <div id={listId} role="listbox" aria-label="Hasil" style={{ maxHeight: 400, overflowY: "auto", marginTop: 8 }}>
        {items.map((item, i) => (
          <React.Fragment key={item.key}>
            {item.group !== items[i - 1]?.group && (
              <div role="presentation" className="px-3 pt-3 pb-1 text-xs font-semibold text-(--text-muted)">
                {item.group}
              </div>
            )}
            <div
              id={optionId(i)}
              role="option"
              aria-selected={i === current}
              onMouseMove={() => i !== current && setActive(i)}
              onClick={() => run(item)}
              className="flex items-center gap-3 px-3 py-2.5 rounded-lg cursor-pointer"
              style={{ background: i === current ? "var(--emerald-tint)" : "transparent" }}
            >
              <span className="text-base text-(--emerald-700) flex" aria-hidden="true">{item.icon}</span>
              <span className="text-sm font-medium text-(--text-primary) truncate">{item.title}</span>
              {item.subtitle && (
                <span className="ml-auto text-xs text-(--text-muted) truncate max-w-[45%]">{item.subtitle}</span>
              )}
            </div>
          </React.Fragment>
        ))}
      </div>

      <p role="status" className="m-0 px-3 text-sm text-(--text-secondary)">
        {searchState === "error" ? (
          <span className="block py-3">Pencarian data gagal. Halaman dan aksi tetap bisa dibuka.</span>
        ) : items.length === 0 ? (
          <span className="block py-6 text-center">
            {searchState === "loading" ? "Mencari…" : `Tidak ada hasil untuk “${query}”.`}
          </span>
        ) : null}
      </p>

      <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 pt-3 px-3 border-t border-(--border-subtle) text-xs text-(--text-muted)">
        <span>↑ ↓ memilih</span>
        <span>Enter membuka</span>
        <span>Esc menutup</span>
      </div>
    </Modal>
  );
}
