"use client";

import { useState } from "react";
import { CalendarClock, Loader2 } from "lucide-react";

const PRESETS: [string, string][] = [
  ["", "Tidak dijadwalkan"],
  ["*/15 * * * *", "Setiap 15 menit"],
  ["0 * * * *", "Setiap jam"],
  ["0 6 * * *", "Setiap hari pukul 06.00"],
  ["0 6 * * 1", "Setiap Senin pukul 06.00"],
  ["0 6 1 * *", "Setiap tanggal 1 pukul 06.00"],
];
const CUSTOM = "custom";

export interface ScheduleInfo {
  cron: string;
  timezone: string;
  nextRunAt: string | null;
  lastStatus: string | null;
  lastError: string | null;
}

const STATUS: Record<string, string> = {
  RUNNING: "Sedang berjalan",
  SUCCESS: "Terakhir berhasil",
  RETRYING: "Gagal, akan dicoba lagi",
  FAILED: "Terakhir gagal",
};

/** Picks when something runs. Extra settings go in `children` and are saved by the same button. */
export default function ScheduleEditor({
  title,
  schedule,
  readOnly,
  onSave,
  children,
}: {
  title: string;
  schedule: ScheduleInfo;
  readOnly?: boolean;
  /** Returns the next run, or throws an error with a message for the user. */
  onSave: (cron: string) => Promise<string | null>;
  children?: React.ReactNode;
}) {
  const [cron, setCron] = useState(schedule.cron);
  const [custom, setCustom] = useState(!PRESETS.some(([value]) => value === schedule.cron));
  const [next, setNext] = useState(schedule.nextRunAt);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const save = async () => {
    setSaving(true);
    setMessage(null);
    try {
      setNext(await onSave(cron.trim()));
      setMessage({ ok: true, text: "Tersimpan." });
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : "Jadwal gagal disimpan" });
    } finally {
      setSaving(false);
    }
  };

  const failed = schedule.lastStatus === "FAILED" || schedule.lastStatus === "RETRYING";
  return (
    <section className="bg-white border border-(--border-subtle) rounded-xl p-5 mb-6 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="m-0 text-base font-semibold text-(--text-primary) inline-flex items-center gap-2">
          <CalendarClock size={17} className="text-(--emerald-700)" /> {title}
        </h2>
        {next && (
          <span className="text-xs text-(--text-secondary)">
            Berikutnya: {new Date(next).toLocaleString("id-ID", { timeZone: schedule.timezone, dateStyle: "medium", timeStyle: "short" })}
          </span>
        )}
      </div>
      <fieldset disabled={readOnly || saving} className="m-0 p-0 border-0 flex flex-col gap-4">
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-xs font-medium text-(--text-secondary)">
            Jadwal
            <select
              className="input"
              value={custom ? CUSTOM : cron}
              onChange={(e) => {
                setCustom(e.target.value === CUSTOM);
                if (e.target.value !== CUSTOM) setCron(e.target.value);
              }}
            >
              {PRESETS.map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
              <option value={CUSTOM}>Atur sendiri (cron)</option>
            </select>
          </label>
          {custom && (
            <label className="flex flex-col gap-1 text-xs font-medium text-(--text-secondary)">
              Menit, jam, tanggal, bulan, hari
              <input className="input font-mono" value={cron} placeholder="30 5 * * 1-5" onChange={(e) => setCron(e.target.value)} />
            </label>
          )}
          <span className="pb-2 text-xs text-(--text-muted)">Zona waktu {schedule.timezone}</span>
        </div>
        {children}
        {!readOnly && (
          <div className="flex items-center gap-3">
            <button type="button" onClick={save} className="btn btn-primary">
              {saving && <Loader2 size={15} className="animate-spin" />} Simpan
            </button>
            {message && (
              <span role="status" className={`text-sm ${message.ok ? "text-(--emerald-700)" : "text-(--danger-700)"}`}>{message.text}</span>
            )}
          </div>
        )}
      </fieldset>
      {schedule.lastStatus && (
        <p className={`m-0 text-xs ${failed ? "text-(--danger-700)" : "text-(--text-secondary)"}`}>
          {STATUS[schedule.lastStatus] ?? schedule.lastStatus}
          {failed && schedule.lastError ? `: ${schedule.lastError}` : ""}
        </p>
      )}
    </section>
  );
}
