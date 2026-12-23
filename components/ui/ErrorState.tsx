"use client";

import type { ReactNode } from "react";
import { AlertCircle, RefreshCw } from "lucide-react";

/** Ditampilkan saat data gagal dimuat, agar kegagalan tidak disangka data kosong. */
export default function ErrorState({
  title = "Data gagal dimuat",
  message = "Periksa koneksi Anda, lalu coba lagi.",
  onRetry,
  retrying = false,
  action,
}: {
  title?: string;
  message?: string;
  onRetry?: () => void;
  retrying?: boolean;
  action?: ReactNode;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center text-center gap-3 px-6 py-10 rounded-xl border"
      style={{ background: "var(--danger-tint)", borderColor: "var(--danger-border)" }}
    >
      <AlertCircle size={28} style={{ color: "var(--danger-700)" }} aria-hidden="true" />
      <div>
        <p className="m-0 text-base font-semibold" style={{ color: "var(--text-primary)" }}>
          {title}
        </p>
        <p className="mt-1 mb-0 text-sm" style={{ color: "var(--text-secondary)" }}>
          {message}
        </p>
      </div>
      {(onRetry || action) && (
        <div className="flex flex-wrap justify-center gap-2">
          {onRetry && (
            <button type="button" onClick={onRetry} disabled={retrying} className="btn btn-secondary">
              <RefreshCw size={15} className={retrying ? "animate-spin" : ""} aria-hidden="true" />
              Coba lagi
            </button>
          )}
          {action}
        </div>
      )}
    </div>
  );
}
