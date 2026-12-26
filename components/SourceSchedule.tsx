"use client";

import { useState } from "react";
import ScheduleEditor, { type ScheduleInfo } from "@/components/ScheduleEditor";
import { useCanMutate } from "@/hooks/useCanMutate";
import { authFetch } from "@/lib/auth-client";

export interface SourceScheduleInfo extends ScheduleInfo {
  syncMode: "full" | "incremental";
  cursorColumn: string;
  primaryKey: string[];
  columns: string[];
  autoPromoteToSilver: boolean;
}

export default function SourceSchedule({
  sourceId,
  type,
  isOwner,
  schedule,
}: {
  sourceId: number;
  type: string;
  isOwner?: boolean;
  schedule: SourceScheduleInfo;
}) {
  const canMutate = useCanMutate();
  const [incremental, setIncremental] = useState(schedule.syncMode === "incremental");
  const [cursorColumn, setCursorColumn] = useState(schedule.cursorColumn);
  const [key, setKey] = useState(schedule.primaryKey[0] ?? "");
  const [autoClean, setAutoClean] = useState(schedule.autoPromoteToSilver);

  const save = async (cron: string) => {
    const res = await authFetch(`/api/sources/${sourceId}/sync`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        syncCron: cron,
        autoPromoteToSilver: autoClean,
        ...(type === "DATABASE"
          ? { syncMode: incremental ? "incremental" : "full", cursorColumn: incremental ? cursorColumn : "", primaryKey: incremental && key ? [key] : [] }
          : {}),
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Jadwal gagal disimpan");
    return data.nextRunAt as string | null;
  };

  const columnSelect = (label: string, value: string, onChange: (v: string) => void, empty: string) => (
    <label className="flex flex-col gap-1 text-xs font-medium text-(--text-secondary)">
      {label}
      <select className="input" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{empty}</option>
        {schedule.columns.map((c) => (
          <option key={c} value={c}>{c}</option>
        ))}
      </select>
    </label>
  );

  return (
    <ScheduleEditor title="Sinkronisasi otomatis" schedule={schedule} readOnly={!canMutate || isOwner === false} onSave={save}>
      <label className="inline-flex items-center gap-2 text-sm text-(--text-primary)">
        <input type="checkbox" checked={autoClean} onChange={(e) => setAutoClean(e.target.checked)} />
        Bersihkan ke Silver setelah data masuk
      </label>
      {type === "DATABASE" && (
        <div className="flex flex-col gap-3">
          <label className="inline-flex items-center gap-2 text-sm text-(--text-primary)">
            <input
              type="checkbox"
              checked={incremental}
              disabled={schedule.columns.length === 0}
              onChange={(e) => setIncremental(e.target.checked)}
            />
            Ambil data yang baru atau berubah saja
          </label>
          {schedule.columns.length === 0 && (
            <p className="m-0 text-xs text-(--text-muted)">Klik Sinkronkan Sekarang sekali untuk membaca daftar kolomnya.</p>
          )}
          {incremental && (
            <>
              <div className="flex flex-wrap gap-3">
                {columnSelect("Kolom acuan", cursorColumn, setCursorColumn, "Pilih kolom…")}
                {columnSelect("Kolom kunci (opsional)", key, setKey, "Tidak ada")}
              </div>
              <p className="m-0 text-xs text-(--text-muted) max-w-2xl">
                Kolom acuan harus selalu naik, misalnya updated_at atau id. Isi kolom kunci bila baris lama bisa berubah,
                supaya Silver hanya memakai versi terbarunya. Baris yang dihapus di sumber tidak ikut terhapus di sini.
              </p>
            </>
          )}
        </div>
      )}
    </ScheduleEditor>
  );
}
