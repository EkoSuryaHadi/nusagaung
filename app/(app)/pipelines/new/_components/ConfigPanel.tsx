"use client";

import { StepIcon } from "@/components/StepIcon";
import { STEP_TYPES, PipelineNode, ConfigState } from "./constants";
import { Field } from "./ui";
import { TransformConfigPanel } from "./TransformConfigPanel";
import { JoinConfigPanel } from "./JoinConfigPanel";

// ──────────────────────────────────────────────
// Config Panel per step type
// ──────────────────────────────────────────────

export function ConfigPanel({
  node,
  config,
  onChange,
  onDelete,
  availableColumns = [],
}: {
  node: PipelineNode;
  config: ConfigState;
  onChange: (patch: ConfigState) => void;
  onDelete: () => void;
  availableColumns?: string[];
}) {
  const info = STEP_TYPES.find((s) => s.type === node.type)!;

  const set = (k: keyof ConfigState, v: unknown) => onChange({ [k]: v });

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-sm text-(--text-primary) flex items-center gap-2">
          <span className="w-6 h-6 rounded flex items-center justify-center bg-(--emerald-tint) text-(--emerald-700)">
            <StepIcon type={node.type} size={14} />
          </span>
          {info.label} Pengaturan
        </h3>
        <button
          onClick={onDelete}
          className="text-xs px-2.5 py-1 rounded-md bg-(--danger-tint) text-(--danger-700) hover:bg-[#FEE4E2] border border-(--danger-border) transition-all cursor-pointer"
        >
          Hapus
        </button>
      </div>

      <div className="text-xs uppercase tracking-wider font-medium text-(--text-muted)">
        Langkah #{node.order}
      </div>

      {/* ── SOURCE ── */}
      {node.type === "SOURCE" && (
        <Field label="ID Sumber" helper="ID sumber data yang dibaca">
          <input aria-label="ID sumber data"
            value={config.sourceId ?? ""}
            onChange={(e) => set("sourceId", e.target.value)}
            placeholder="e.g. 1"
            className="input"
          />
        </Field>
      )}

      {/* ── CLEAN ── */}
      {node.type === "CLEAN" && (
        <div className="space-y-3">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={config.stripWhitespace ?? true}
              onChange={(e) => set("stripWhitespace", e.target.checked)}
              className="checkbox"
            />
            <span className="text-xs text-(--text-secondary)">Hapus Spasi Berlebih (Strip Whitespace)</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={config.deduplicate ?? true}
              onChange={(e) => set("deduplicate", e.target.checked)}
              className="checkbox"
            />
            <span className="text-xs text-(--text-secondary)">Hapus Duplikat (Deduplicate)</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={config.fillNulls ?? false}
              onChange={(e) => set("fillNulls", e.target.checked)}
              className="checkbox"
            />
            <span className="text-xs text-(--text-secondary)">Isi Nilai Kosong (Fill Nulls)</span>
          </label>
          {config.fillNulls && (
            <Field label="Nilai Pengganti Null">
              <input aria-label="Nilai pengganti data kosong"
                value={config.fillNullsValue ?? ""}
                onChange={(e) => set("fillNullsValue", e.target.value)}
                placeholder="e.g. 0 atau N/A"
                className="input"
              />
            </Field>
          )}
        </div>
      )}

      {/* ── VALIDATE ── */}
      {node.type === "VALIDATE" && (
        <div className="space-y-3">
          <Field label="Aturan Validasi" helper="Format: kolom:tipe (misal: age:int, email:string)">
            <textarea aria-label="Aturan validasi"
              value={config.validationRules ?? ""}
              onChange={(e) => set("validationRules", e.target.value)}
              rows={3}
              placeholder={"age:int\nemail:string\nprice:float"}
              className="input resize-none font-mono text-xs"
            />
          </Field>
          <Field label="Mode Penanganan">
            <select aria-label="Mode validasi"
              value={config.validationMode ?? "flag"}
              onChange={(e) => set("validationMode", e.target.value)}
              className="input"
            >
              <option value="flag">🏷️ Flag — add _validation_issues column</option>
              <option value="drop">🗑️ Drop — remove invalid rows</option>
            </select>
          </Field>
        </div>
      )}

      {/* ── TRANSFORM ── */}
      {node.type === "TRANSFORM" && (
        <TransformConfigPanel
          config={config}
          set={set}
          availableColumns={availableColumns}
        />
      )}

      {/* ── JOIN (Visual Builder & Fuzzy Match) ── */}
      {node.type === "JOIN" && (
        <JoinConfigPanel
          config={config}
          set={set}
          availableColumns={availableColumns}
        />
      )}

      {/* ── FILTER ── */}
      {node.type === "FILTER" && (
        <Field label="Kondisi Filter" helper="Kondisi seperti WHERE di SQL, misal: status = 'aktif' AND umur > 18">
          <textarea aria-label="Kondisi filter"
            value={config.filterCondition ?? ""}
            onChange={(e) => set("filterCondition", e.target.value)}
            rows={3}
            placeholder={"status = 'active' AND age > 18"}
            className="input resize-none"
          />
        </Field>
      )}

      {/* ── CATEGORIZE ── */}
      {node.type === "CATEGORIZE" && (
        <div className="space-y-3">
          <Field label="Kolom yang Dikategorikan" helper="Nama kolom">
            <input aria-label="Kolom kategorisasi"
              value={config.categorizeField ?? ""}
              onChange={(e) => set("categorizeField", e.target.value)}
              placeholder="misal: amount"
              className="input"
            />
          </Field>
          <Field label="Kategori" helper="Satu per baris, label: kondisi. Misal Rendah: jumlah < 100">
            <textarea aria-label="Aturan kategori"
              value={config.categories ?? ""}
              onChange={(e) => set("categories", e.target.value)}
              rows={4}
              placeholder={"Low: amount < 100\nMedium: amount >= 100 AND amount < 1000\nHigh: amount >= 1000"}
              className="input resize-none"
            />
          </Field>
        </div>
      )}

      {/* ── AGGREGATE ── */}
      {node.type === "AGGREGATE" && (
        <div className="space-y-3">
          <Field label="Kelompokkan Berdasarkan" helper="Pisahkan nama kolom dengan koma">
            <input aria-label="Kolom pengelompokan"
              value={config.groupBy ?? ""}
              onChange={(e) => set("groupBy", e.target.value)}
              placeholder="misal: region, category"
              className="input"
            />
          </Field>
          <Field label="Agregasi" helper="Satu per baris, alias = FUNGSI(kolom). Misal total = SUM(jumlah)">
            <textarea aria-label="Agregasi"
              value={config.aggregations ?? ""}
              onChange={(e) => set("aggregations", e.target.value)}
              rows={4}
              placeholder={"total = SUM(amount)\ncount = COUNT(*)\navg_price = AVG(price)"}
              className="input resize-none"
            />
          </Field>
        </div>
      )}

      {/* ── SORT ── */}
      {node.type === "SORT" && (
        <div className="space-y-3">
          <Field label="Kolom Urutan">
            <input aria-label="Kolom urutan"
              value={config.sortField ?? ""}
              onChange={(e) => set("sortField", e.target.value)}
              placeholder="misal: created_at"
              className="input"
            />
          </Field>
          <Field label="Arah">
            <select aria-label="Arah urutan"
              value={config.sortDirection ?? "ASC"}
              onChange={(e) => set("sortDirection", e.target.value)}
              className="input"
            >
              <option value="ASC">Naik (A→Z)</option>
              <option value="DESC">Turun (Z→A)</option>
            </select>
          </Field>
        </div>
      )}

      {/* ── PIVOT ── */}
      {node.type === "PIVOT" && (
        <div className="space-y-3">
          <Field label="Kolom Baris" helper="Kolom yang menjadi baris">
            <input aria-label="Baris pivot"
              value={config.pivotRows ?? ""}
              onChange={(e) => set("pivotRows", e.target.value)}
              placeholder="misal: product"
              className="input"
            />
          </Field>
          <Field label="Kolom Pivot" helper="Kolom yang menjadi judul kolom">
            <input aria-label="Kolom pivot"
              value={config.pivotColumns ?? ""}
              onChange={(e) => set("pivotColumns", e.target.value)}
              placeholder="misal: month"
              className="input"
            />
          </Field>
          <Field label="Kolom Nilai" helper="Kolom yang nilainya dihitung">
            <input aria-label="Nilai pivot"
              value={config.pivotValues ?? ""}
              onChange={(e) => set("pivotValues", e.target.value)}
              placeholder="misal: revenue"
              className="input"
            />
          </Field>
        </div>
      )}

      {/* ── ANOMALY_DETECT ── */}
      {node.type === "ANOMALY_DETECT" && (
        <div className="space-y-3">
          <Field label="Kolom Target" helper="Kolom angka, pisahkan dengan koma. Kosongkan untuk memakai semua">
            <input aria-label="Kolom deteksi anomali"
              value={config.anomalyColumns ?? ""}
              onChange={(e) => set("anomalyColumns", e.target.value)}
              placeholder="misal: amount, price, quantity"
              className="input"
            />
          </Field>
          <Field label="Ambang Kontaminasi" helper="Perkiraan porsi anomali. 0.01 = 1%, 0.05 = 5%">
            <input aria-label="Tingkat kontaminasi anomali"
              type="number"
              step="0.01"
              min="0.01"
              max="0.20"
              value={config.anomalyContamination ?? 0.05}
              onChange={(e) => set("anomalyContamination", parseFloat(e.target.value) || 0.05)}
              className="input"
            />
          </Field>
          <div className="p-2.5 rounded-lg bg-(--gold-tint) border border-(--gold-border) text-xs text-(--gold-700)">
            ℹ️ Disematkan kolom <code className="font-mono">_anomaly_score</code> (0-1) dan <code className="font-mono">_anomaly_label</code> (NORMAL/ANOMALY) menggunakan algoritma <strong>IsolationForest</strong> ML.
          </div>
        </div>
      )}

      {/* ── OUTPUT ── */}
      {node.type === "OUTPUT" && (
        <div className="space-y-3">
          <Field label="Layer Output">
            <select aria-label="Layer output"
              value={config.outputLayer ?? "SILVER"}
              onChange={(e) => set("outputLayer", e.target.value)}
              className="input"
            >
              <option value="SILVER">Silver — Cleaned data</option>
              <option value="BRONZE">Bronze — Enriched data</option>
              <option value="GOLD">Gold — KPI Teragregasi</option>
            </select>
          </Field>
          {(config.outputLayer ?? "SILVER") === "GOLD" && (
            <div className="bg-(--gold-tint) border border-(--gold-border) rounded-lg px-3 py-2 flex items-start gap-2">
              <span className="text-sm shrink-0 leading-4">⚠️</span>
              <span className="text-xs text-(--gold-700) leading-relaxed">
                Output ke GOLD memerlukan AGGREGATE, JOIN, atau PIVOT step sebelumnya. Pastikan sudah ditambahkan!
              </span>
            </div>
          )}
          <Field label="Nama Tabel Output" helper="Nama tabel hasil di lakehouse">
            <input aria-label="Nama tabel output"
              value={config.outputTable ?? ""}
              onChange={(e) => set("outputTable", e.target.value)}
              placeholder="misal: clean_orders"
              className="input"
            />
          </Field>
        </div>
      )}
    </div>
  );
}
