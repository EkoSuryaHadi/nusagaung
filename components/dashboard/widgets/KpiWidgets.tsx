"use client";

import { KpiComparison } from "@/components/dashboard/AnalyticWidgets";
import { extractKpiRawValue, formatKpiValue, type WidgetProps } from "./shared";

export function GaugeWidget({ rows, config, color, compact, formatValue }: WidgetProps) {
  const rawValue = extractKpiRawValue(rows, config);
  const numVal = typeof rawValue === "number" ? rawValue : Number(rawValue);
  const safeNum = Number.isFinite(numVal) ? numVal : 0;
  const target =
    typeof config.targetValue === "number" && config.targetValue > 0
      ? config.targetValue
      : Math.max(safeNum, 100);
  const pct = Math.min(100, Math.max(0, Math.round((safeNum / target) * 100)));
  const arcLength = Math.PI * 64;
  const dashOffset = arcLength * (1 - pct / 100);

  return (
    <div className="w-full h-full flex flex-col items-center justify-center px-4 py-3">
      <svg viewBox="0 0 160 95" className={compact ? "w-36 h-24" : "w-48 h-28"}>
        <path
          d="M 16 80 A 64 64 0 0 1 144 80"
          fill="none"
          stroke="#EAE5DA"
          strokeWidth="14"
          strokeLinecap="round"
        />
        <path
          d="M 16 80 A 64 64 0 0 1 144 80"
          fill="none"
          stroke={color}
          strokeWidth="14"
          strokeLinecap="round"
          strokeDasharray={arcLength}
          strokeDashoffset={dashOffset}
        />
        <text
          x="80"
          y="72"
          textAnchor="middle"
          fill="#1C1B18"
          style={{ fontSize: 22, fontWeight: 600, fontFamily: "var(--font-display)" }}
        >
          {pct}%
        </text>
      </svg>
      <p className="text-sm font-semibold text-(--text-primary) m-0">
        {formatKpiValue(rawValue, {
          numberFormat: config.numberFormat,
          decimals: config.decimals,
          prefix: config.prefix,
          suffix: config.suffix,
        })}
      </p>
      <p className="text-xs text-(--text-muted) m-0 mt-0.5">
        Target: {formatValue(target)}
      </p>
    </div>
  );
}

export function KpiWidget(props: WidgetProps) {
  const { rows, config, color, compact, formatValue } = props;
  if (config.compareDateField && rows.length > 0 && "period" in rows[0]) {
    return <KpiComparison {...props} />;
  }
  const rawValue = extractKpiRawValue(rows, config);
  const formatted = formatKpiValue(rawValue, {
    numberFormat: config.numberFormat,
    decimals: config.decimals,
    prefix: config.prefix,
    suffix: config.suffix,
  });
  const numVal = typeof rawValue === "number" ? rawValue : Number(rawValue);
  const hasTarget =
    typeof config.targetValue === "number" &&
    Number.isFinite(config.targetValue) &&
    config.targetValue > 0 &&
    Number.isFinite(numVal);
  const targetPct = hasTarget
    ? Math.min(100, Math.max(0, Math.round((numVal / config.targetValue!) * 100)))
    : 0;
  const hasPrev =
    typeof config.previousValue === "number" &&
    Number.isFinite(config.previousValue) &&
    config.previousValue !== 0 &&
    Number.isFinite(numVal);
  const deltaPct = hasPrev
    ? ((numVal - config.previousValue!) / Math.abs(config.previousValue!)) * 100
    : null;

  return (
    <div
      className={`w-full h-full flex flex-col justify-center ${
        compact ? "px-4 py-3" : "px-6 py-5"
      }`}
    >
      <div className="flex items-baseline gap-2.5 flex-wrap">
        <p
          className="m-0 leading-tight font-medium tracking-tight truncate"
          style={{
            fontFamily: "var(--font-display)",
            fontSize: compact ? 34 : 44,
            color: color,
          }}
          title={formatted}
        >
          {formatted}
        </p>
        {deltaPct !== null && (
          <span
            className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
              deltaPct >= 0
                ? "bg-(--emerald-tint) text-(--emerald-700)"
                : "bg-(--danger-tint) text-(--danger-700)"
            }`}
          >
            {deltaPct >= 0 ? "▲" : "▼"} {Math.abs(deltaPct).toFixed(1)}%
          </span>
        )}
      </div>
      {hasTarget ? (
        <div className="mt-3 w-full">
          <div className="flex items-center justify-between text-xs text-(--text-secondary) mb-1">
            <span>Target: {formatValue(config.targetValue)}</span>
            <span className="font-semibold text-(--emerald-700)">{targetPct}%</span>
          </div>
          <div className="w-full h-2 rounded-full bg-(--bg-sidebar) overflow-hidden">
            <div
              className="h-full rounded-full transition-all"
              style={{ width: `${targetPct}%`, backgroundColor: color }}
            />
          </div>
        </div>
      ) : (
        <div
          className="mt-3 rounded-full"
          style={{
            width: 44,
            height: 3,
            backgroundColor: color === "#0D5C46" ? "#E6F2EE" : color,
            opacity: color === "#0D5C46" ? 1 : 0.25,
          }}
        />
      )}
    </div>
  );
}
