"use client";

import { useState } from "react";
import { analyzeCleanedData } from "@/lib/analysis-client";
import { authFetch } from "@/lib/auth-client";
import { toCleaningSummary } from "@/lib/cleaning-summary";
import type { ImportedSource } from "./types";

export const INITIAL_DB_CONFIG = {
  type: "postgres",
  host: "localhost",
  port: 5432,
  database: "",
  user: "",
  password: "",
  ssl: false,
};

export function useDbImport(onImported: (source: ImportedSource) => void) {
  // ---- form state (Remote DB) ----
  const [dbConfig, setDbConfig] = useState(INITIAL_DB_CONFIG);
  const [dbSourceName, setDbSourceName] = useState("");
  const [dbTesting, setDbTesting] = useState(false);
  const [dbTestResult, setDbTestResult] = useState<{ success: boolean; message: string; version?: string } | null>(null);
  const [dbIntrospecting, setDbIntrospecting] = useState(false);
  const [dbTables, setDbTables] = useState<Array<{ name: string; estimatedRows: number; columnCount: number }>>([]);
  const [selectedDbTable, setSelectedDbTable] = useState("");
  const [dbImportLimit, setDbImportLimit] = useState(0);
  const [dbImporting, setDbImporting] = useState(false);
  const [dbAutoPromote, setDbAutoPromote] = useState(true);
  const [dbError, setDbError] = useState("");

  // ---- handlers for Remote DB ----
  const handleTestDbConnection = async () => {
    setDbTesting(true);
    setDbTestResult(null);
    setDbError("");

    try {
      const res = await authFetch("/api/sources/remote-db/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(dbConfig),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Koneksi database gagal");

      setDbTestResult({ success: true, message: data.message, version: data.version });
      // Fetch tables automatically
      fetchDbTables();
    } catch (err: any) {
      setDbTestResult({ success: false, message: err.message || "Gagal menghubungi database." });
    } finally {
      setDbTesting(false);
    }
  };

  const fetchDbTables = async () => {
    setDbIntrospecting(true);
    setDbError("");

    try {
      const res = await authFetch("/api/sources/remote-db/introspect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(dbConfig),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal membaca daftar tabel database");

      const tables = data.tables || [];
      setDbTables(tables);
      if (tables.length > 0 && !selectedDbTable) {
        const firstId = tables[0].fullIdentifier || `${tables[0].schema || "public"}.${tables[0].name}`;
        setSelectedDbTable(firstId);
        if (!dbSourceName) setDbSourceName(`remote_${tables[0].name}`);
      }
    } catch (err: any) {
      setDbError(err.message || "Gagal membaca skema database");
    } finally {
      setDbIntrospecting(false);
    }
  };

  const handleRemoteDbImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDbTable) return;

    setDbImporting(true);
    setDbError("");

    try {
      const hasSchemaPrefix = selectedDbTable.includes(".");
      const [selectedSchema, ...tableParts] = hasSchemaPrefix
        ? selectedDbTable.split(".")
        : ["public", selectedDbTable];
      const pureTableName = tableParts.join(".");

      const res = await authFetch("/api/sources/remote-db/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...dbConfig,
          schema: selectedSchema || "public",
          table: pureTableName,
          sourceName: dbSourceName.trim() || `remote_${pureTableName}`,
          name: dbSourceName.trim() || `remote_${pureTableName}`,
          limit: dbImportLimit > 0 ? dbImportLimit : undefined,
          autoPromoteToSilver: dbAutoPromote,
          promoteMode: "clean_and_split",
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal mengimpor tabel database ke Bronze");

      const name = data.source?.name ?? data.name ?? dbSourceName;
      const cleaning = toCleaningSummary(data.silverPromotion);
      onImported({
        id: data.source?.id ?? data.id,
        name,
        rows: data.rowsCount ?? data.rows ?? 0,
        columns: data.columnsCount ?? 0,
        bronzeTable: data.bronzeTable,
        rejectedRows: data.rejectedRows,
        cleaning,
        analysis: await analyzeCleanedData(cleaning, name),
        cleaningRequested: dbAutoPromote,
      });
    } catch (err: any) {
      setDbError(err.message || "Terjadi kesalahan saat mengimpor tabel.");
    } finally {
      setDbImporting(false);
    }
  };

  return {
    dbConfig,
    setDbConfig,
    dbSourceName,
    setDbSourceName,
    dbTesting,
    dbTestResult,
    setDbTestResult,
    dbIntrospecting,
    dbTables,
    setDbTables,
    selectedDbTable,
    setSelectedDbTable,
    dbImportLimit,
    setDbImportLimit,
    dbImporting,
    dbAutoPromote,
    setDbAutoPromote,
    dbError,
    handleTestDbConnection,
    handleRemoteDbImport,
  };
}
