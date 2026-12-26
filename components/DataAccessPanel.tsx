"use client";

import { useCallback, useEffect, useState } from "react";
import { Database, KeyRound, Loader2, Trash2 } from "lucide-react";
import { authFetch } from "@/lib/auth-client";

interface BiInfo {
  enabled: boolean;
  user: string;
  schema: string;
  database: string;
  host: string;
  port: number;
  views: string[];
  password?: string;
}
interface KeyInfo {
  id: number;
  name: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await authFetch(url, init);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Permintaan gagal");
  return data;
}

const Secret = ({ label, value }: { label: string; value: string }) => (
  <div className="rounded-lg border border-(--gold-border) bg-(--gold-tint) p-3 text-sm">
    <p className="m-0 mb-1 text-(--text-secondary)">{label} Salin sekarang, karena hanya ditampilkan sekali.</p>
    <code className="break-all font-mono text-(--text-primary)">{value}</code>
  </div>
);

/** Lets an administrator open the clean data to Power BI and other programs. */
export default function DataAccessPanel() {
  const [bi, setBi] = useState<BiInfo | null>(null);
  const [keys, setKeys] = useState<KeyInfo[]>([]);
  const [keyName, setKeyName] = useState("");
  const [newKey, setNewKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const run = useCallback(async (work: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Permintaan gagal");
    } finally {
      setBusy(false);
    }
  }, []);
  const loadKeys = useCallback(async () => {
    setKeys((await request<{ keys: KeyInfo[] }>("/api/api-keys")).keys);
  }, []);

  useEffect(() => {
    void run(async () => {
      setBi(await request<BiInfo>("/api/bi-access"));
      await loadKeys();
    });
  }, [run, loadKeys]);

  const turnOff = () => {
    if (!window.confirm("Matikan akses? Laporan yang memakai login ini tidak bisa memuat data lagi.")) return;
    void run(async () => {
      await request("/api/bi-access", { method: "DELETE" });
      setBi(await request<BiInfo>("/api/bi-access"));
    });
  };
  const removeKey = (key: KeyInfo) => {
    if (!window.confirm(`Hapus kunci "${key.name}"? Program yang memakainya langsung kehilangan akses.`)) return;
    void run(async () => {
      await request(`/api/api-keys/${key.id}`, { method: "DELETE" });
      await loadKeys();
    });
  };

  return (
    <section className="card p-5 flex flex-col gap-6">
      <div>
        <h2 className="m-0 text-lg font-medium text-(--text-primary)" style={{ fontFamily: "var(--font-display)" }}>
          Akses data untuk aplikasi lain
        </h2>
        <p className="m-0 mt-1 text-sm text-(--text-secondary)">
          Hanya bisa membaca tabel Silver dan Gold workspace ini. Email, telepon, NIK, dan nomor kartu disamarkan.
        </p>
      </div>
      {error && <p role="alert" className="m-0 text-sm text-(--danger-700)">{error}</p>}

      <div className="flex flex-col gap-3">
        <h3 className="m-0 text-sm font-semibold text-(--text-primary) inline-flex items-center gap-2">
          <Database size={15} className="text-(--emerald-700)" /> Power BI, Excel, dan alat SQL
        </h3>
        {bi?.enabled && (
          <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-(--text-muted)">Server</dt>
            <dd className="m-0 font-mono">{bi.host || "alamat server Anda"}:{bi.port}</dd>
            <dt className="text-(--text-muted)">Database</dt>
            <dd className="m-0 font-mono">{bi.database}</dd>
            <dt className="text-(--text-muted)">User</dt>
            <dd className="m-0 font-mono">{bi.user}</dd>
            <dt className="text-(--text-muted)">Tabel</dt>
            <dd className="m-0">{bi.views.length} tabel di schema <span className="font-mono">{bi.schema}</span></dd>
          </dl>
        )}
        {bi?.password && <Secret label="Password database." value={bi.password} />}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy || !bi}
            className="btn btn-secondary"
            onClick={() => {
              if (bi?.enabled && !window.confirm("Buat password baru? Laporan yang memakai password lama harus diperbarui.")) return;
              void run(async () => setBi(await request<BiInfo>("/api/bi-access", { method: "POST" })));
            }}
          >
            {busy && <Loader2 size={15} className="animate-spin" />}
            {bi?.enabled ? "Buat password baru" : "Aktifkan akses BI"}
          </button>
          {bi?.enabled && (
            <button type="button" disabled={busy} className="btn btn-secondary" onClick={turnOff}>Matikan akses</button>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-3">
        <h3 className="m-0 text-sm font-semibold text-(--text-primary) inline-flex items-center gap-2">
          <KeyRound size={15} className="text-(--emerald-700)" /> Kunci API
        </h3>
        <p className="m-0 text-sm text-(--text-secondary)">
          Untuk Python atau aplikasi sendiri. Daftar tabel ada di <code className="font-mono">/api/v1/tables</code>, dengan header{" "}
          <code className="font-mono">X-Api-Key</code>.
        </p>
        {newKey && <Secret label="Kunci API baru." value={newKey} />}
        {keys.map((k) => (
          <div key={k.id} className="flex items-center justify-between gap-3 border-b border-(--border-subtle) pb-2 text-sm">
            <span>
              {k.name} <span className="font-mono text-(--text-muted)">{k.prefix}…</span>
              <span className="block text-xs text-(--text-muted)">
                {k.lastUsedAt ? `Terakhir dipakai ${new Date(k.lastUsedAt).toLocaleString("id-ID")}` : "Belum pernah dipakai"}
              </span>
            </span>
            <button type="button" aria-label={`Hapus kunci ${k.name}`} disabled={busy} className="btn btn-secondary" onClick={() => removeKey(k)}>
              <Trash2 size={14} />
            </button>
          </div>
        ))}
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              const created = await request<{ key: string }>("/api/api-keys", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ name: keyName }),
              });
              setNewKey(created.key);
              setKeyName("");
              await loadKeys();
            });
          }}
        >
          <input
            aria-label="Nama kunci API"
            className="input max-w-xs"
            placeholder="Nama, misalnya: notebook analisis"
            value={keyName}
            onChange={(e) => setKeyName(e.target.value)}
          />
          <button type="submit" disabled={busy || !keyName.trim()} className="btn btn-secondary">Buat kunci</button>
        </form>
      </div>
    </section>
  );
}
