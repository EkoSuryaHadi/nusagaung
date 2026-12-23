"use client";

import { useCallback, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { MEDALLION_BADGE_STYLES } from "@/lib/antd-theme";
import { QUALITY_CLEAN, QUALITY_DIRTY } from "@/lib/attention";

export interface LineageNode {
  id: string;
  layer: string;
  tableName: string;
  displayName: string;
  rowsCount: number;
  qualityScore: number | null;
}

export interface LineageEdge {
  id: string;
  source: string;
  target: string;
  pipelineId: number | null;
  transform: unknown;
}

const LAYERS = [
  { key: "BRONZE", desc: "Data mentah" },
  { key: "SILVER", desc: "Bersih dan tervalidasi" },
  { key: "GOLD", desc: "Siap analitik" },
] as const;

const FLOW_LIMIT = 8;

function qualityColors(score: number) {
  if (score < QUALITY_DIRTY) return { background: "var(--danger-tint)", color: "var(--danger-700)", borderColor: "var(--danger-border)" };
  if (score < QUALITY_CLEAN) return { background: "var(--gold-tint)", color: "var(--gold-700)", borderColor: "var(--gold-border)" };
  return { background: "var(--emerald-tint)", color: "var(--emerald-700)", borderColor: "var(--emerald-border)" };
}

/** Semua tabel yang terhubung ke `start`, ke arah hulu dan hilir. */
export function connectedIds(start: string, edges: Pick<LineageEdge, "source" | "target">[]): Set<string> {
  const seen = new Set([start]);
  const walk = (from: "source" | "target", to: "source" | "target") => {
    const queue = [start];
    const visited = new Set(queue);
    while (queue.length) {
      const id = queue.pop()!;
      for (const e of edges) {
        if (e[from] === id && !visited.has(e[to])) {
          visited.add(e[to]);
          seen.add(e[to]);
          queue.push(e[to]);
        }
      }
    }
  };
  walk("source", "target");
  walk("target", "source");
  return seen;
}

export default function LineageCanvas({
  nodes,
  edges,
  selectedId,
  onSelect,
}: {
  nodes: LineageNode[];
  edges: LineageEdge[];
  selectedId: string | null;
  onSelect: (node: LineageNode) => void;
}) {
  const canvasRef = useRef<HTMLDivElement>(null);
  const nodeRefs = useRef(new Map<string, HTMLButtonElement>());
  const [paths, setPaths] = useState<{ id: string; d: string; source: string; target: string }[]>([]);
  const [showAll, setShowAll] = useState(false);

  const measure = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const base = canvas.getBoundingClientRect();
    setPaths(
      edges.flatMap((e) => {
        const a = nodeRefs.current.get(e.source)?.getBoundingClientRect();
        const b = nodeRefs.current.get(e.target)?.getBoundingClientRect();
        if (!a || !b) return [];
        const y1 = a.top + a.height / 2 - base.top;
        const y2 = b.top + b.height / 2 - base.top;
        const x1 = a.right - base.left;
        // Tabel di layer yang sama dihubungkan lewat sisi kanan keduanya.
        const sameLayer = Math.abs(a.left - b.left) < 1;
        const x2 = (sameLayer ? b.right : b.left) - base.left;
        const bend = sameLayer ? 28 : Math.max((x2 - x1) / 2, 24);
        const c2 = sameLayer ? x2 + bend : x2 - bend;
        return [{ id: e.id, source: e.source, target: e.target, d: `M${x1},${y1} C${x1 + bend},${y1} ${c2},${y2} ${x2},${y2}` }];
      })
    );
  }, [edges]);

  useLayoutEffect(() => {
    measure();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const observer = new ResizeObserver(measure);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [measure, nodes]);

  const related = selectedId ? connectedIds(selectedId, edges) : null;
  const inFlow = (e: { source: string; target: string }) =>
    related != null && related.has(e.source) && related.has(e.target);
  const label = (id: string) => {
    const n = nodes.find((x) => x.id === id);
    return n ? n.displayName || n.tableName : id;
  };
  const flows = showAll ? edges : edges.slice(0, FLOW_LIMIT);

  return (
    <div className="lg:col-span-2 studio-canvas p-5 lg:p-7">
      <div ref={canvasRef} className="relative grid grid-cols-1 lg:grid-cols-3 gap-8 lg:gap-14">
        {/* Garis hanya berarti saat layer berjajar; di layar kecil daftar aliran di bawah menggantikannya. */}
        <svg className="hidden lg:block absolute inset-0 w-full h-full pointer-events-none" aria-hidden="true">
          <defs>
            {(["idle", "active"] as const).map((k) => (
              <marker key={k} id={`lineage-arrow-${k}`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto">
                <path d="M0,0 L8,4 L0,8 z" fill={k === "active" ? "var(--emerald-700)" : "var(--border-strong)"} />
              </marker>
            ))}
          </defs>
          {[...paths]
            .sort((a, b) => Number(inFlow(a)) - Number(inFlow(b)))
            .map((p) => {
              const on = inFlow(p);
              return (
                <path
                  key={p.id}
                  d={p.d}
                  fill="none"
                  stroke={on ? "var(--emerald-700)" : "var(--border-strong)"}
                  strokeWidth={on ? 2.25 : 1.5}
                  opacity={related && !on ? 0.4 : 1}
                  markerEnd={`url(#lineage-arrow-${on ? "active" : "idle"})`}
                />
              );
            })}
        </svg>

        {LAYERS.map(({ key, desc }) => {
          const style = MEDALLION_BADGE_STYLES[key];
          const layerNodes = nodes.filter((n) => (n.layer || "BRONZE").toUpperCase() === key);
          return (
            <section key={key} aria-label={style.label} className="flex flex-col gap-3 min-w-0">
              <div>
                <h2
                  className="inline-flex m-0 px-2.5 py-0.5 rounded-full border text-xs font-semibold"
                  style={{ background: style.bg, color: style.text, borderColor: style.border }}
                >
                  {style.label}
                </h2>
                <p className="mt-1.5 mb-0 text-xs text-(--text-secondary)">
                  {desc} · {layerNodes.length} tabel
                </p>
              </div>
              {layerNodes.map((node) => {
                const selected = node.id === selectedId;
                const dimmed = related != null && !related.has(node.id);
                return (
                  <button
                    key={node.id}
                    ref={(el) => {
                      if (el) nodeRefs.current.set(node.id, el);
                      else nodeRefs.current.delete(node.id);
                    }}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => onSelect(node)}
                    className="relative w-full text-left bg-white rounded-lg border p-3.5 cursor-pointer transition-colors hover:border-(--emerald-700)"
                    style={{
                      borderColor: selected ? "var(--emerald-700)" : "var(--border-default)",
                      boxShadow: selected ? "0 0 0 2px var(--emerald-border)" : "none",
                      background: dimmed ? "var(--bg-root)" : "var(--bg-surface)",
                    }}
                  >
                    <span className="block text-sm font-semibold wrap-break-word" style={{ color: dimmed ? "var(--text-muted)" : "var(--text-primary)" }}>
                      {node.displayName || node.tableName}
                    </span>
                    <span className="mt-1.5 flex items-center justify-between gap-2 text-xs text-(--text-muted)">
                      {node.rowsCount.toLocaleString("id-ID")} baris
                      {node.qualityScore != null ? (
                        <span
                          className="px-1.5 py-0.5 rounded border font-semibold"
                          style={qualityColors(node.qualityScore)}
                          title="Skor kualitas data"
                        >
                          {node.qualityScore.toFixed(0)}
                        </span>
                      ) : (
                        <span>Belum diaudit</span>
                      )}
                    </span>
                  </button>
                );
              })}
              {layerNodes.length === 0 && (
                <p className="m-0 py-5 px-4 rounded-lg bg-white border border-dashed border-(--border-default) text-xs text-center text-(--text-muted)">
                  Belum ada tabel di layer ini
                </p>
              )}
            </section>
          );
        })}
      </div>

      {edges.length > 0 && (
        <section className="mt-8 pt-5 border-t border-(--border-subtle)">
          <h2 className="m-0 mb-3 text-sm font-semibold text-(--text-primary)">Daftar aliran ({edges.length})</h2>
          <ul className="m-0 p-0 list-none flex flex-col gap-2">
            {flows.map((e) => (
              <li
                key={e.id}
                className="flex items-center justify-between gap-3 px-3.5 py-2 rounded-lg border text-sm bg-white"
                style={{ borderColor: inFlow(e) ? "var(--emerald-700)" : "var(--border-subtle)" }}
              >
                <span className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="wrap-break-word">{label(e.source)}</span>
                  <ArrowRight size={14} className="shrink-0 text-(--text-muted)" aria-label="ke" />
                  <span className="font-medium wrap-break-word">{label(e.target)}</span>
                </span>
                {e.pipelineId && (
                  <Link href={`/pipelines/${e.pipelineId}`} className="shrink-0 text-(--emerald-700) font-medium hover:underline">
                    Pipeline #{e.pipelineId}
                  </Link>
                )}
              </li>
            ))}
          </ul>
          {edges.length > FLOW_LIMIT && (
            <button type="button" onClick={() => setShowAll((v) => !v)} className="btn btn-ghost text-sm mt-2">
              {showAll ? "Tampilkan lebih sedikit" : `Tampilkan semua (${edges.length})`}
            </button>
          )}
        </section>
      )}
    </div>
  );
}
