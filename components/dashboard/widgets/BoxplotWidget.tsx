"use client";

import { useEffect, useRef } from "react";
import * as echarts from "echarts/core";
import { BoxplotChart } from "echarts/charts";
import { GridComponent, TooltipComponent } from "echarts/components";
import { SVGRenderer } from "echarts/renderers";
import { BOXPLOT_MAX_GROUPS, parseBoxplot } from "@/lib/widget-shapes";
import type { WidgetProps } from "./shared";

// Only the parts this widget needs, to keep the download small. SVG also prints cleanly.
echarts.use([BoxplotChart, GridComponent, TooltipComponent, SVGRenderer]);

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export default function BoxplotWidget({ rows, config, color, compact, formatValue }: WidgetProps) {
  const host = useRef<HTMLDivElement>(null);
  const chart = useRef<echarts.ECharts | null>(null);
  const boxes = parseBoxplot(rows, config.xField || "");
  const hasData = boxes.length > 0;

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const instance = echarts.init(el, null, { renderer: "svg" });
    chart.current = instance;
    const observer = new ResizeObserver(() => instance.resize());
    observer.observe(el);
    return () => {
      observer.disconnect();
      instance.dispose();
      chart.current = null;
    };
  }, [hasData]);

  useEffect(() => {
    chart.current?.setOption({
      animation: false,
      grid: { top: 12, right: 12, bottom: 8, left: 8, containLabel: true },
      xAxis: {
        type: "category",
        data: boxes.map((b) => b.name),
        axisLabel: { color: "#57534A", hideOverlap: true },
        axisLine: { lineStyle: { color: "#EAE5DA" } },
        axisTick: { show: false },
      },
      yAxis: {
        type: "value",
        // A box plot shows spread, so the axis follows the data instead of starting at zero.
        scale: true,
        axisLabel: { color: "#57534A" },
        splitLine: { lineStyle: { color: "#EAE5DA", type: "dashed" } },
      },
      tooltip: {
        trigger: "item",
        confine: true,
        formatter: (p: unknown) => {
          const box = boxes[(p as { dataIndex: number }).dataIndex];
          if (!box) return "";
          const [low, q1, median, q3, high] = box.stats;
          return [
            `<strong>${escapeHtml(box.name)}</strong> (${box.count.toLocaleString("id-ID")} data)`,
            `Batas atas: ${escapeHtml(formatValue(high))}`,
            `Kuartil 3: ${escapeHtml(formatValue(q3))}`,
            `Median: ${escapeHtml(formatValue(median))}`,
            `Kuartil 1: ${escapeHtml(formatValue(q1))}`,
            `Batas bawah: ${escapeHtml(formatValue(low))}`,
            `Di luar batas: ${box.outliers.toLocaleString("id-ID")}`,
          ].join("<br/>");
        },
      },
      series: [
        {
          type: "boxplot",
          data: boxes.map((b) => b.stats),
          itemStyle: { color: "#E6F2EE", borderColor: color, borderWidth: 1.5 },
        },
      ],
    });
  });

  if (!hasData) {
    return (
      <div className="w-full h-full min-h-35 flex items-center justify-center px-4 text-center">
        <p className="text-xs text-(--text-muted) m-0">Pilih kategori dan kolom angka</p>
      </div>
    );
  }

  const outliers = boxes.reduce((sum, b) => sum + b.outliers, 0);

  return (
    <div className="w-full h-full flex flex-col min-h-0">
      <div ref={host} className={`w-full flex-1 ${compact ? "min-h-[140px]" : "min-h-[220px]"}`} />
      <p className="text-xs text-(--text-muted) m-0 px-3 pb-1.5">
        {outliers.toLocaleString("id-ID")} data di luar batas
        {boxes.length >= BOXPLOT_MAX_GROUPS ? ` · ${BOXPLOT_MAX_GROUPS} kategori terbanyak` : ""}
      </p>
    </div>
  );
}
