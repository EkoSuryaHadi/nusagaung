"use client";

import { useMemo } from "react";
import { PieChart, Pie, Cell, Tooltip, Legend, ResponsiveContainer, CHART_TOOLTIP_STYLE } from "@/components/charts";
import { DISTINCT_AGG } from "@/lib/widget-types";
import type { WidgetProps } from "./shared";

export default function PieWidget({ rows, config, colors, compact, formatValue, onDataPointClick, activeFilterValue }: WidgetProps) {
  const chartMinHeight = compact ? 140 : 240;
  const chartWrapperClass = `w-full h-full flex-1 ${compact ? "p-2 min-h-[140px]" : "px-3 py-4 min-h-[240px]"}`;
  const pieData = useMemo(() => {
    if (!rows || rows.length === 0) return [];
    const firstRow = rows[0];
    const keys = Object.keys(firstRow);
    const nameKey =
      "name" in firstRow
        ? "name"
        : config.groupBy && config.groupBy in firstRow
        ? config.groupBy
        : config.xField && config.xField in firstRow
        ? config.xField
        : keys[0] || "name";
    const valueKey =
      "value" in firstRow
        ? "value"
        : config.yField && config.yField in firstRow
        ? config.yField
        : keys.find((k) => k !== nameKey) || "value";

    return rows.map((row, idx) => {
      const rawVal = row[valueKey];
      const numericVal = Number(rawVal);
      return {
        name: row[nameKey] == null ? "—" : String(row[nameKey]),
        value: Number.isFinite(numericVal) ? numericVal : 0,
        fill: colors[idx % colors.length],
      };
    });
  }, [rows, config.groupBy, config.xField, config.yField, colors]);

  const clickField = config.groupBy || config.xField || "";
  const isDonut = config.donut !== false;
  const pieTotal = pieData.reduce((acc, item) => acc + item.value, 0);
  return (
    <div className={`${chartWrapperClass} relative`}>
      <ResponsiveContainer width="100%" height="100%" minHeight={chartMinHeight}>
        <PieChart>
          <Pie
            data={pieData}
            cx="50%"
            cy="50%"
            innerRadius={isDonut ? "56%" : "0%"}
            outerRadius="80%"
            paddingAngle={2}
            dataKey="value"
            nameKey="name"
            onClick={(entry: any) => {
              if (onDataPointClick && clickField && entry?.name != null) {
                onDataPointClick(clickField, String(entry.name));
              }
            }}
            style={onDataPointClick && clickField ? { cursor: "pointer" } : undefined}
          >
            {pieData.map((entry, idx) => {
              const isDimmed =
                Boolean(activeFilterValue) &&
                String(entry.name) !== String(activeFilterValue);
              return (
                <Cell
                  key={idx}
                  fill={colors[idx % colors.length]}
                  fillOpacity={isDimmed ? 0.35 : 1}
                  stroke="#FFFFFF"
                  strokeWidth={2}
                />
              );
            })}
          </Pie>
          <Tooltip
            contentStyle={{ ...CHART_TOOLTIP_STYLE, fontSize: 12 }}
            formatter={(value: unknown) => [formatValue(value), ""]}
          />
          <Legend
            wrapperStyle={{ fontSize: 12, color: "#57534A" }}
            iconType="circle"
          />
        </PieChart>
      </ResponsiveContainer>
      {/* unique counts do not add up across slices, so no total for them */}
      {isDonut && !compact && pieData.length > 0 && config.aggregation !== DISTINCT_AGG && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pb-5">
          <span className="text-xs uppercase tracking-wider text-(--text-muted)">Total</span>
          <span className="text-sm font-semibold text-(--text-primary)">{formatValue(pieTotal)}</span>
        </div>
      )}
    </div>
  );
}
