"use client";

import { useState } from "react";
import { analyzeCleanedData } from "@/lib/analysis-client";
import { authFetch } from "@/lib/auth-client";
import { toCleaningSummary } from "@/lib/cleaning-summary";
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

      const cleaning = toCleaningSummary(data.silverPromotion);
      onImported({
        id: data.source.id,
        name: data.source.name,
        rows: data.rows ?? 0,
        columns: data.columnsCount ?? 0,
        bronzeTable: data.bronzeTable,
        rejectedRows: data.rejectedRows,
        cleaning,
        analysis: await analyzeCleanedData(cleaning, data.source.name),
        cleaningRequested: true,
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
