"use client";

import { useState, useEffect, useMemo } from "react";
import { authFetch } from "@/lib/auth-client";
import { Plus, Trash2, Type } from "lucide-react";
import { JoinKeyMapping, ConfigState } from "./constants";
import { Field } from "./ui";

// ──────────────────────────────────────────────
// Join Config Panel (Advanced Blending & Fuzzy Match)
// ──────────────────────────────────────────────

export function JoinConfigPanel({
  config,
  set,
  availableColumns = [],
}: {
  config: ConfigState;
  set: (k: keyof ConfigState, v: unknown) => void;
  availableColumns?: string[];
}) {
  const [lakehouseTables, setLakehouseTables] = useState<Array<{ layer: string; name: string; full: string }>>([]);
  const [loadingTables, setLoadingTables] = useState(false);
  const [useCustomSource, setUseCustomSource] = useState(false);

  // Fetch tables from Lakehouse
  useEffect(() => {
    let mounted = true;
    async function loadTables() {
      setLoadingTables(true);
      try {
        const res = await authFetch("/api/lakehouse/tables");
        if (res.ok) {
          const data = await res.json();
          if (mounted && Array.isArray(data)) {
            const list = data.map((t: any) => ({
              layer: (t.layer || "bronze").toLowerCase(),
              name: t.name,
              full: `${(t.layer || "bronze").toLowerCase()}.${t.name}`,
            }));
            setLakehouseTables(list);
          }
        }
      } catch (err) {
        console.error("Error loading lakehouse tables:", err);
      } finally {
        if (mounted) setLoadingTables(false);
      }
    }
    loadTables();
    return () => {
      mounted = false;
    };
  }, []);

  const mappings: JoinKeyMapping[] = useMemo(() => {
    if (config.joinKeyMappings && config.joinKeyMappings.length > 0) {
      return config.joinKeyMappings;
    }
    if (config.leftKeys && config.leftKeys.length > 0) {
      const right = config.rightKeys || config.leftKeys;
      return config.leftKeys.map((lk, idx) => ({
        leftKey: lk,
        rightKey: right[idx] || lk,
      }));
    }
    if (config.joinKey) {
      return [{ leftKey: config.joinKey, rightKey: config.joinKey }];
    }
    return [{ leftKey: "", rightKey: "" }];
  }, [config.joinKeyMappings, config.leftKeys, config.rightKeys, config.joinKey]);

  const updateMappings = (newMappings: JoinKeyMapping[]) => {
    const leftKeys = newMappings.map((m) => m.leftKey.trim()).filter(Boolean);
    const rightKeys = newMappings.map((m) => m.rightKey.trim()).filter(Boolean);
    set("joinKeyMappings", newMappings);
    set("leftKeys", leftKeys);
    set("rightKeys", rightKeys);
    set("joinKey", leftKeys[0] || "");
  };

  const addMappingRow = () => {
    updateMappings([...mappings, { leftKey: "", rightKey: "" }]);
  };

  const removeMappingRow = (index: number) => {
    if (mappings.length <= 1) {
      updateMappings([{ leftKey: "", rightKey: "" }]);
      return;
    }
    const next = mappings.filter((_, i) => i !== index);
    updateMappings(next);
  };

  const updateMappingRow = (index: number, patch: Partial<JoinKeyMapping>) => {
    const next = mappings.map((item, i) => (i === index ? { ...item, ...patch } : item));
    updateMappings(next);
  };

  const joinTypes = [
    { value: "INNER", label: "INNER", desc: "Baris cocok di kedua tabel" },
    { value: "LEFT", label: "LEFT", desc: "Semua baris kiri + cocok kanan" },
    { value: "RIGHT", label: "RIGHT", desc: "Semua baris kanan + cocok kiri" },
    { value: "FULL", label: "FULL", desc: "Semua baris kedua tabel" },
    { value: "LEFT_ANTI", label: "ANTI (LEFT)", desc: "Baris kiri tanpa kecocokan kanan" },
    { value: "RIGHT_ANTI", label: "ANTI (RIGHT)", desc: "Baris kanan tanpa kecocokan kiri" },
  ];

  const currentJoinType = config.joinType || "INNER";
  const fuzzyThresholdPct = Math.round((config.fuzzyThreshold ?? 0.75) * 100);

  return (
    <div className="space-y-4">
      {/* ── 1. Join Type Selection ── */}
      <Field label="Tipe Penggabungan (Join Type)">
        <div className="grid grid-cols-3 gap-2">
          {joinTypes.map((jt) => {
            const isSelected = currentJoinType === jt.value;
            return (
              <button
                key={jt.value}
                type="button"
                onClick={() => set("joinType", jt.value)}
                className={`p-2 rounded-lg border text-left transition-all cursor-pointer ${
                  isSelected
                    ? "border-(--emerald-700) bg-(--emerald-tint) text-(--emerald-700)"
                    : "border-(--border-subtle) bg-white text-(--text-secondary) hover:border-(--emerald-700)"
                }`}
              >
                <div className="text-xs font-bold">{jt.label}</div>
                <div className="text-xs opacity-75 line-clamp-1">{jt.desc}</div>
              </button>
            );
          })}
        </div>
      </Field>

      {/* ── 2. Target Table Source ── */}
      <Field
        label="Tabel Target / Sumber Kedua"
        helper="Pilih tabel dari Lakehouse atau gunakan nama tabel/urutan langkah kustom"
      >
        <div className="space-y-2">
          {!useCustomSource ? (
            <div className="flex gap-2">
              <select aria-label="Sumber join"
                value={config.joinSource ?? ""}
                onChange={(e) => {
                  if (e.target.value === "__custom__") {
                    setUseCustomSource(true);
                  } else {
                    set("joinSource", e.target.value);
                  }
                }}
                className="input select text-xs flex-1"
              >
                <option value="">-- Pilih Tabel Lakehouse --</option>
                {lakehouseTables.map((t) => (
                  <option key={t.full} value={t.full}>
                    {t.layer.toUpperCase()} • {t.name}
                  </option>
                ))}
                <option value="__custom__">✏️ Masukkan manual (nama tabel / step #)...</option>
              </select>
              <button
                type="button"
                onClick={() => setUseCustomSource(true)}
                className="btn btn-secondary text-xs px-2"
                title="Input manual"
              >
                Manual
              </button>
            </div>
          ) : (
            <div className="flex gap-2">
              <input aria-label="Sumber join manual"
                type="text"
                value={config.joinSource ?? ""}
                onChange={(e) => set("joinSource", e.target.value)}
                placeholder="misal: silver.customers atau 1 (step order)"
                className="input text-xs flex-1 font-mono"
              />
              <button
                type="button"
                onClick={() => setUseCustomSource(false)}
                className="btn btn-secondary text-xs px-2"
              >
                Pilih Tabel
              </button>
            </div>
          )}
        </div>
      </Field>

      {/* ── 3. Multi-Key Mapping ── */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <label className="text-xs font-medium text-(--text-primary) flex items-center gap-1.5">
            <span>Kunci Penggabungan (Join Keys)</span>
            <span className="text-xs text-(--text-muted)">({mappings.length} kunci)</span>
          </label>
          <button
            type="button"
            onClick={addMappingRow}
            className="text-xs text-(--emerald-700) font-medium hover:underline flex items-center gap-1 cursor-pointer"
          >
            <Plus size={12} /> Tambah Kunci
          </button>
        </div>

        <div className="space-y-2">
          {mappings.map((m, idx) => (
            <div
              key={idx}
              className="flex items-center gap-2 p-2 rounded-lg bg-white border border-(--border-subtle)"
            >
              <div className="flex-1">
                <input aria-label="Kolom kunci tabel kiri"
                  list="join-left-cols"
                  value={m.leftKey}
                  onChange={(e) => updateMappingRow(idx, { leftKey: e.target.value })}
                  placeholder="Kolom tabel kiri..."
                  className="input text-xs w-full py-1 px-2 font-mono"
                />
              </div>
              <span className="text-xs font-bold text-(--emerald-700)">=</span>
              <div className="flex-1">
                <input aria-label="Kolom kunci tabel kanan"
                  value={m.rightKey}
                  onChange={(e) => updateMappingRow(idx, { rightKey: e.target.value })}
                  placeholder="Kolom tabel kanan..."
                  className="input text-xs w-full py-1 px-2 font-mono"
                />
              </div>
              <button
                type="button"
                onClick={() => removeMappingRow(idx)}
                className="p-1 rounded text-(--text-muted) hover:text-(--danger-700) transition-colors cursor-pointer"
                title="Hapus baris kunci"
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))}
        </div>

        <datalist id="join-left-cols">
          {availableColumns.map((col) => (
            <option key={col} value={col} />
          ))}
        </datalist>
      </div>

      {/* ── 4. Fuzzy Matching Card (Typo-Tolerant) ── */}
      <div className="p-3 rounded-lg border border-(--gold-border) bg-(--gold-tint)/70 space-y-3">
        <div className="flex items-center justify-between">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={!!config.fuzzyMatch}
              onChange={(e) => set("fuzzyMatch", e.target.checked)}
              className="checkbox"
            />
            <span className="text-xs font-semibold text-(--gold-700)">
              Fuzzy Matching (Pencocokan Cerdas Teks / Typo)
            </span>
          </label>
          <span className="text-xs px-1.5 py-0.5 rounded bg-white border border-(--gold-border) text-(--gold-700) font-mono">
            difflib
          </span>
        </div>

        {config.fuzzyMatch && (
          <div className="space-y-3 pt-2 border-t border-(--gold-border)">
            <p className="text-xs text-(--text-secondary) leading-relaxed">
              Mencocokkan baris meskipun ada perbedaan penulisan, singkatan, atau typo (misal: <em>&ldquo;PT Indofood CBP Sukses&rdquo;</em> vs <em>&ldquo;PT. Indofood&rdquo;</em>).
            </p>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-xs text-(--text-muted) block mb-0.5">Kolom Teks Kiri</label>
                <input aria-label="Kolom Teks Kiri"
                  list="join-left-cols"
                  value={config.fuzzyLeftKey ?? mappings[0]?.leftKey ?? ""}
                  onChange={(e) => set("fuzzyLeftKey", e.target.value)}
                  placeholder="misal: vendor_name"
                  className="input text-xs w-full py-1 px-2 font-mono"
                />
              </div>
              <div>
                <label className="text-xs text-(--text-muted) block mb-0.5">Kolom Teks Kanan</label>
                <input aria-label="Kolom Teks Kanan"
                  value={config.fuzzyRightKey ?? mappings[0]?.rightKey ?? ""}
                  onChange={(e) => set("fuzzyRightKey", e.target.value)}
                  placeholder="misal: official_name"
                  className="input text-xs w-full py-1 px-2 font-mono"
                />
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-(--text-secondary)">Tingkat Kesamaan (Threshold):</span>
                <span className="font-mono text-(--emerald-700) font-bold">{fuzzyThresholdPct}%</span>
              </div>
              <input aria-label="Ambang kemiripan"
                type="range"
                min="60"
                max="95"
                step="1"
                value={fuzzyThresholdPct}
                onChange={(e) => set("fuzzyThreshold", parseInt(e.target.value) / 100)}
                className="w-full accent-(--emerald-700) cursor-pointer"
              />
              <div className="flex justify-between text-xs text-(--text-muted)">
                <span>60% (Lebih Longgar)</span>
                <span>75% (Rekomendasi)</span>
                <span>95% (Ketat)</span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
