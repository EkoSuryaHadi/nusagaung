"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { analyzeCleanedData, chartDataSource } from "@/lib/analysis-client";
import { authFetch } from "@/lib/auth-client";
import { toCleaningSummary } from "@/lib/cleaning-summary";
import { computeUploadQualityProfile, type UploadQualityProfile } from "@/lib/upload-quality-profile";
import type { ImportedSource, PreviewRow } from "./types";

export type UploadSubmitStage = "idle" | "uploading" | "analyzing" | "creating_dashboard";

const MAX_FULL_EXCEL_PREVIEW_BYTES = 10 * 1024 * 1024; // 10 MB

function extractExcelPreview(
  XLSX: typeof import("xlsx"),
  wb: import("xlsx").WorkBook,
  sheetName: string,
  isPartial: boolean
): {
  headers: string[];
  rows: PreviewRow[];
  totalRows: number | null;
  qualityProfile: UploadQualityProfile | null;
} {
  const sheet = wb.Sheets[sheetName];
  if (!sheet) return { headers: [], rows: [], totalRows: 0, qualityProfile: null };

  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "" });
  const nonEmpty = matrix.filter(
    (r) => Array.isArray(r) && r.some((cell) => String(cell ?? "").trim() !== "")
  );
  if (nonEmpty.length === 0) return { headers: [], rows: [], totalRows: 0, qualityProfile: null };

  const headers = nonEmpty[0].map((cell, idx) => {
    const label = String(cell ?? "").trim();
    return label || `Kolom ${idx + 1}`;
  });
  const dataRows = nonEmpty.slice(1);
  const toRowObj = (r: unknown[]): PreviewRow => {
    const obj: PreviewRow = {};
    headers.forEach((h, i) => {
      const val = r[i];
      obj[h] = val instanceof Date ? val.toISOString().slice(0, 10) : String(val ?? "");
    });
    return obj;
  };
  const rows = dataRows.slice(0, 5).map(toRowObj);
  const sampleForProfile = dataRows.slice(0, 2000).map(toRowObj);
  const qualityProfile =
    sampleForProfile.length > 0 ? computeUploadQualityProfile(headers, sampleForProfile) : null;

  return {
    headers,
    rows,
    totalRows: isPartial ? null : dataRows.length,
    qualityProfile,
  };
}

export function useFileUpload(onImported: (source: ImportedSource) => void) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const excelWorkbookRef = useRef<import("xlsx").WorkBook | null>(null);
  const excelXlsxRef = useRef<typeof import("xlsx") | null>(null);
  const excelPartialRef = useRef(false);
  const fileLoadIdRef = useRef(0);

  // ---- form state (file) ----
  const [name, setName] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);

  // ---- Excel multi-sheet state ----
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [selectedSheet, setSelectedSheet] = useState("");

  // ---- derived: is this an Excel file? ----
  const isExcel = useMemo(() => {
    if (!file) return false;
    const lower = file.name.toLowerCase();
    return (
      lower.endsWith(".xlsx") ||
      lower.endsWith(".xls") ||
      file.type === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
      file.type === "application/vnd.ms-excel"
    );
  }, [file]);

  // ---- preview state ----
  const [previewHeaders, setPreviewHeaders] = useState<string[]>([]);
  const [previewRows, setPreviewRows] = useState<PreviewRow[]>([]);
  const [previewTotalRows, setPreviewTotalRows] = useState<number | null>(null);
  const [qualityProfile, setQualityProfile] = useState<UploadQualityProfile | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [previewing, setPreviewing] = useState(false);

  // ---- submit state ----
  const [submitting, setSubmitting] = useState(false);
  const [submitStage, setSubmitStage] = useState<UploadSubmitStage>("idle");
  const [uploadAutoPromote, setUploadAutoPromote] = useState(true);
  const [error, setError] = useState("");

  // ---- load Excel workbook for sheet picker + preview ----
  const loadExcelMeta = useCallback(async (f: File, loadId: number) => {
    setPreviewing(true);
    try {
      const XLSX = await import("xlsx");
      const buffer = await f.arrayBuffer();
      if (fileLoadIdRef.current !== loadId) return;

      const isPartial = f.size > MAX_FULL_EXCEL_PREVIEW_BYTES;
      const wb = XLSX.read(buffer, {
        type: "array",
        ...(isPartial ? { sheetRows: 20 } : {}),
      });
      if (fileLoadIdRef.current !== loadId) return;

      excelXlsxRef.current = XLSX;
      excelWorkbookRef.current = wb;
      excelPartialRef.current = isPartial;

      const sheets = wb.SheetNames ?? [];
      const firstSheet = sheets[0] ?? "";
      setSheetNames(sheets);
      setSelectedSheet(firstSheet);

      if (firstSheet) {
        const preview = extractExcelPreview(XLSX, wb, firstSheet, isPartial);
        setPreviewHeaders(preview.headers);
        setPreviewRows(preview.rows);
        setPreviewTotalRows(preview.totalRows);
        setQualityProfile(preview.qualityProfile);
        setShowPreview(true);
      }
    } catch {
      if (fileLoadIdRef.current !== loadId) return;
      // Preview failure is non-blocking; server still parses the uploaded workbook.
      setSheetNames([]);
      setSelectedSheet("");
      setPreviewHeaders([]);
      setPreviewRows([]);
      setPreviewTotalRows(null);
      setQualityProfile(null);
      setShowPreview(false);
    } finally {
      if (fileLoadIdRef.current === loadId) {
        setPreviewing(false);
      }
    }
  }, []);

  // ---- load CSV preview + data quality profile automatically on selection ----
  const loadCsvMeta = useCallback(async (f: File, loadId: number) => {
    setPreviewing(true);
    try {
      const Papa = (await import("papaparse")).default;
      const isLarge = f.size > MAX_FULL_EXCEL_PREVIEW_BYTES;
      const text = isLarge ? await f.slice(0, 2 * 1024 * 1024).text() : await f.text();
      if (fileLoadIdRef.current !== loadId) return;

      const parsed = Papa.parse<PreviewRow>(text, {
        header: true,
        skipEmptyLines: true,
        ...(isLarge ? { preview: 500 } : {}),
      });
      if (fileLoadIdRef.current !== loadId) return;

      const headers = parsed.meta.fields ?? [];
      const rows = parsed.data.slice(0, 5);
      setPreviewHeaders(headers);
      setPreviewRows(rows);
      setPreviewTotalRows(isLarge ? null : parsed.data.length);
      setQualityProfile(
        headers.length > 0 && parsed.data.length > 0
          ? computeUploadQualityProfile(headers, parsed.data)
          : null
      );
      setShowPreview(true);
    } catch {
      if (fileLoadIdRef.current !== loadId) return;
      setQualityProfile(null);
    } finally {
      if (fileLoadIdRef.current === loadId) {
        setPreviewing(false);
      }
    }
  }, []);

  // ---- file selection ----

  const processFile = useCallback(
    (f: File) => {
      const lower = f.name.toLowerCase();
      const isExcelFile =
        lower.endsWith(".xlsx") ||
        lower.endsWith(".xls") ||
        f.type === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
        f.type === "application/vnd.ms-excel";
      const isCsvFile = lower.endsWith(".csv") || f.type === "text/csv";

      if (!isCsvFile && !isExcelFile) {
        setError("Hanya file CSV dan Excel (.xlsx, .xls) yang didukung.");
        return;
      }

      const nextLoadId = ++fileLoadIdRef.current;
      excelWorkbookRef.current = null;
      excelPartialRef.current = false;

      setError("");
      setFile(f);
      setName((prev) => prev || f.name.replace(/\.(csv|xlsx|xls)$/i, ""));
      setSheetNames([]);
      setSelectedSheet("");
      setPreviewHeaders([]);
      setPreviewRows([]);
      setPreviewTotalRows(null);
      setQualityProfile(null);
      setShowPreview(false);

      if (isExcelFile) {
        void loadExcelMeta(f, nextLoadId);
      } else if (isCsvFile) {
        void loadCsvMeta(f, nextLoadId);
      }
    },
    [loadExcelMeta, loadCsvMeta]
  );

  const handleSheetChange = useCallback((nextSheet: string) => {
    setSelectedSheet(nextSheet);
    const wb = excelWorkbookRef.current;
    const XLSX = excelXlsxRef.current;
    if (!wb || !XLSX || !nextSheet) return;
    const preview = extractExcelPreview(XLSX, wb, nextSheet, excelPartialRef.current);
    setPreviewHeaders(preview.headers);
    setPreviewRows(preview.rows);
    setPreviewTotalRows(preview.totalRows);
    setQualityProfile(preview.qualityProfile);
    setShowPreview(true);
  }, []);

  // ---- drag & drop ----
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(false);

    const dropped = e.dataTransfer.files?.[0];
    if (dropped) processFile(dropped);
  };

  // ---- file input ----
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (selected) processFile(selected);
    // Reset so re-selecting the same file triggers onChange
    e.target.value = "";
  };

  // ---- preview (papaparse for CSV, sheet preview for Excel) ----
  const handlePreview = async () => {
    if (!file) return;
    setPreviewing(true);
    setError("");

    if (isExcel) {
      const wb = excelWorkbookRef.current;
      const XLSX = excelXlsxRef.current;
      if (wb && XLSX && selectedSheet) {
        const preview = extractExcelPreview(XLSX, wb, selectedSheet, excelPartialRef.current);
        setPreviewHeaders(preview.headers);
        setPreviewRows(preview.rows);
        setPreviewTotalRows(preview.totalRows);
        setQualityProfile(preview.qualityProfile);
        setShowPreview(true);
        setPreviewing(false);
        return;
      }
      await loadExcelMeta(file, ++fileLoadIdRef.current);
      return;
    }

    await loadCsvMeta(file, ++fileLoadIdRef.current);
  };

  // ---- upload (optionally followed immediately by auto-dashboard in one click) ----
  const runUpload = async (autoDashboard: boolean) => {
    if (!file || !name.trim() || submitting) return;

    setSubmitting(true);
    setSubmitStage("uploading");
    setError("");

    try {
      const formData = new FormData();

      // Ensure correct MIME type for Excel files (browsers can misdetect)
      let uploadFile = file;
      if (isExcel) {
        const mimeType = file.name.toLowerCase().endsWith(".xls")
          ? "application/vnd.ms-excel"
          : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
        uploadFile = new File([file], file.name, { type: mimeType });
      }
      formData.append("file", uploadFile);
      formData.append("name", name.trim());
      formData.append("autoPromoteToSilver", String(uploadAutoPromote));
      formData.append("promoteMode", "clean_and_split");
      if (isExcel && selectedSheet) {
        formData.append("sheetName", selectedSheet);
      }

      const res = await authFetch("/api/sources", {
        method: "POST",
        body: formData,
        // Do NOT set Content-Type — browser sets it with boundary
      });

      if (res.status === 401) {
        router.push("/login");
        return;
      }

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Upload failed (${res.status})`);

      if (data.status === "ERROR") {
        throw new Error("Isi file tidak bisa dibaca. Pastikan baris pertama berisi nama kolom, lalu unggah lagi.");
      }

      const imported: ImportedSource = {
        id: data.id,
        name: data.name,
        rows: data.rowsCount ?? 0,
        columns: data.columnsCount ?? 0,
        bronzeTable: data.bronzeTable,
        rejectedRows: data.rejectedRows,
        cleaning: toCleaningSummary(data.silverPromotion),
        cleaningRequested: uploadAutoPromote,
      };
      if (imported.cleaning) {
        setSubmitStage("analyzing");
        imported.analysis = await analyzeCleanedData(imported.cleaning, imported.name);
      }

      if (!autoDashboard) {
        onImported(imported);
        setSubmitting(false);
        setSubmitStage("idle");
        return;
      }

      const dataSource = chartDataSource(imported);

      if (!dataSource) {
        onImported(imported);
        setSubmitting(false);
        setSubmitStage("idle");
        return;
      }

      setSubmitStage("creating_dashboard");
      try {
        const dashRes = await authFetch("/api/dashboards/auto", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ dataSource, name: imported.name }),
        });
        const dashData = await dashRes.json();
        if (dashRes.ok && dashData?.id) {
          router.push(`/dashboards/${dashData.id}`);
          return;
        }
      } catch {
        // Fall through to SuccessScreen so the user keeps their uploaded & cleaned data
      }

      onImported(imported);
      setSubmitting(false);
      setSubmitStage("idle");
    } catch (err: any) {
      setError(err.message || "Terjadi kesalahan saat mengunggah.");
      setSubmitting(false);
      setSubmitStage("idle");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await runUpload(false);
  };

  const handleQuickDashboard = async () => {
    await runUpload(true);
  };

  // ---- remove file ----
  const clearFile = () => {
    fileLoadIdRef.current += 1;
    excelWorkbookRef.current = null;
    excelPartialRef.current = false;
    setFile(null);
    setSheetNames([]);
    setSelectedSheet("");
    setPreviewHeaders([]);
    setPreviewRows([]);
    setPreviewTotalRows(null);
    setQualityProfile(null);
    setShowPreview(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  return {
    name,
    setName,
    file,
    dragOver,
    sheetNames,
    selectedSheet,
    previewHeaders,
    previewRows,
    previewTotalRows,
    qualityProfile,
    showPreview,
    previewing,
    submitting,
    submitStage,
    uploadAutoPromote,
    setUploadAutoPromote,
    error,
    fileInputRef,
    isExcel,
    handleDragOver,
    handleDragLeave,
    handleDrop,
    handleFileChange,
    handleSheetChange,
    handlePreview,
    handleSubmit,
    handleQuickDashboard,
    clearFile,
  };
}
