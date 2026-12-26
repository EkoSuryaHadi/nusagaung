"use client";

import { Treemap, Tooltip, ResponsiveContainer, CHART_TOOLTIP_STYLE } from "@/components/charts";
import { buildWidgetSeriesColors } from "@/components/dashboard/widgets/shared";
import type { WidgetProps } from "@/components/dashboard/widgets/shared";
import { buildTreemap, TREEMAP_MAX_ITEMS } from "@/lib/widget-shapes";

interface TileProps {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  name?: string;
  fill?: string;
  children?: unknown[] | null;
}

function Tile({ x = 0, y = 0, width = 0, height = 0, name, fill, children }: TileProps) {
  // Only leaves are painted; parent nodes would sit underneath them.
  if (children?.length || width <= 1 || height <= 1) return <g />;
  const maxChars = Math.floor((width - 12) / 7);
  return (
    <g>
      <rect x={x} y={y} width={width} height={height} fill={fill} stroke="#FFFFFF" strokeWidth={2} />
      {height > 24 && maxChars > 2 && name && (
        <text x={x + 6} y={y + 16} fill="#FFFFFF" fontSize={11}>
          {name.length > maxChars ? `${name.slice(0, maxChars - 1)}…` : name}
        </text>
      )}
    </g>
  );
}

export default function TreemapWidget({ rows, config, color, compact, formatValue }: WidgetProps) {
  const data = buildTreemap(rows, config.xField || "", config.columnField || "", buildWidgetSeriesColors(color));

  if (data.length === 0) {
    return (
      <div className="w-full h-full min-h-35 flex items-center justify-center px-4 text-center">
        <p className="text-xs text-(--text-muted) m-0">Pilih kategori untuk ditampilkan</p>
      </div>
    );
  }

  return (
    <div className="w-full h-full flex flex-col min-h-0">
      <div className={`w-full flex-1 min-h-0 ${compact ? "p-2 min-h-[140px]" : "p-3 min-h-[220px]"}`}>
        <ResponsiveContainer width="100%" height="100%" minHeight={compact ? 130 : 200}>
          <Treemap data={data} dataKey="value" isAnimationActive={false} content={<Tile />}>
            <Tooltip
              contentStyle={{ ...CHART_TOOLTIP_STYLE, fontSize: 12 }}
              formatter={(value: unknown, _n: unknown, item: { payload?: { name?: string } }) => [
                formatValue(value),
                item?.payload?.name ?? "",
              ]}
            />
          </Treemap>
        </ResponsiveContainer>
      </div>
      {rows.length > TREEMAP_MAX_ITEMS && (
        <p className="text-xs text-(--text-muted) m-0 px-3 pb-1.5">
          {TREEMAP_MAX_ITEMS} terbesar ditampilkan, sisanya digabung ke &quot;Lainnya&quot;.
        </p>
      )}
    </div>
  );
}
