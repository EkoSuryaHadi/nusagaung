"use client";

import { DEFAULT_BUCKET_EDGES } from "@/lib/widget-shapes";
import type { ColumnInfo, Widget, WidgetConfig } from "./constants";

function Field({
  label,
  value,
  onChange,
  empty,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  empty?: string;
  options: { value: string; label: string }[];
}) {
  return (
    <label className="flex flex-col gap-1 mb-2">
      <span className="text-xs text-(--text-secondary)">{label}</span>
      <div className="select-wrap">
        <select value={value} onChange={(e) => onChange(e.target.value)} style={{ fontSize: 12, padding: "7px 10px" }}>
          {empty !== undefined && <option value="">{empty}</option>}
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
    </label>
  );
}

const AGGREGATIONS = [
  { value: "COUNT", label: "COUNT — Jumlah baris" },
  { value: "SUM", label: "SUM — Total" },
  { value: "AVG", label: "AVG — Rata-rata" },
  { value: "MIN", label: "MIN — Minimum" },
  { value: "MAX", label: "MAX — Maksimum" },
];

export default function AnalyticConfigFields({
  widget,
  columns,
  update,
}: {
  widget: Widget;
  columns: ColumnInfo[];
  update: (patch: Partial<WidgetConfig>) => void;
}) {
  const { type, config } = widget;
  const toOptions = (list: ColumnInfo[]) => list.map((c) => ({ value: c.name, label: c.name }));
  const all = toOptions(columns);
  const numeric = toOptions(columns.filter((c) => c.type === "numeric"));
  const dimensions = toOptions(columns.filter((c) => c.type !== "numeric" && c.type !== "date"));
  const dates = toOptions(columns.filter((c) => c.type === "date"));
  const steps = config.yFields ?? [];
  const negatives = config.negativeFields ?? [];

  return (
    <div className="bg-(--bg-root) border border-(--border-subtle) rounded-lg p-3 mb-2.5">
      <p className="text-xs uppercase tracking-[0.06em] text-(--emerald-700) font-semibold mb-2">
        {type === "KPI" ? "Pembanding Periode" : "Kolom"}
      </p>

      {type === "KPI" && (
        <>
          <Field
            label="Kolom tanggal"
            value={config.compareDateField || ""}
            onChange={(v) => update({ compareDateField: v })}
            empty="Tanpa pembanding"
            options={dates.length > 0 ? dates : all}
          />
          {config.compareDateField && (
            <>
              <Field
                label="Bandingkan per"
                value={config.comparePeriod || "month"}
                onChange={(v) => update({ comparePeriod: v as WidgetConfig["comparePeriod"] })}
                options={[
                  { value: "day", label: "Hari" },
                  { value: "week", label: "Minggu" },
                  { value: "month", label: "Bulan" },
                  { value: "quarter", label: "Kuartal" },
                  { value: "year", label: "Tahun" },
                ]}
              />
              <label className="inline-flex items-center gap-1.5 text-xs text-(--text-secondary) cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(config.lowerIsBetter)}
                  onChange={(e) => update({ lowerIsBetter: e.target.checked })}
                />
                <span>Turun berarti membaik</span>
              </label>
              <p className="text-xs text-(--text-muted) mt-1.5 mb-0">
                Angka utama menjadi nilai periode terbaru, bukan seluruh data.
              </p>
            </>
          )}
        </>
      )}

      {type === "HISTOGRAM" && (
        <>
          <Field label="Kolom angka" value={config.xField} onChange={(v) => update({ xField: v })} empty="Pilih kolom…" options={numeric} />
          <label className="flex flex-col gap-1">
            <span className="text-xs text-(--text-secondary)">Batas kelompok (pisahkan koma)</span>
            <input
              type="text"
              className="input"
              value={config.bucketEdges ?? ""}
              placeholder={DEFAULT_BUCKET_EDGES}
              onChange={(e) => update({ bucketEdges: e.target.value })}
              style={{ fontSize: 12, padding: "7px 10px" }}
            />
          </label>
        </>
      )}

      {type === "PIVOT" && (
        <>
          <Field label="Baris" value={config.xField} onChange={(v) => update({ xField: v })} empty="Pilih kolom…" options={dimensions} />
          <Field label="Kolom" value={config.columnField || ""} onChange={(v) => update({ columnField: v })} empty="Pilih kolom…" options={dimensions} />
          <Field label="Agregasi" value={config.aggregation} onChange={(v) => update({ aggregation: v })} options={AGGREGATIONS} />
          {config.aggregation !== "COUNT" && (
            <Field label="Nilai" value={config.yField} onChange={(v) => update({ yField: v })} empty="Pilih kolom…" options={numeric} />
          )}
        </>
      )}

      {type === "TREEMAP" && (
        <>
          <Field label="Kategori" value={config.xField} onChange={(v) => update({ xField: v })} empty="Pilih kolom…" options={dimensions} />
          <Field label="Sub-kategori (opsional)" value={config.columnField || ""} onChange={(v) => update({ columnField: v })} empty="Tanpa sub-kategori" options={dimensions} />
          <Field
            label="Ukuran kotak"
            value={config.aggregation === "SUM" ? "SUM" : "COUNT"}
            onChange={(v) => update({ aggregation: v })}
            options={AGGREGATIONS.filter((a) => a.value === "COUNT" || a.value === "SUM")}
          />
          {config.aggregation === "SUM" && (
            <Field label="Nilai" value={config.yField} onChange={(v) => update({ yField: v })} empty="Pilih kolom…" options={numeric} />
          )}
        </>
      )}

      {type === "BOXPLOT" && (
        <>
          <Field label="Kategori" value={config.xField} onChange={(v) => update({ xField: v })} empty="Pilih kolom…" options={dimensions} />
          <Field label="Kolom angka" value={config.yField} onChange={(v) => update({ yField: v })} empty="Pilih kolom…" options={numeric} />
        </>
      )}

      {type === "SCATTER" && (
        <>
          <Field label="Sumbu X" value={config.xField} onChange={(v) => update({ xField: v })} empty="Pilih kolom…" options={numeric} />
          <Field label="Sumbu Y" value={config.yField} onChange={(v) => update({ yField: v })} empty="Pilih kolom…" options={numeric} />
        </>
      )}

      {type === "WATERFALL" && (
        <>
          <Field
            label="Langkah berdasarkan"
            value={config.xField}
            onChange={(v) => update({ xField: v })}
            empty="Beberapa kolom angka"
            options={dimensions}
          />
          <Field label="Agregasi" value={config.aggregation} onChange={(v) => update({ aggregation: v })} options={AGGREGATIONS} />
          {config.xField ? (
            config.aggregation !== "COUNT" && (
              <Field label="Nilai" value={config.yField} onChange={(v) => update({ yField: v })} empty="Pilih kolom…" options={numeric} />
            )
          ) : (
            <div className="flex flex-col gap-1.5">
              <span className="text-xs text-(--text-muted)">Centang minimal 2, urut sesuai pilihan</span>
              {numeric.map((col) => {
                const checked = steps.includes(col.value);
                return (
                  <div key={col.value} className="flex items-center justify-between gap-2 text-xs">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          update({
                            yFields: e.target.checked ? [...steps, col.value] : steps.filter((s) => s !== col.value),
                          })
                        }
                      />
                      <span className="truncate">{col.label}</span>
                    </label>
                    {checked && (
                      <label className="inline-flex items-center gap-1 cursor-pointer text-(--text-muted) shrink-0">
                        <input
                          type="checkbox"
                          checked={negatives.includes(col.value)}
                          onChange={(e) =>
                            update({
                              negativeFields: e.target.checked
                                ? [...negatives, col.value]
                                : negatives.filter((s) => s !== col.value),
                            })
                          }
                        />
                        <span>pengurang</span>
                      </label>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
