"use client";

import { useState } from "react";
import { BookmarkPlus, X } from "lucide-react";
import { authFetch } from "@/lib/auth-client";
import type { TemplateCategory } from "@/lib/dashboard-presets";

interface SaveTemplateModalProps {
  open: boolean;
  widgets: any[];
  defaultName?: string;
  onClose: () => void;
  onSaved: (template: any) => void;
}

export function SaveTemplateModal({
  open,
  widgets,
  defaultName = "",
  onClose,
  onSaved,
}: SaveTemplateModalProps) {
  const [name, setName] = useState(defaultName);
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<TemplateCategory>("CUSTOM");
  const [isShared, setIsShared] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  async function handleSave() {
    if (!name.trim()) {
      setError("Nama template wajib diisi.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await authFetch("/api/dashboard-templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim() || undefined,
          category,
          isShared,
          widgets,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal menyimpan template");
      onSaved(data.template);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan template");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: "rgba(28, 27, 24, 0.4)", backdropFilter: "blur(3px)" }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white border border-(--border-subtle) rounded-2xl shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-(--border-subtle) bg-(--bg-root) flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BookmarkPlus size={16} className="text-(--emerald-700)" />
            <h3 className="text-sm font-semibold text-(--text-primary) m-0">
              Simpan sebagai Template
            </h3>
          </div>
          <button aria-label="Tutup"
            type="button"
            onClick={onClose}
            className="p-1 text-(--text-muted) hover:text-(--text-primary) bg-transparent border-0 cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <div className="p-5 space-y-3.5">
          <p className="text-xs text-(--text-muted) m-0">
            Referensi tabel sumber tidak disimpan agar aman dipakai ulang &amp; dibagikan ke tim dalam satu tenant.
          </p>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-(--text-primary)">Nama Template</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Mis. Monitoring Gudang IoT"
              className="h-9 rounded-lg border border-(--border-default) bg-white px-3 text-xs text-(--text-primary) focus:border-(--emerald-700) focus:outline-none"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-(--text-primary)">Deskripsi (Opsional)</span>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Kegunaan singkat template ini…"
              className="h-9 rounded-lg border border-(--border-default) bg-white px-3 text-xs text-(--text-primary) focus:border-(--emerald-700) focus:outline-none"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-(--text-primary)">Kategori</span>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as TemplateCategory)}
              className="h-9 rounded-lg border border-(--border-default) bg-(--bg-root) px-3 text-xs text-(--text-primary) focus:border-(--emerald-700) focus:outline-none"
            >
              <option value="CUSTOM">Kustom</option>
              <option value="IOT">IoT Monitoring</option>
              <option value="SALES">Sales Executive</option>
              <option value="QUALITY">Audit Kualitas</option>
            </select>
          </label>
          <label className="flex items-center gap-2 text-xs text-(--text-primary) cursor-pointer">
            <input
              type="checkbox"
              checked={isShared}
              onChange={(e) => setIsShared(e.target.checked)}
            />
            <span>Bagikan ke semua pengguna dalam tenant ini</span>
          </label>
          {error && (
            <div className="bg-(--danger-tint) border border-(--danger-border) text-(--danger-700) text-xs rounded-lg px-3 py-2">
              {error}
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="btn btn-secondary text-xs">
              Batal
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving || widgets.length === 0}
              className="px-4 py-2 rounded-lg bg-(--emerald-700) hover:bg-(--emerald-600) disabled:opacity-50 text-white text-xs font-medium cursor-pointer"
            >
              {saving ? "Menyimpan…" : "Simpan Template"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
