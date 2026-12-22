"use client";

import { useState } from "react";
import { authFetch } from "@/lib/auth-client";
import type { ImportedSource } from "./types";

export function useSheetsImport(onImported: (source: ImportedSource) => void) {
  // ---- form state (Google Sheets) ----
  const [sheetsUrl, setSheetsUrl] = useState("");
  const [sheetsName, setSheetsName] = useState("");
  const [sheetsSubmitting, setSheetsSubmitting] = useState(false);
  const [sheetsError, setSheetsError] = useState("");

  // ---- handlers for Google Sheets ----
  const handleGoogleSheetsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sheetsUrl.trim()) return;

    setSheetsSubmitting(true);
    setSheetsError("");

    try {
      const res = await authFetch("/api/sources/google-sheets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: sheetsUrl.trim(),
          name: sheetsName.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal mengimpor Google Sheets");

      onImported({
        id: data.id,
        name: data.name,
        rows: data.rowsCount ?? 0,
        columns: data.columnsCount ?? 0,
        bronzeTable: data.bronzeTable,
      });
    } catch (err: any) {
      setSheetsError(err.message || "Terjadi kesalahan saat memproses Google Sheets.");
    } finally {
      setSheetsSubmitting(false);
    }
  };

  return {
    sheetsUrl,
    setSheetsUrl,
    sheetsName,
    setSheetsName,
    sheetsSubmitting,
    sheetsError,
    handleGoogleSheetsSubmit,
  };
}
