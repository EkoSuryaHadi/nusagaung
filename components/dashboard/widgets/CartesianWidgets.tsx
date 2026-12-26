"use client";

import { useId, useMemo } from "react";
import {
  BarChart,
  ComposedChart,
  Bar,
  LineChart,
  Line,
  AreaChart,
  Area,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  CHART_TOOLTIP_STYLE,
  CHART_AXIS_TICK,
  CHART_GRID_STROKE,
} from "@/components/charts";
import { axisFractionDigits } from "@/lib/chart-axis";
import { formatMetricValue } from "@/lib/formatters";
import {
  formatTooltipValue,
  hasCustomFormat,
  resolveSeries,
  seriesLabel,
  type WidgetProps,
  type WidgetRenderConfig,
} from "./shared";

function frame(compact: boolean) {
  return {
    minHeight: compact ? 140 : 240,
    wrapper: `w-full h-full flex-1 ${compact ? "p-2 min-h-[140px]" : "px-3 py-4 min-h-[240px]"}`,
  };
}

/** Horizontal bars thinner than this cannot carry a readable label. */
const MIN_BAR_ROW_PX = 22;
const MAX_ROW_LABEL_CHARS = 18;

/** One line per bar: long names are shortened (the tooltip has the full one) and never wrap. */
function rowLabel(value: unknown): string {
  const text = String(value ?? "");
  const short = text.length > MAX_ROW_LABEL_CHARS ? `${text.slice(0, MAX_ROW_LABEL_CHARS - 1).trimEnd()}…` : text;
  return short.replace(/ /g, "\u00a0");
}

/** Above this many points the dots merge into a thick band, so only the line is drawn. */
const MAX_DOTTED_POINTS = 60;

function useAxisTick(chartData: Record<string, unknown>[], seriesKeys: string[], config: WidgetRenderConfig) {
  const axisDecimals = useMemo(
    () => axisFractionDigits(chartData.flatMap((row) => seriesKeys.map((key) => Number(row[key] ?? NaN)))),
    [chartData, seriesKeys]
  );
  return (val: unknown) =>
    hasCustomFormat(config)
      ? formatMetricValue(val, {
          numberFormat: config.numberFormat,
          decimals: config.decimals ?? (config.numberFormat === "compact" ? axisDecimals : undefined),
          prefix: config.prefix,
          suffix: config.suffix,
        })
      : typeof val === "number"
      ? val.toLocaleString("id-ID", { notation: "compact", maximumFractionDigits: axisDecimals })
      : String(val ?? "");
}

export function ComboWidget({ rows, config, colors, compact, formatValue }: WidgetProps) {
  const { chartData, xKey, seriesKeys, isMultiSeries } = useMemo(() => resolveSeries(rows, config), [rows, config]);
  const formatAxisTick = useAxisTick(chartData, seriesKeys, config);
  const { wrapper: chartWrapperClass, minHeight: chartMinHeight } = frame(compact);
  const barKey = seriesKeys[0] || "value";
  const lineKeys = seriesKeys.slice(1);
  return (
    <div className={chartWrapperClass}>
      <ResponsiveContainer width="100%" height="100%" minHeight={chartMinHeight}>
        <ComposedChart
          data={chartData}
          margin={{ top: 8, right: 16, left: 4, bottom: compact ? 4 : 16 }}
        >
          <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_STROKE} vertical={false} />
          <XAxis
            dataKey={xKey}
            tick={{ ...CHART_AXIS_TICK, fontSize: 12 }}
            axisLine={{ stroke: CHART_GRID_STROKE }}
            tickLine={false}
          />
          <YAxis
            yAxisId="left"
            tick={{ ...CHART_AXIS_TICK, fontSize: 12 }}
            axisLine={false}
            tickLine={false}
            tickFormatter={formatAxisTick}
          />
          {lineKeys.length > 0 && (
            <YAxis
              yAxisId="right"
              orientation="right"
              tick={{ ...CHART_AXIS_TICK, fontSize: 12 }}
              axisLine={false}
              tickLine={false}
              tickFormatter={formatAxisTick}
            />
          )}
          <Tooltip
            contentStyle={{ ...CHART_TOOLTIP_STYLE, fontSize: 12 }}
            formatter={(value: unknown, name: unknown) => [
              formatValue(value),
              name && name !== "value" ? String(name) : "",
            ]}
          />
          <Bar
            yAxisId="left"
            dataKey={barKey}
            name={seriesLabel(config, barKey)}
            fill={colors[0]}
            radius={[4, 4, 0, 0]}
            maxBarSize={42}
          />
          {lineKeys.map((lk, idx) => (
            <Line
              key={lk}
              yAxisId="right"
              type="monotone"
              dataKey={lk}
              name={seriesLabel(config, lk)}
              stroke={colors[(idx + 1) % colors.length]}
              strokeWidth={2.25}
              dot={chartData.length <= MAX_DOTTED_POINTS && { r: 3.5, fill: colors[(idx + 1) % colors.length] }}
            />
          ))}
          <Legend
            wrapperStyle={{ fontSize: 12, color: "#57534A", paddingTop: 6 }}
            iconType="circle"
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export function BarWidget({ rows, config, color, colors, compact, formatValue, onDataPointClick, activeFilterValue, paged }: WidgetProps) {
  const { chartData, xKey, seriesKeys, isMultiSeries } = useMemo(() => resolveSeries(rows, config), [rows, config]);
  const formatAxisTick = useAxisTick(chartData, seriesKeys, config);
  const { wrapper: chartWrapperClass, minHeight: chartMinHeight } = frame(compact);
  // An automatic period label ("2025-03") matches no stored date, so it cannot act as a filter.
  const clickField = config.dateGranularity === "auto" ? "" : config.groupBy || config.xField || "";
  const isHorizontal = config.orientation === "horizontal";
  const stackId = config.stacked && isMultiSeries ? "stack" : undefined;
  // Bar length encodes the value, so the axis keeps Recharts' zero baseline. Its default
  // does not reach zero when nothing is positive, so pin the top there in that case.
  const allNegative = chartData.every((row) => seriesKeys.every((key) => !(Number(row[key]) > 0)));
  const valueDomain: ["auto", number] | undefined = allNegative ? ["auto", 0] : undefined;
  const handleBarClick = (entry: any) => {
    const val = entry?.payload?.[xKey] ?? entry?.[xKey];
    if (onDataPointClick && clickField && val != null) {
      onDataPointClick(clickField, String(val));
    }
  };
  const chart = (
      <ResponsiveContainer width="100%" height="100%" minHeight={chartMinHeight}>
        <BarChart
          data={chartData}
          layout={isHorizontal ? "vertical" : "horizontal"}
          margin={{ top: 8, right: 16, left: isHorizontal ? 16 : 4, bottom: compact ? 4 : 16 }}
        >
          <CartesianGrid
            strokeDasharray="3 3"
            stroke={CHART_GRID_STROKE}
            vertical={isHorizontal}
            horizontal={!isHorizontal}
          />
          {isHorizontal ? (
            <>
              <XAxis
                type="number"
                tick={{ ...CHART_AXIS_TICK, fontSize: 12 }}
                axisLine={false}
                tickLine={false}
                domain={valueDomain}
                tickFormatter={formatAxisTick}
              />
              <YAxis
                type="category"
                dataKey={xKey}
                width={paged ? 130 : 90}
                {...(paged ? { interval: 0 as const, tickFormatter: rowLabel } : {})}
                tick={{ ...CHART_AXIS_TICK, fontSize: 12 }}
                axisLine={{ stroke: CHART_GRID_STROKE }}
                tickLine={false}
              />
            </>
          ) : (
            <>
              <XAxis
                dataKey={xKey}
                tick={{ ...CHART_AXIS_TICK, fontSize: 12 }}
                axisLine={{ stroke: CHART_GRID_STROKE }}
                tickLine={false}
              />
              <YAxis
                tick={{ ...CHART_AXIS_TICK, fontSize: 12 }}
                axisLine={false}
                tickLine={false}
                domain={valueDomain}
                tickFormatter={formatAxisTick}
              />
            </>
          )}
          <Tooltip
            contentStyle={{ ...CHART_TOOLTIP_STYLE, fontSize: 12 }}
            formatter={(value: unknown, name: unknown) => [
              formatValue(value),
              name && name !== "value" ? String(name) : "",
            ]}
          />
          {isMultiSeries ? (
            seriesKeys.map((key, idx) => (
              <Bar
                key={key}
                dataKey={key}
                name={seriesLabel(config, key)}
                stackId={stackId}
                fill={colors[idx % colors.length]}
                radius={isHorizontal ? [0, 4, 4, 0] : [4, 4, 0, 0]}
                maxBarSize={42}
                onClick={handleBarClick}
                style={onDataPointClick && clickField ? { cursor: "pointer" } : undefined}
              />
            ))
          ) : (
            <Bar
              dataKey={seriesKeys[0] || "value"}
              fill={color}
              radius={isHorizontal ? [0, 4, 4, 0] : [4, 4, 0, 0]}
              maxBarSize={56}
              onClick={handleBarClick}
              style={onDataPointClick && clickField ? { cursor: "pointer" } : undefined}
            >
              {chartData.map((entry, idx) => {
                const barColor = colors[idx % colors.length];
                const isDimmed =
                  Boolean(activeFilterValue) &&
                  String(entry[xKey]) !== String(activeFilterValue);
                return (
                  <Cell
                    key={idx}
                    fill={barColor}
                    fillOpacity={isDimmed ? 0.3 : 1}
                  />
                );
              })}
            </Bar>
          )}
          {isMultiSeries && (
            <Legend
              wrapperStyle={{ fontSize: 12, color: "#57534A", paddingTop: 6 }}
              iconType="circle"
            />
          )}
        </BarChart>
      </ResponsiveContainer>
  );
  if (!paged || !isHorizontal) return <div className={chartWrapperClass}>{chart}</div>;
  // Taken out of the flow, so a long page scrolls inside the card instead of stretching the grid.
  return (
    <div className={`relative ${chartWrapperClass}`}>
      <div className="absolute inset-0 px-3 py-4 overflow-y-auto">
        <div style={{ height: `max(100%, ${chartData.length * MIN_BAR_ROW_PX + 40}px)` }}>{chart}</div>
      </div>
    </div>
  );
}

export function LineWidget({ rows, config, color, colors, compact, formatValue }: WidgetProps) {
  const { chartData, xKey, seriesKeys, isMultiSeries } = useMemo(() => resolveSeries(rows, config), [rows, config]);
  const formatAxisTick = useAxisTick(chartData, seriesKeys, config);
  const { wrapper: chartWrapperClass, minHeight: chartMinHeight } = frame(compact);
  return (
    <div className={chartWrapperClass}>
      <ResponsiveContainer width="100%" height="100%" minHeight={chartMinHeight}>
        <LineChart
          data={chartData}
          margin={{ top: 8, right: 16, left: 4, bottom: compact ? 4 : 16 }}
        >
          <CartesianGrid
            strokeDasharray="3 3"
            stroke={CHART_GRID_STROKE}
            vertical={false}
          />
          <XAxis
            dataKey={xKey}
            tick={{ ...CHART_AXIS_TICK, fontSize: 12 }}
            axisLine={{ stroke: CHART_GRID_STROKE }}
            tickLine={false}
          />
          <YAxis
            tick={{ ...CHART_AXIS_TICK, fontSize: 12 }}
            axisLine={false}
            tickLine={false}
            domain={["auto", "auto"]}
            tickFormatter={formatAxisTick}
          />
          <Tooltip
            contentStyle={{ ...CHART_TOOLTIP_STYLE, fontSize: 12 }}
            formatter={(value: unknown, name: unknown) => [
              formatValue(value),
              name && name !== "value" ? String(name) : "",
            ]}
          />
          {isMultiSeries ? (
            seriesKeys.map((key, idx) => {
              const strokeColor = colors[idx % colors.length];
              return (
                <Line
                  key={key}
                  type="monotone"
                  dataKey={key}
                  name={seriesLabel(config, key)}
                  stroke={strokeColor}
                  strokeWidth={2}
                  dot={chartData.length <= MAX_DOTTED_POINTS && { r: compact ? 2.5 : 3.5, fill: strokeColor }}
                  activeDot={{ r: 5 }}
                />
              );
            })
          ) : (
            <Line
              type="monotone"
              dataKey={seriesKeys[0] || "value"}
              stroke={color}
              strokeWidth={2.25}
              dot={chartData.length <= MAX_DOTTED_POINTS && { r: compact ? 3 : 4, fill: color }}
              activeDot={{ r: 5 }}
            />
          )}
          {isMultiSeries && (
            <Legend
              wrapperStyle={{ fontSize: 12, color: "#57534A", paddingTop: 6 }}
              iconType="circle"
            />
          )}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function AreaWidget({ rows, config, color, colors, compact }: WidgetProps) {
  const rawGradientId = useId();
  const gradientPrefix = `gaung-area-${rawGradientId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const { chartData, xKey, seriesKeys, isMultiSeries } = useMemo(() => resolveSeries(rows, config), [rows, config]);
  const formatAxisTick = useAxisTick(chartData, seriesKeys, config);
  const { wrapper: chartWrapperClass, minHeight: chartMinHeight } = frame(compact);
  return (
    <div className={chartWrapperClass}>
      <ResponsiveContainer width="100%" height="100%" minHeight={chartMinHeight}>
        <AreaChart
          data={chartData}
          margin={{ top: 8, right: 16, left: 4, bottom: compact ? 4 : 16 }}
        >
          <defs>
            {isMultiSeries ? (
              seriesKeys.map((key, idx) => {
                const color = colors[idx % colors.length];
                return (
                  <linearGradient
                    key={key}
                    id={`${gradientPrefix}-${idx}`}
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="1"
                  >
                    <stop offset="5%" stopColor={color} stopOpacity={0.35} />
                    <stop offset="95%" stopColor={color} stopOpacity={0.02} />
                  </linearGradient>
                );
              })
            ) : (
              <linearGradient
                id={`${gradientPrefix}-single`}
                x1="0"
                y1="0"
                x2="0"
                y2="1"
              >
                <stop offset="5%" stopColor={color} stopOpacity={0.38} />
                <stop offset="95%" stopColor={color} stopOpacity={0.03} />
              </linearGradient>
            )}
          </defs>
          <CartesianGrid
            strokeDasharray="3 3"
            stroke={CHART_GRID_STROKE}
            vertical={false}
          />
          <XAxis
            dataKey={xKey}
            tick={{ ...CHART_AXIS_TICK, fontSize: 12 }}
            axisLine={{ stroke: CHART_GRID_STROKE }}
            tickLine={false}
          />
          <YAxis
            tick={{ ...CHART_AXIS_TICK, fontSize: 12 }}
            axisLine={false}
            tickLine={false}
            domain={["auto", "auto"]}
            tickFormatter={formatAxisTick}
          />
          <Tooltip
            contentStyle={{ ...CHART_TOOLTIP_STYLE, fontSize: 12 }}
            formatter={(value: unknown, name: unknown) => [
              formatTooltipValue(value),
              name && name !== "value" ? String(name) : "",
            ]}
          />
          {isMultiSeries ? (
            seriesKeys.map((key, idx) => {
              const color = colors[idx % colors.length];
              return (
                <Area
                  key={key}
                  type="monotone"
                  dataKey={key}
                  name={seriesLabel(config, key)}
                  stackId={config.stacked ? "stack" : undefined}
                  stroke={color}
                  strokeWidth={2}
                  fill={`url(#${gradientPrefix}-${idx})`}
                  dot={{ r: compact ? 2.5 : 3, fill: color }}
                  activeDot={{ r: 5 }}
                />
              );
            })
          ) : (
            <Area
              type="monotone"
              dataKey={seriesKeys[0] || "value"}
              stroke={color}
              strokeWidth={2.25}
              fill={`url(#${gradientPrefix}-single)`}
              dot={{ r: compact ? 3 : 3.5, fill: color }}
              activeDot={{ r: 5 }}
            />
          )}
          {isMultiSeries && (
            <Legend
              wrapperStyle={{ fontSize: 12, color: "#57534A", paddingTop: 6 }}
              iconType="circle"
            />
          )}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
