"use client";

import {
  BarChart,
  Bar,
  ScatterChart,
  Scatter,
  ReferenceLine,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  LabelList,
  ResponsiveContainer,
  CHART_TOOLTIP_STYLE,
  CHART_AXIS_TICK,
  CHART_GRID_STROKE,
} from "@/components/charts";
import type { WidgetProps } from "@/components/dashboard/widgets/shared";
import {
  buildPivot,
  buildWaterfall,
  fillHistogram,
  pivotCellKey,
  summarizePeriods,
} from "@/lib/widget-shapes";


const POSITIVE = "#0D5C46";
const NEGATIVE = "#C0392B";
const tick = { ...CHART_AXIS_TICK, fontSize: 12 };
const tooltipStyle = { ...CHART_TOOLTIP_STYLE, fontSize: 12 };

function Hint({ message }: { message: string }) {
  return (
    <div className="w-full h-full min-h-35 flex items-center justify-center px-4 text-center">
      <p className="text-xs text-(--text-muted) m-0">{message}</p>
    </div>
  );
}

function ChartFrame({ compact, children }: { compact: boolean; children: React.ReactElement }) {
  return (
    <div className={`w-full h-full flex-1 ${compact ? "p-2 min-h-[140px]" : "px-3 py-4 min-h-[240px]"}`}>
      <ResponsiveContainer width="100%" height="100%" minHeight={compact ? 140 : 240}>
        {children}
      </ResponsiveContainer>
    </div>
  );
}

function Sparkline({ values, color }: { values: number[]; color: string }) {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const span = Math.max(...values) - min || 1;
  const points = values
    .map((v, i) => `${(i / (values.length - 1)) * 118 + 1},${25 - ((v - min) / span) * 22}`)
    .join(" ");
  return (
    <svg viewBox="0 0 120 28" className="w-32 h-7 mt-1.5" role="img" aria-label="Tren antar periode">
      <polyline points={points} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}

export function KpiComparison({ rows, config, color, compact, formatValue }: WidgetProps) {
  const summary = summarizePeriods(rows);
  if (!summary) return <Hint message="Kolom tanggal tidak menghasilkan periode" />;
  const { current, previous, deltaPct, series } = summary;
  const isGood = deltaPct !== null && (config.lowerIsBetter ? deltaPct <= 0 : deltaPct >= 0);

  return (
    <div className={`w-full h-full flex flex-col justify-center ${compact ? "px-4 py-2" : "px-6 py-5"}`}>
      <div className="flex items-baseline gap-2.5 flex-wrap">
        <p
          className="m-0 leading-tight font-medium tracking-tight truncate"
          style={{ fontFamily: "var(--font-display)", fontSize: compact ? 30 : 44, color }}
        >
          {formatValue(current.value)}
        </p>
        {deltaPct !== null && (
          <span
            className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
              isGood
                ? "bg-(--emerald-tint) text-(--emerald-700)"
                : "bg-(--danger-tint) text-(--danger-700)"
            }`}
          >
            {deltaPct >= 0 ? "▲" : "▼"} {Math.abs(deltaPct).toFixed(1)}%
          </span>
        )}
      </div>
      <p className="text-xs text-(--text-muted) m-0 mt-0.5 truncate">
        {current.period}
        {previous ? ` vs ${previous.period} (${formatValue(previous.value)})` : " · belum ada pembanding"}
      </p>
      <Sparkline values={series} color={color} />
    </div>
  );
}

export function HistogramWidget({ rows, config, color, compact, formatValue }: WidgetProps) {
  if (rows.length === 0 || !("bucket" in rows[0])) return <Hint message="Pilih kolom angka untuk dikelompokkan" />;
  const data = fillHistogram(rows, config.bucketEdges);
  return (
    <ChartFrame compact={compact}>
      <BarChart data={data} margin={{ top: 18, right: 12, left: 0, bottom: 4 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_STROKE} vertical={false} />
        <XAxis dataKey="name" tick={tick} tickLine={false} axisLine={{ stroke: CHART_GRID_STROKE }} />
        <YAxis tick={tick} tickLine={false} axisLine={false} allowDecimals={false} />
        <Tooltip contentStyle={tooltipStyle} formatter={(v: unknown) => [formatValue(v), "Jumlah"]} />
        <Bar dataKey="value" fill={color} radius={[4, 4, 0, 0]} maxBarSize={72}>
          <LabelList dataKey="value" position="top" style={{ fontSize: 11, fill: "#57534A" }} />
        </Bar>
      </BarChart>
    </ChartFrame>
  );
}

export function PivotWidget({ rows, config, color, formatValue }: WidgetProps) {
  const rowField = config.xField || "";
  const colField = config.columnField || "";
  const { rowKeys, colKeys, cells, min, max } = buildPivot(rows, rowField, colField);
  if (rowKeys.length === 0) return <Hint message="Pilih dimensi baris & kolom yang berbeda" />;
  const base = /^#[0-9a-fA-F]{6}$/.test(color) ? color : POSITIVE;

  return (
    <div className="w-full h-full overflow-auto">
      <table className="w-full border-collapse text-xs">
        <thead>
          <tr className="bg-(--bg-sidebar) sticky top-0">
            <th className="text-left font-semibold text-(--text-secondary) px-2.5 py-2 whitespace-nowrap">
              {rowField} / {colField}
            </th>
            {colKeys.map((col) => (
              <th key={col} className="text-right font-semibold text-(--text-secondary) px-2.5 py-2 whitespace-nowrap">
                {col}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rowKeys.map((row) => (
            <tr key={row} className="border-b border-(--border-subtle)">
              <th className="text-left font-medium text-(--text-primary) px-2.5 py-1.5 whitespace-nowrap">{row}</th>
              {colKeys.map((col) => {
                const value = cells.get(pivotCellKey(row, col));
                const strength = value === undefined ? 0 : max === min ? 0.5 : (value - min) / (max - min);
                const alpha = Math.round((0.08 + strength * 0.77) * 255).toString(16).padStart(2, "0");
                return (
                  <td
                    key={col}
                    className="text-right px-2.5 py-1.5 tabular-nums whitespace-nowrap"
                    style={
                      value === undefined
                        ? undefined
                        : { backgroundColor: `${base}${alpha}`, color: strength > 0.55 ? "#FFFFFF" : "#1C1B18" }
                    }
                  >
                    {value === undefined ? "—" : formatValue(value)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length >= 500 && (
        <p className="text-xs text-(--text-muted) m-0 px-2.5 py-2">Dibatasi 500 kombinasi pertama.</p>
      )}
    </div>
  );
}

export function ScatterWidget({ rows, config, color, compact }: WidgetProps) {
  const xField = config.xField || "";
  const yField = config.yField || "";
  const isNum = (v: unknown) => v !== null && v !== "" && Number.isFinite(Number(v));
  const data = rows
    .filter((r) => isNum(r[xField]) && isNum(r[yField]))
    .map((r) => ({ x: Number(r[xField]), y: Number(r[yField]) }));
  if (data.length === 0) return <Hint message="Pilih dua kolom angka (sumbu X dan Y)" />;
  const num = (v: unknown) => Number(v).toLocaleString("id-ID", { notation: "compact", maximumFractionDigits: 1 });

  return (
    <div className="w-full h-full flex flex-col min-h-0">
      <ChartFrame compact={compact}>
        <ScatterChart margin={{ top: 8, right: 16, left: 4, bottom: 16 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_STROKE} />
          <XAxis
            type="number"
            dataKey="x"
            name={xField}
            tick={tick}
            tickLine={false}
            tickFormatter={num}
            label={{ value: xField, position: "insideBottom", offset: -10, fontSize: 11 }}
          />
          <YAxis type="number" dataKey="y" name={yField} tick={tick} tickLine={false} axisLine={false} tickFormatter={num} />
          <Tooltip contentStyle={tooltipStyle} cursor={{ strokeDasharray: "3 3" }} />
          <Scatter data={data} fill={color} fillOpacity={0.55} />
        </ScatterChart>
      </ChartFrame>
      <p className="text-xs text-(--text-muted) m-0 px-3 pb-1.5">
        Sumbu Y: {yField} · {data.length.toLocaleString("id-ID")} titik{rows.length >= 1000 ? " (dibatasi 1.000 baris)" : ""}
      </p>
    </div>
  );
}

export function WaterfallWidget({ rows, config, compact, formatValue }: WidgetProps) {
  let steps: { name: string; delta: number }[] = [];
  if (rows.length > 0) {
    if (config.xField) {
      const label = config.xField;
      steps = rows
        .filter((r) => label in r && "value" in r)
        .map((r) => ({ name: r[label] == null ? "—" : String(r[label]), delta: Number(r.value) || 0 }));
    } else {
      const negative = new Set(config.negativeFields ?? []);
      steps = (config.yFields ?? [])
        .filter((f) => f in rows[0])
        .map((f) => ({
          name: f,
          delta: (Number(rows[0][f]) || 0) * (negative.has(f) ? -1 : 1),
        }));
    }
  }
  if (steps.length === 0) return <Hint message="Pilih minimal 2 kolom angka, atau satu kategori" />;
  const data = buildWaterfall(steps);

  return (
    <ChartFrame compact={compact}>
      <BarChart data={data} margin={{ top: 8, right: 12, left: 4, bottom: 4 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_STROKE} vertical={false} />
        <XAxis dataKey="name" tick={tick} tickLine={false} axisLine={{ stroke: CHART_GRID_STROKE }} />
        <YAxis
          tick={tick}
          tickLine={false}
          axisLine={false}
          tickFormatter={(v: number) => v.toLocaleString("id-ID", { notation: "compact" })}
        />
        <ReferenceLine y={0} stroke="#57534A" />
        <Tooltip
          contentStyle={tooltipStyle}
          formatter={(_v: unknown, _n: unknown, item: { payload?: { delta?: number } }) => [
            formatValue(item?.payload?.delta),
            "",
          ]}
        />
        <Bar dataKey="range" maxBarSize={56}>
          {data.map((step) => (
            <Cell
              key={step.name}
              fill={step.kind === "total" ? "#57534A" : step.kind === "up" ? POSITIVE : NEGATIVE}
            />
          ))}
        </Bar>
      </BarChart>
    </ChartFrame>
  );
}
