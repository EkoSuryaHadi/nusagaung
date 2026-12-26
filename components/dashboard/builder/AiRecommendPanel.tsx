"use client";

import React, { useState, useEffect, useCallback } from "react";
import { Sparkles, Plus, CheckCircle2, Loader2, X, Layers, Cpu } from "lucide-react";
import { authFetch } from "@/lib/auth-client";
import type { WidgetRecommendation } from "@/lib/ai-dashboard-generator";

interface TableOption {
  layer: string;
  tableName: string;
  displayName: string;
}

interface AiRecommendPanelProps {
  open: boolean;
  tables: TableOption[];
  defaultSource?: string;
  onClose: () => void;
  onAddWidget: (widget: WidgetRecommendation["widget"]) => void;
  onAddAll: (widgets: WidgetRecommendation["widget"][]) => void;
}

const CATEGORY_LABELS: Record<string, string> = {
  trend: "Tren Waktu",
  threshold: "Ambang Batas",
  kpi: "Ringkasan KPI",
  comparison: "Perbandingan",
  distribution: "Proporsi",
  detail: "Log Detail",
};

export function AiRecommendPanel({
  open,
  tables,
  defaultSource,
  onClose,
  onAddWidget,
  onAddAll,
}: AiRecommendPanelProps) {
  const [selectedSource, setSelectedSource] = useState("");
  const [prompt, setPrompt] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [domain, setDomain] = useState<string>("");
  const [sourceEngine, setSourceEngine] = useState<string>("");
  const [engineNotice, setEngineNotice] = useState("");
  const [summary, setSummary] = useState<string>("");
  const [recommendations, setRecommendations] = useState<WidgetRecommendation[]>([]);
  const [addedIds, setAddedIds] = useState<Set<string>>(new Set());

  // Default to silver/gold table or passed defaultSource
  useEffect(() => {
    if (!open) return;
    if (defaultSource) {
      const norm = defaultSource.includes("/")
        ? `${defaultSource.split("/")[0].toLowerCase()}/${defaultSource.split("/").slice(1).join("/")}`
        : defaultSource;
      setSelectedSource(norm);
    } else if (!selectedSource && tables.length > 0) {
      const preferred =
        tables.find((t) => t.layer.toLowerCase() === "silver") ||
        tables.find((t) => t.layer.toLowerCase() === "gold") ||
        tables[0];
      if (preferred) {
        setSelectedSource(`${preferred.layer.toLowerCase()}/${preferred.tableName}`);
      }
    }
  }, [open, defaultSource, tables, selectedSource]);

  const fetchRecommendations = useCallback(
    async (source: string, userPrompt = "") => {
      if (!source) return;
      setLoading(true);
      setError("");
      try {
        const res = await authFetch("/api/dashboards/ai-recommend", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ dataSource: source, prompt: userPrompt }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Gagal memuat rekomendasi visual");
        setDomain(data.domain || "");
        setSourceEngine(data.source || "");
        setEngineNotice(data.aiNotice || "");
        setSummary(data.summary || "");
        setRecommendations(data.recommendations || []);
        setAddedIds(new Set());
      } catch (err: any) {
        setError(err.message || "Gagal menganalisa tabel");
        setRecommendations([]);
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (open && selectedSource) {
      fetchRecommendations(selectedSource, "");
    }
  }, [open, selectedSource, fetchRecommendations]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-end bg-black/30 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md h-full bg-(--bg-root) border-l border-(--border-default) shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 bg-white border-b border-(--border-subtle) flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-(--emerald-tint) text-(--emerald-700) flex items-center justify-center">
              <Sparkles size={16} />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-(--text-primary) m-0">
                Penasihat Visual AI
              </h3>
              <p className="text-xs text-(--text-muted) m-0">
                Rekomendasi chart otomatis berbasis profil data &amp; IoT
              </p>
            </div>
          </div>
          <button aria-label="Tutup"
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-(--text-muted) hover:bg-(--bg-subtle) cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* Source Selector & Optional Prompt */}
        <div className="p-4 bg-white border-b border-(--border-subtle) space-y-3">
          <div>
            <label className="block text-xs font-semibold text-(--text-secondary) mb-1">
              Pilih Sumber Data (Disarankan Layer Silver / Gold)
            </label>
            <select aria-label="Pilih Sumber Data"
              value={selectedSource}
              onChange={(e) => setSelectedSource(e.target.value)}
              className="input select w-full"
              style={{ fontSize: 12, padding: "6px 10px" }}
            >
              {tables.map((t) => {
                const val = `${t.layer.toLowerCase()}/${t.tableName}`;
                return (
                  <option key={val} value={val}>
                    [{t.layer.toUpperCase()}] {t.displayName || t.tableName}
                  </option>
                );
              })}
            </select>
          </div>

          <div className="flex gap-2">
            <input aria-label="Fokus rekomendasi"
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Fokus khusus (opsional), mis. deteksi overheat sensor..."
              className="input flex-1"
              style={{ fontSize: 12, padding: "6px 10px" }}
            />
            <button
              type="button"
              onClick={() => fetchRecommendations(selectedSource, prompt)}
              disabled={loading || !selectedSource}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-(--emerald-700) text-white hover:bg-[#094433] disabled:opacity-50 cursor-pointer"
            >
              Analisa
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {summary && (
            <div className="p-3 rounded-xl bg-(--emerald-tint) border border-(--emerald-border) text-xs text-(--emerald-700)">
              <div className="flex items-center justify-between gap-1.5 font-semibold mb-1">
                <span className="flex items-center gap-1.5">
                  <Cpu size={13} />
                  <span>
                    {domain === "IOT_TELEMETRY"
                      ? "Terdeteksi Data IoT Telemetry"
                      : "Hasil Analisa Profil Data"}
                  </span>
                </span>
                {sourceEngine && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] bg-white/80 text-(--emerald-700) border border-(--emerald-border)">
                    {sourceEngine === "llm" ? "AI LLM" : "Smart Engine"}
                  </span>
                )}
              </div>
              <p className="m-0 leading-relaxed text-[#1C4A3B]">{summary}</p>
              {engineNotice && (
                <p role="status" className="m-0 mt-1.5 leading-relaxed font-medium text-(--danger-700)">
                  {engineNotice}
                </p>
              )}
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-(--danger-tint) border border-(--danger-border) text-xs text-(--danger-700)">
              {error}
            </div>
          )}

          {loading ? (
            <div className="flex flex-col items-center justify-center py-12 text-(--text-muted) gap-2">
              <Loader2 size={22} className="animate-spin text-(--emerald-700)" />
              <span className="text-xs">Menganalisa skema &amp; distribusi data...</span>
            </div>
          ) : (
            recommendations.map((rec) => {
              const isAdded = addedIds.has(rec.id);
              return (
                <div
                  key={rec.id}
                  className="p-3.5 rounded-xl bg-white border border-(--border-subtle) hover:border-(--emerald-700) transition-all space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5 flex-wrap mb-1">
                        <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-(--emerald-tint) text-(--emerald-700)">
                          {rec.widget.type}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-[#F4F1EA] text-(--text-secondary)">
                          {CATEGORY_LABELS[rec.category] || rec.category}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-xs font-mono bg-(--gold-tint) text-(--gold-700)">
                          {rec.recommendedAgg}
                        </span>
                      </div>
                      <h4 className="text-xs font-semibold text-(--text-primary) m-0">
                        {rec.widget.title}
                      </h4>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onAddWidget(rec.widget);
                        setAddedIds((prev) => new Set(prev).add(rec.id));
                      }}
                      className={`shrink-0 flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-all ${
                        isAdded
                          ? "bg-(--emerald-tint) text-(--emerald-700) border border-(--emerald-border)"
                          : "bg-(--emerald-700) text-white hover:bg-[#094433]"
                      }`}
                    >
                      {isAdded ? <CheckCircle2 size={12} /> : <Plus size={12} />}
                      <span>{isAdded ? "Ditambahkan" : "Tambah"}</span>
                    </button>
                  </div>
                  <p className="text-xs text-(--text-secondary) leading-relaxed m-0">
                    {rec.reason}
                  </p>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        {recommendations.length > 0 && !loading && (
          <div className="p-4 bg-white border-t border-(--border-subtle) flex items-center justify-between gap-2">
            <span className="text-xs text-(--text-muted)">
              {recommendations.length} rekomendasi siap pakai
            </span>
            <button
              type="button"
              onClick={() => {
                onAddAll(recommendations.map((r) => r.widget));
                onClose();
              }}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-(--emerald-700) text-white hover:bg-[#094433] cursor-pointer"
            >
              <Layers size={13} />
              <span>Terapkan Semua ke Canvas</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
