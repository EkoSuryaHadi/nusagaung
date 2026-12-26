"use client";

import { memo, useEffect, useMemo, useState } from "react";
import { AlertCircle, ChevronLeft, ChevronRight, Download } from "lucide-react";
import { formatMetricValue, downloadRowsAsCsv } from "@/lib/formatters";
import { WIDGETS } from "@/components/dashboard/widget-registry";
import {
  EmptyHint,
  buildWidgetSeriesColors,
  formatTooltipValue,
  hasCustomFormat,
  resolveSeries,
  type WidgetRenderConfig,
} from "@/components/dashboard/widgets/shared";
import type { PagingInfo, TruncationInfo } from "@/lib/dashboard-query";
import type { WidgetType } from "@/lib/widget-types";

export { buildWidgetSeriesColors, formatKpiValue } from "@/components/dashboard/widgets/shared";
export type { WidgetRenderConfig, WidgetType };

export interface WidgetRendererProps {
  type: WidgetType | string;
  title: string;
  config: WidgetRenderConfig;
  rows?: Record<string, unknown>[];
  loading?: boolean;
  error?: string | null;
  /** set when the chart shows only part of its points */
  truncation?: TruncationInfo;
  /** set when the chart shows one page of its categories */
  paging?: PagingInfo;
  pagingBusy?: boolean;
  onPageChange?: (page: { number: number; size: number }) => void;
  /** replaces the plain download of `rows`, which holds only the page on screen */
  onExportCsv?: () => void;
  compact?: boolean;
  showExportCsv?: boolean;
  onDataPointClick?: (field: string, value: string) => void;
  activeFilterValue?: string | null;
  onDrillDown?: (field: string, value: string) => void;
}

const PAGE_SIZES = [20, 50, 100];

function Pager({
  title,
  paging,
  busy,
  onChange,
}: {
  title: string;
  paging: PagingInfo;
  busy: boolean;
  onChange: (page: { number: number; size: number }) => void;
}) {
  const { number, size, defaultSize, total } = paging;
  const first = (number - 1) * size + 1;
  const last = Math.min(number * size, total);
  const sizes = [...new Set([defaultSize, size, ...PAGE_SIZES])].sort((a, b) => a - b);
  const button =
    "inline-flex items-center justify-center w-7 h-7 rounded-md border border-(--border-subtle) bg-white text-(--text-primary) hover:bg-(--bg-sidebar) disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer";
  return (
    <div
      role="group"
      aria-label={`Halaman ${title}`}
      className="flex flex-wrap items-center justify-between gap-2 px-5 py-2 border-t border-(--border-subtle) bg-(--bg-root) text-xs text-(--text-secondary) shrink-0"
    >
      <label className="inline-flex items-center gap-1.5">
        Per halaman
        <select
          value={size}
          disabled={busy}
          onChange={(e) => onChange({ number: 1, size: Number(e.target.value) })}
          style={{ fontSize: 12, padding: "3px 6px", width: "auto" }}
        >
          {sizes.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </label>
      <div className="inline-flex items-center gap-2">
        <span aria-live="polite" className="tabular-nums">
          {first.toLocaleString("id-ID")}–{last.toLocaleString("id-ID")} dari {total.toLocaleString("id-ID")}
        </span>
        <button
          type="button"
          aria-label="Halaman sebelumnya"
          disabled={busy || number <= 1}
          onClick={() => onChange({ number: number - 1, size })}
          className={button}
        >
          <ChevronLeft size={14} />
        </button>
        <button
          type="button"
          aria-label="Halaman berikutnya"
          disabled={busy || last >= total}
          onClick={() => onChange({ number: number + 1, size })}
          className={button}
        >
          <ChevronRight size={14} />
        </button>
      </div>
    </div>
  );
}

function WidgetRendererInner({
  type,
  title,
  config,
  rows = [],
  loading = false,
  error = null,
  truncation,
  paging,
  pagingBusy = false,
  onPageChange,
  onExportCsv,
  compact = false,
  showExportCsv,
  onDataPointClick,
  activeFilterValue,
  onDrillDown,
}: WidgetRendererProps) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  const normalizedType = (type || "").toUpperCase() as WidgetType;
  const seriesColors = useMemo(() => buildWidgetSeriesColors(config.color), [config.color]);
  const hasSource =
    Boolean(config.dataSource && String(config.dataSource).trim()) || Boolean(config.layer && config.table);
  const formatVal = (val: unknown) =>
    hasCustomFormat(config)
      ? formatMetricValue(val, {
          numberFormat: config.numberFormat,
          decimals: config.decimals,
          prefix: config.prefix,
          suffix: config.suffix,
        })
      : formatTooltipValue(val);
  const { seriesKeys, isMultiSeries } = useMemo(() => resolveSeries(rows, config), [rows, config]);

  // Few categories fit on one page, so they need no controls.
  const showPager = Boolean(paging && onPageChange && paging.total > Math.min(paging.defaultSize, PAGE_SIZES[0]));

  const renderBody = () => {
    if (loading) {
      return (
        <div
          className={`flex flex-col justify-center gap-3 w-full h-full ${
            compact ? "p-3" : "p-5"
          }`}
          style={{ minHeight: compact ? 120 : 180 }}
        >
          <div className="skeleton" style={{ width: "42%", height: 14 }} />
          <div className="skeleton" style={{ width: "100%", height: compact ? 84 : 140 }} />
          <div className="skeleton" style={{ width: "65%", height: 12 }} />
        </div>
      );
    }

    if (error) {
      return (
        <div className={`w-full h-full flex items-center justify-center ${compact ? "p-3" : "p-5"}`}>
          <div className="w-full bg-(--danger-tint) text-(--danger-700) border border-(--danger-border) rounded-lg p-3 text-xs flex items-start gap-2">
            <AlertCircle size={15} className="shrink-0 mt-0.5 text-(--danger-700)" />
            <span className="wrap-break-word">{error}</span>
          </div>
        </div>
      );
    }

    const widget = WIDGETS[normalizedType];
    if (!widget) {
      return <EmptyHint message={`Tipe widget "${type}" tidak dikenali`} compact={compact} />;
    }
    if (widget.sourceHint && !hasSource && rows.length === 0) {
      return <EmptyHint message={widget.sourceHint} compact={compact} />;
    }
    if (widget.needsRows && rows.length === 0) {
      return <EmptyHint message="Belum ada data untuk ditampilkan" compact={compact} />;
    }
    if (widget.clientOnly && !mounted) {
      return <div className="w-full h-full min-h-35" />;
    }
    const Body = widget.component;
    return (
      <Body
        type={normalizedType}
        rows={rows}
        config={config}
        color={seriesColors[0]}
        colors={seriesColors}
        compact={compact}
        formatValue={formatVal}
        onDataPointClick={onDataPointClick}
        activeFilterValue={activeFilterValue}
        paged={showPager}
      />
    );
  };

  if (compact) {
    return <div className="h-full w-full min-h-0 overflow-hidden">{renderBody()}</div>;
  }

  const showMultiSeriesBadge =
    (normalizedType === "BAR" ||
      normalizedType === "LINE" ||
      normalizedType === "AREA") &&
    isMultiSeries &&
    !loading &&
    !error;

  const canExportCsv =
    (showExportCsv ?? true) &&
    !loading &&
    !error &&
    rows.length > 0 &&
    normalizedType !== "TEXT" &&
    normalizedType !== "KPI";

  return (
    <div className="bg-white rounded-xl border border-(--border-subtle) shadow-xs h-full flex flex-col overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-5 py-3.5 border-b border-(--border-subtle) bg-(--bg-root) shrink-0">
        <h3 className="text-sm font-semibold text-(--text-primary) m-0 truncate">{title}</h3>
        <div className="flex items-center gap-2 shrink-0">
          {showMultiSeriesBadge && (
            <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-(--emerald-tint) text-(--emerald-700)">
              {seriesKeys.length} Series
            </span>
          )}
          {onDrillDown && activeFilterValue && (config.groupBy || config.xField) && (
            <button
              type="button"
              onClick={() =>
                onDrillDown(String(config.groupBy || config.xField), String(activeFilterValue))
              }
              title="Lihat baris data mentah (Drill-Down)"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-(--emerald-border) bg-(--emerald-tint) text-xs font-medium text-(--emerald-700) hover:bg-[#d5ebe3] cursor-pointer transition-colors"
            >
              <span>Detail</span>
            </button>
          )}
          {canExportCsv && (
            <button
              type="button"
              onClick={() => (onExportCsv ? onExportCsv() : downloadRowsAsCsv(rows, title))}
              title="Unduh CSV"
              aria-label={`Download CSV ${title}`}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-(--border-subtle) bg-white hover:bg-(--bg-sidebar) text-xs text-(--text-secondary) hover:text-(--text-primary) cursor-pointer transition-colors"
            >
              <Download size={12} />
              <span className="hidden sm:inline">CSV</span>
            </button>
          )}
        </div>
      </div>
      <div
        aria-busy={pagingBusy}
        className={`flex-1 min-h-0 overflow-hidden flex flex-col transition-opacity ${pagingBusy ? "opacity-50" : ""}`}
      >
        {renderBody()}
      </div>
      {showPager && paging && onPageChange && !loading && (
        <Pager title={title} paging={paging} busy={pagingBusy} onChange={onPageChange} />
      )}
      {truncation && !loading && !error && (
        <p className="m-0 px-5 py-2 border-t border-(--border-subtle) bg-(--bg-root) text-xs text-(--text-secondary) shrink-0">
          Menampilkan {truncation.shown.toLocaleString("id-ID")} data{" "}
          {truncation.keeps === "latest" ? "terakhir" : "pertama"} dari{" "}
          {truncation.total.toLocaleString("id-ID")}.
        </p>
      )}
    </div>
  );
}

export const WidgetRenderer = memo(WidgetRendererInner);

export default WidgetRenderer;
