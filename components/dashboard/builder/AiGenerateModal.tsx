"use client";

import { useState } from "react";
import { Sparkles, X } from "lucide-react";
import { authFetch } from "@/lib/auth-client";

interface TableOption {
  layer: string;
  tableName: string;
  displayName: string;
}

interface AiGenerateModalProps {
  open: boolean;
  tables: TableOption[];
  onClose: () => void;
  onGenerated: (payload: {
    name: string;
    widgets: any[];
    source?: string;
    warnings?: string[];
    repaired?: number;
    understood?: string;
  }) => void;
}

export function AiGenerateModal({
  open,
  tables,
  onClose,
  onGenerated,
}: AiGenerateModalProps) {
  const [dataSource, setDataSource] = useState("");
  const [prompt, setPrompt] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  async function handleGenerate() {
    if (!dataSource) {
      setError("Pilih tabel Lakehouse terlebih dahulu.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch("/api/dashboards/ai-generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dataSource, prompt }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal membuat dashboard otomatis");
      onGenerated({
        name: data.name,
        widgets: data.widgets || [],
        source: data.source,
        warnings: data.warnings || [],
        repaired: data.repaired || 0,
        understood: data.understood || "",
      });
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Gagal menghubungi AI Generator");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: "rgba(28, 27, 24, 0.4)", backdropFilter: "blur(3px)" }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white border border-[#EAE5DA] rounded-2xl shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-[#EAE5DA] bg-[#FAF8F5] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#E6F2EE] text-[#0D5C46] flex items-center justify-center">
              <Sparkles size={16} />
            </div>
            <div>
              <h3 className="text-base font-semibold text-[#1C1B18] m-0">
                Buat Dashboard Otomatis (AI)
              </h3>
              <p className="text-xs text-[#6E685C] m-0">
                Pilih tabel & tujuan bisnis — layout 12-kolom disusun instan
              </p>
            </div>
          </div>
          <button aria-label="Tutup"
            type="button"
            onClick={onClose}
            className="p-1 text-[#6E685C] hover:text-[#1C1B18] bg-transparent border-0 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-[#1C1B18]">Sumber Tabel Lakehouse</span>
            <select
              value={dataSource}
              onChange={(e) => setDataSource(e.target.value)}
              className="h-9 rounded-lg border border-[#DDD6C7] bg-[#FAF8F5] px-3 text-xs text-[#1C1B18] focus:border-[#0D5C46] focus:bg-white focus:outline-none"
            >
              <option value="">Pilih tabel…</option>
              {tables.map((t) => {
                const key = `${t.layer.toLowerCase()}/${t.tableName}`;
                return (
                  <option key={key} value={key}>
                    [{t.layer}] {t.displayName || t.tableName}
                  </option>
                );
              })}
            </select>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-[#1C1B18]">
              Tujuan Analitik (Opsional)
            </span>
            <textarea
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Contoh: Monitoring omzet penjualan harian, perbandingan per provinsi, dan KPI pencapaian target..."
              className="rounded-lg border border-[#DDD6C7] bg-white p-3 text-xs text-[#1C1B18] focus:border-[#0D5C46] focus:outline-none resize-none"
            />
          </label>

          {error && (
            <div className="bg-[#FEF3F2] border border-[#FECDCA] text-[#B42318] text-xs rounded-lg px-3 py-2">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="btn btn-secondary text-xs"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={handleGenerate}
              disabled={loading || !dataSource}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0D5C46] hover:bg-[#127358] disabled:opacity-50 text-white text-xs font-medium cursor-pointer"
            >
              <Sparkles size={14} />
              {loading ? "Menyusun Dashboard..." : "Generate Dashboard"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
