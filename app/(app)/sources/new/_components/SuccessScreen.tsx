"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowRight, BarChart3, Check, Database, Loader2, Upload, Zap } from "lucide-react";
import { SafeMarkdown } from "@/components/dashboard/SafeMarkdown";
import { chartDataSource } from "@/lib/analysis-client";
import { authFetch } from "@/lib/auth-client";
import type { AnalysisSummary } from "@/lib/data-analyst/agent";
import type { ImportedSource } from "./types";

const format = (n: number) => n.toLocaleString("id-ID");

const listNames = (names: string[]) =>
  names.length > 8 ? `${names.slice(0, 6).join(", ")}, dan ${names.length - 6} kolom lain` : names.join(", ");

function Stat({ value, label, tone = "text-(--text-primary)" }: { value: number; label: string; tone?: string }) {
  return (
    <div className="flex flex-col items-center gap-0.5 px-3">
      <span className={`text-2xl font-semibold tabular-nums ${tone}`}>{format(value)}</span>
      <span className="text-xs text-(--text-secondary)">{label}</span>
    </div>
  );
}

function AnalysisCard({ analysis }: { analysis: AnalysisSummary }) {
  return (
    <div className="w-full max-w-lg rounded-lg bg-(--bg-root) border border-(--border-subtle) p-4 text-left">
      <h3 className="m-0 text-sm font-semibold text-(--text-primary)">Hasil analisis agent</h3>
      <p className="m-0 mt-1 text-sm text-(--text-secondary)">
        {format(analysis.columnsUsed)} dari {format(analysis.columnsBefore)} kolom dipakai untuk grafik.
      </p>
      <SafeMarkdown content={analysis.results.map((r) => `- ${r}`).join("\n")} />
      <details className="mt-2">
        <summary className="cursor-pointer text-xs font-medium text-(--text-secondary)">Apa yang diubah agent</summary>
        <SafeMarkdown content={analysis.changes.map((c) => `- ${c}`).join("\n")} />
        <p className="m-0 mt-1 text-xs text-(--text-muted)">
          Data hasil pembersihan tidak diubah; hasil agent disimpan sebagai tabel terpisah.
          {analysis.aiNotice ? ` Nama kolom memakai aturan bawaan. ${analysis.aiNotice}` : ""}
        </p>
      </details>
    </div>
  );
}

export default function SuccessScreen({ success, onReset }: { success: ImportedSource; onReset: () => void }) {
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");

  const { analysis, cleaning, bronzeTable } = success;
  const ready = cleaning && cleaning.cleanRows > 0;
  const dataSource = chartDataSource(success);
  const rejected = success.rejectedRows ?? 0;

  const createDashboard = async () => {
    setCreating(true);
    setError("");
    try {
      const res = await authFetch("/api/dashboards/auto", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dataSource, name: success.name }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || data.error || "Dashboard gagal dibuat");
      router.push(`/dashboards/${data.id}`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Dashboard gagal dibuat");
      setCreating(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <section className="bg-white rounded-xl border border-(--emerald-border) px-6 py-9 flex flex-col items-center gap-5 text-center">
        <div className="w-15 h-15 rounded-full flex items-center justify-center bg-(--emerald-tint) border-2 border-(--emerald-border)">
          <Check size={30} strokeWidth={3} className="text-(--emerald-700)" />
        </div>
        <div>
          <h2 className="m-0 text-[22px] font-medium text-(--text-primary)" style={{ fontFamily: "var(--font-display)" }}>
            {ready ? "Data Anda siap dipakai" : "Data Anda sudah tersimpan"}
          </h2>
          <p className="m-0 mt-1 text-sm text-(--text-secondary)">
            {success.name} · {format(success.rows)} baris, {format(success.columns)} kolom
          </p>
        </div>

        {cleaning ? (
          <div className="w-full max-w-lg rounded-lg bg-(--bg-root) border border-(--border-subtle) p-4 flex flex-col gap-3">
            <div className="flex flex-wrap justify-center gap-y-3">
              <Stat value={cleaning.totalRows} label="baris diperiksa" />
              <Stat value={cleaning.cleanRows} label="siap dipakai" tone="text-(--emerald-700)" />
              <Stat value={cleaning.separatedRows} label="dipisahkan" tone={cleaning.separatedRows > 0 ? "text-(--gold-700)" : undefined} />
            </div>
            {cleaning.reasons.length > 0 && (
              <p className="m-0 text-sm text-(--text-secondary)">
                Alasan dipisahkan: {cleaning.reasons.join(", ")}. Baris ini tidak dihapus.{" "}
                <Link href={`/lakehouse?karantina=${encodeURIComponent(bronzeTable ?? "")}`} className="text-(--emerald-700) underline">
                  Lihat barisnya
                </Link>
              </p>
            )}
            {(cleaning.dateColumns.length > 0 || cleaning.numberColumns.length > 0) && (
              <p className="m-0 text-xs text-(--text-muted)">
                {[
                  cleaning.dateColumns.length > 0 && `Dikenali sebagai tanggal: ${listNames(cleaning.dateColumns)}.`,
                  cleaning.numberColumns.length > 0 && `Dikenali sebagai angka: ${listNames(cleaning.numberColumns)}.`,
                ]
                  .filter(Boolean)
                  .join(" ")}
              </p>
            )}
            {!ready && (
              <p className="m-0 text-sm text-(--gold-700)">
                Tidak ada baris yang lolos pemeriksaan, jadi dashboard akan memakai data asli.
              </p>
            )}
          </div>
        ) : (
          <p className="m-0 max-w-lg text-sm text-(--text-secondary)">
            {success.cleaningRequested
              ? "Pembersihan otomatis gagal dijalankan. Dashboard akan memakai data asli yang belum dibersihkan."
              : "Data belum dibersihkan. Dashboard akan memakai data asli."}
          </p>
        )}

        {rejected > 0 && (
          <p className="m-0 max-w-lg text-sm text-(--gold-700)">
            {format(rejected)} baris berisi lebih banyak kolom daripada judulnya, jadi tidak bisa dibaca. Isinya disimpan.{" "}
            <Link href={`/lakehouse?karantina=${encodeURIComponent(bronzeTable ?? "")}`} className="text-(--emerald-700) underline">
              Lihat barisnya
            </Link>
          </p>
        )}

        {analysis?.prepared && <AnalysisCard analysis={analysis} />}

        {dataSource && (
          <button type="button" onClick={createDashboard} disabled={creating} className="btn btn-primary text-sm px-6 py-3">
            {creating ? <Loader2 size={17} className="animate-spin" /> : <BarChart3 size={17} />}
            {creating ? "Menyusun dashboard…" : "Buat Dashboard Otomatis"}
            {!creating && <ArrowRight size={15} />}
          </button>
        )}
        {error && (
          <p role="alert" className="m-0 inline-flex items-center gap-2 text-sm text-(--danger-700)">
            <AlertCircle size={15} /> {error}
          </p>
        )}
      </section>

      <div className="flex flex-wrap justify-center gap-3">
        <button type="button" onClick={onReset} className="btn btn-secondary text-sm">
          <Upload size={14} /> Unggah file lain
        </button>
        <Link href="/sources" className="btn btn-ghost text-sm">
          Ke daftar sumber data
        </Link>
      </div>

      <details className="bg-white rounded-xl border border-(--border-subtle) px-5 py-4">
        <summary className="cursor-pointer text-sm font-medium text-(--text-secondary)">Mode lanjutan</summary>
        <p className="m-0 mt-3 mb-3 text-sm text-(--text-secondary)">
          Untuk mengatur sendiri langkah pembersihan, menggabungkan tabel, atau menghitung ringkasan.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link
            href={`/pipelines/new?sourceId=${success.id}&sourceName=${encodeURIComponent(success.name)}`}
            className="btn btn-secondary text-sm"
          >
            <Zap size={14} /> Buat pipeline
          </Link>
          <Link href="/lakehouse" className="btn btn-secondary text-sm">
            <Database size={14} /> Buka Lakehouse
          </Link>
        </div>
      </details>
    </div>
  );
}
