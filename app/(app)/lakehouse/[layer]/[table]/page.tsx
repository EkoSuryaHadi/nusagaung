"use client";

import { useRouter, useParams } from "next/navigation";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Database,
  Layers,
  RefreshCw,
  Table2,
  Rows3,
  HardDrive,
  Calendar,
  Clock,
  ExternalLink,
  BarChart3,
} from "lucide-react";
import { authFetch } from "@/lib/auth-client";
import { MEDALLION_BADGE_STYLES } from "@/lib/antd-theme";
import {
  Table,
  TableHeader,
  TableBody,
  TableHead,
  TableRow,
  TableCell,
} from "@/components/ui/table";
import CanMutate from "@/components/CanMutate";

// ── Types ──────────────────────────────────────────────────────────────────

interface TableData {
  table: {
    tableName: string;
    displayName: string;
    description: string | null;
    layer: string;
    rowsCount: number;
    sizeBytes: number;
  };
  columns: string[];
  rows: Record<string, unknown>[];
  totalRows: number;
}

interface ColumnDef {
  name: string;
  type: string;
}

interface SchemaData {
  tableName: string;
  displayName: string;
  description: string | null;
  layer: string;
  columns: ColumnDef[];
  rowsCount: number;
  sizeBytes: number;
  createdAt: string;
  updatedAt: string;
}

// ── Helpers ────────────────────────────────────────────────────────────────

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  const size = (bytes / Math.pow(1024, i)).toFixed(i > 0 ? 1 : 0);
  return `${size} ${units[i]}`;
}

function formatNumber(n: number): string {
  return n.toLocaleString("id-ID");
}

function formatDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("id-ID", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function getTierBadgeStyle(layer: string) {
  switch (layer.toUpperCase()) {
    case "GOLD":
      return MEDALLION_BADGE_STYLES.GOLD;
    case "BRONZE":
      return MEDALLION_BADGE_STYLES.BRONZE;
    default:
      return MEDALLION_BADGE_STYLES.SILVER;
  }
}

// ── Page ───────────────────────────────────────────────────────────────────

export default function TableDetailPage() {
  const router = useRouter();
  const params = useParams<{ layer: string; table: string }>();
  const layer = params?.layer ?? "";
  const table = params?.table ?? "";

  const [tableData, setTableData] = useState<TableData | null>(null);
  const [schemaData, setSchemaData] = useState<SchemaData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // ── Auth check ──────────────────────────────────────────────────────────
  useEffect(() => {
    authFetch("/api/auth/session")
      .then((r) => r.json())
      .then((data) => {
        if (!data.session) {
          router.push("/login");
        }
      })
      .catch(() => router.push("/login"));
  }, [router]);

  // ── Fetch data ──────────────────────────────────────────────────────────
  useEffect(() => {
    if (!layer || !table) return;

    async function fetchData() {
      setLoading(true);
      setError("");
      try {
        const [dataRes, schemaRes] = await Promise.all([
          authFetch(`/api/lakehouse/${layer}/${table}`),
          authFetch(`/api/lakehouse/${layer}/${table}/schema`),
        ]);

        if (!dataRes.ok) {
          const errData = await dataRes.json().catch(() => ({}));
          throw new Error(errData.error || "Failed to load table data");
        }

        const data = await dataRes.json();
        setTableData(data);

        if (schemaRes.ok) {
          const schema = await schemaRes.json();
          setSchemaData(schema);
        }
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : "Kesalahan tidak diketahui");
      } finally {
        setLoading(false);
      }
    }

    fetchData();
  }, [layer, table]);

  // ── Loading State ───────────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="max-w-6xl mx-auto px-6 py-20 text-center">
        <RefreshCw className="w-8 h-8 animate-spin mx-auto mb-3" style={{ color: "#0D5C46" }} />
        <p style={{ color: "#6E685C" }}>Memuat tabel...</p>
      </div>
    );
  }

  // ── Error State ─────────────────────────────────────────────────────────
  if (error || !tableData) {
    return (
      <div className="max-w-6xl mx-auto px-6 py-20 text-center space-y-4">
        <div
          className="bg-white border rounded-xl max-w-md mx-auto p-8 space-y-4"
          style={{ borderColor: "#FECDCA" }}
        >
          <p className="text-lg font-medium" style={{ color: "#B42318", fontFamily: "var(--font-display)" }}>
            {error || "Tabel tidak ditemukan"}
          </p>
          <Link href="/lakehouse" className="btn btn-secondary inline-flex items-center gap-1.5 text-sm">
            <ArrowLeft className="w-4 h-4" /> Kembali ke Lakehouse
          </Link>
        </div>
      </div>
    );
  }

  const { table: meta, columns, rows, totalRows } = tableData;
  const tierStyle = getTierBadgeStyle(meta.layer);

  return (
    <div className="max-w-6xl mx-auto px-6 py-8 space-y-7">
      {/* Breadcrumb & Back */}
      <div className="flex items-center gap-3 text-sm">
        <Link
          href="/lakehouse"
          className="inline-flex items-center gap-1.5 transition-colors hover:underline"
          style={{ color: "#6E685C" }}
        >
          <ArrowLeft className="w-4 h-4" /> Lakehouse
        </Link>
        <span style={{ color: "#C7BFA9" }}>/</span>
        <span
          className="text-xs font-semibold px-2.5 py-0.5 rounded-full uppercase"
          style={{
            background: tierStyle.bg,
            color: tierStyle.text,
            border: `1px solid ${tierStyle.border}`,
          }}
        >
          {meta.layer}
        </span>
        <span style={{ color: "#C7BFA9" }}>/</span>
        <span className="font-medium truncate" style={{ color: "#1C1B18" }}>
          {meta.displayName}
        </span>
      </div>

      {/* Header Card */}
      <div className="bg-white border border-[#EAE5DA] rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div
              className="p-2.5 rounded-lg shrink-0"
              style={{
                background: tierStyle.bg,
                border: `1px solid ${tierStyle.border}`,
                color: tierStyle.text,
              }}
            >
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h1
                style={{
                  fontFamily: "var(--font-display)",
                  fontSize: "clamp(22px, 2.5vw, 28px)",
                  fontWeight: 500,
                  color: "#1C1B18",
                  margin: 0,
                  lineHeight: 1.2,
                }}
              >
                {meta.displayName}
              </h1>
              <p
                className="text-xs mt-1 mb-0"
                style={{ color: "#6E685C", fontFamily: "var(--font-mono)" }}
              >
                {meta.tableName}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Context-aware flow button */}
            {meta.layer.toUpperCase() === "BRONZE" && (
              <CanMutate><Link
                href={`/pipelines/new?sourceTable=${meta.tableName}&sourceLayer=BRONZE&targetLayer=SILVER`}
                className="btn btn-primary"
              >
                <Layers className="w-4 h-4" />
                Proses ke Silver
              </Link></CanMutate>
            )}
            {meta.layer.toUpperCase() === "SILVER" && (
              <CanMutate><Link
                href={`/pipelines/new?sourceTable=${meta.tableName}&sourceLayer=SILVER&targetLayer=GOLD`}
                className="btn btn-primary"
              >
                <Layers className="w-4 h-4" />
                Proses ke Gold
              </Link></CanMutate>
            )}
            {/* Custom pipeline (all layers) */}
            <CanMutate><Link
              href={`/pipelines/new?sourceTable=${meta.tableName}&sourceLayer=${meta.layer.toUpperCase()}`}
              className="btn btn-secondary"
            >
              <Layers className="w-4 h-4" />
              Pipeline Kustom
            </Link></CanMutate>
            <CanMutate><Link
              href={`/dashboards/new?table=${meta.tableName}&layer=${meta.layer}`}
              className="btn btn-secondary"
              style={{
                background: "#FCF5E3",
                borderColor: "#EAD096",
                color: "#8F5B14",
              }}
            >
              <BarChart3 className="w-4 h-4" />
              Buat Dashboard
            </Link></CanMutate>
          </div>
        </div>

        {meta.description && (
          <p className="text-sm m-0" style={{ color: "#57534A" }}>
            {meta.description}
          </p>
        )}

        {/* Stats Row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
          <div className="p-3.5 rounded-lg border border-[#EAE5DA]" style={{ background: "#FAF8F5" }}>
            <p className="text-xs mb-1 font-medium" style={{ color: "#6E685C" }}>
              Total Baris
            </p>
            <div className="flex items-center gap-2">
              <Rows3 className="w-4 h-4" style={{ color: "#0D5C46" }} />
              <span
                className="text-lg font-semibold"
                style={{ color: "#1C1B18", fontFamily: "var(--font-mono)" }}
              >
                {formatNumber(totalRows)}
              </span>
            </div>
          </div>

          <div className="p-3.5 rounded-lg border border-[#EAE5DA]" style={{ background: "#FAF8F5" }}>
            <p className="text-xs mb-1 font-medium" style={{ color: "#6E685C" }}>
              Kolom
            </p>
            <div className="flex items-center gap-2">
              <Table2 className="w-4 h-4" style={{ color: "#0D5C46" }} />
              <span
                className="text-lg font-semibold"
                style={{ color: "#1C1B18", fontFamily: "var(--font-mono)" }}
              >
                {columns.length}
              </span>
            </div>
          </div>

          <div className="p-3.5 rounded-lg border border-[#EAE5DA]" style={{ background: "#FAF8F5" }}>
            <p className="text-xs mb-1 font-medium" style={{ color: "#6E685C" }}>
              Ukuran
            </p>
            <div className="flex items-center gap-2">
              <HardDrive className="w-4 h-4" style={{ color: "#8F5B14" }} />
              <span className="text-lg font-semibold" style={{ color: "#1C1B18" }}>
                {formatBytes(meta.sizeBytes)}
              </span>
            </div>
          </div>

          <div className="p-3.5 rounded-lg border border-[#EAE5DA]" style={{ background: "#FAF8F5" }}>
            <p className="text-xs mb-1.5 font-medium" style={{ color: "#6E685C" }}>
              Layer
            </p>
            <span
              className="inline-block text-xs font-semibold px-2.5 py-0.5 rounded-full"
              style={{
                background: tierStyle.bg,
                color: tierStyle.text,
                border: `1px solid ${tierStyle.border}`,
              }}
            >
              {tierStyle.label}
            </span>
          </div>
        </div>
      </div>

      {/* Schema Section */}
      {schemaData && schemaData.columns.length > 0 && (
        <div className="bg-white border border-[#EAE5DA] rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2
              style={{
                fontFamily: "var(--font-display)",
                fontSize: 20,
                fontWeight: 500,
                color: "#1C1B18",
                margin: 0,
              }}
            >
              Skema
            </h2>
            <div className="flex items-center gap-4 text-xs" style={{ color: "#6E685C" }}>
              <span className="flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5" />
                Dibuat: {formatDate(schemaData.createdAt)}
              </span>
              <span className="flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" />
                Diperbarui: {formatDate(schemaData.updatedAt)}
              </span>
            </div>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nama Kolom</TableHead>
                <TableHead>Tipe</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {schemaData.columns.map((col, i) => (
                <TableRow key={i}>
                  <TableCell
                    className="text-sm font-medium"
                    style={{ fontFamily: "var(--font-mono)", color: "#1C1B18" }}
                  >
                    {col.name}
                  </TableCell>
                  <TableCell
                    className="text-xs"
                    style={{ fontFamily: "var(--font-mono)", color: "#0D5C46" }}
                  >
                    {col.type}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {/* Data Table */}
      <div className="bg-white border border-[#EAE5DA] rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2
            style={{
              fontFamily: "var(--font-display)",
              fontSize: 20,
              fontWeight: 500,
              color: "#1C1B18",
              margin: 0,
            }}
          >
            Data
          </h2>
          <p className="text-xs m-0" style={{ color: "#6E685C" }}>
            Menampilkan {rows.length} of {formatNumber(totalRows)} baris
          </p>
        </div>

        {columns.length > 0 && rows.length > 0 ? (
          <div className="overflow-x-auto">
            <div className="inline-block min-w-full align-middle">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-12" style={{ color: "#6E685C" }}>
                      #
                    </TableHead>
                    {columns.map((col) => (
                      <TableHead key={col} className="whitespace-nowrap">
                        {col}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row, i) => (
                    <TableRow key={i}>
                      <TableCell
                        className="text-xs"
                        style={{ color: "#6E685C", fontFamily: "var(--font-mono)" }}
                      >
                        {i + 1}
                      </TableCell>
                      {columns.map((col) => (
                        <TableCell
                          key={col}
                          className="whitespace-nowrap max-w-[300px] truncate"
                          title={row[col] === null ? "null" : String(row[col])}
                        >
                          {row[col] === null ? (
                            <span className="italic" style={{ color: "#6E685C" }}>
                              null
                            </span>
                          ) : (
                            String(row[col])
                          )}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        ) : (
          <div
            className="text-center py-12 rounded-xl border border-[#EAE5DA]"
            style={{ background: "#FAF8F5" }}
          >
            <Table2 className="w-10 h-10 mx-auto mb-3" style={{ color: "#6E685C" }} />
            <p className="font-medium m-0" style={{ color: "#1C1B18" }}>
              No data available
            </p>
            <p className="text-xs mt-1 mb-4" style={{ color: "#6E685C" }}>
              Jalankan pipeline untuk mengisi tabel ini
            </p>
            <CanMutate><Link
              href={`/pipelines/new?sourceTable=${meta.tableName}&sourceLayer=${meta.layer.toUpperCase()}`}
              className="btn btn-primary inline-flex items-center gap-1.5 text-sm"
            >
              <Layers className="w-3.5 h-3.5" />
              Buat Pipeline
            </Link></CanMutate>
          </div>
        )}
      </div>

      {/* Quick Actions */}
      <div className="flex items-center gap-3">
        <Link href="/lakehouse" className="btn btn-secondary">
          <ArrowLeft className="w-4 h-4" />
          Kembali ke Penjelajah
        </Link>
        <CanMutate><Link
          href={`/pipelines/new?sourceTable=${meta.tableName}&sourceLayer=${meta.layer.toUpperCase()}`}
          className="btn btn-primary"
        >
          <ExternalLink className="w-4 h-4" />
          Pipeline Baru
        </Link></CanMutate>
      </div>
    </div>
  );
}
