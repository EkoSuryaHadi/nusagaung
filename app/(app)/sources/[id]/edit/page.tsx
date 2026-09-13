"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Save, FileSpreadsheet, Upload, X, Loader2, AlertCircle, CheckCircle2 } from "lucide-react";
import { authFetch } from "@/lib/auth-client";

interface DataSource {
  id: number;
  name: string;
  type: string;
  status: string;
  fileName: string | null;
  fileSize: number | null;
  rowsCount: number | null;
  columnsCount: number | null;
  createdAt: string;
}

export default function EditSourcePage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);

  // Form states
  const [name, setName] = useState("");
  const [status, setStatus] = useState("ACTIVE");
  const [source, setSource] = useState<DataSource | null>(null);

  // File replacement state
  const [file, setFile] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);

  useEffect(() => {
    async function loadSource() {
      try {
        const res = await authFetch(`/api/sources/${params.id}`);
        if (res.status === 401) {
          router.push("/login");
          return;
        }
        if (!res.ok) throw new Error(`Failed to load source (${res.status})`);
        const data = await res.json();
        setSource(data);
        setName(data.name || "");
        setStatus(data.status || "ACTIVE");
      } catch (err: any) {
        setError(err.message || "Failed to load data source");
      } finally {
        setLoading(false);
      }
    }
    loadSource();
  }, [params.id, router]);

  const processFile = useCallback((f: File) => {
    const lower = f.name.toLowerCase();
    const isExcelFile =
      lower.endsWith(".xlsx") ||
      lower.endsWith(".xls") ||
      f.type === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
      f.type === "application/vnd.ms-excel";
    const isCsvFile = lower.endsWith(".csv") || f.type === "text/csv";

    if (!isCsvFile && !isExcelFile) {
      setError("Only CSV and Excel (.xlsx, .xls) files are supported.");
      return;
    }

    setError("");
    setFile(f);
  }, []);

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

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (selected) processFile(selected);
    e.target.value = "";
  };

  const clearFile = () => {
    setFile(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    setSaving(true);
    setError("");
    setSuccess(false);

    try {
      let res: Response;

      if (file) {
        const formData = new FormData();
        formData.append("name", name.trim());
        formData.append("status", status);
        formData.append("file", file);

        res = await authFetch(`/api/sources/${params.id}`, {
          method: "PUT",
          body: formData,
        });
      } else {
        res = await authFetch(`/api/sources/${params.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: name.trim(), status }),
        });
      }

      if (res.status === 401) {
        router.push("/login");
        return;
      }

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Update failed (${res.status})`);

      setSuccess(true);
      setTimeout(() => {
        router.push(`/sources/${params.id}`);
      }, 1200);
    } catch (err: any) {
      setError(err.message || "Failed to update source");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div style={{ maxWidth: 720, margin: "0 auto", padding: "40px 24px" }}>
        <div className="skeleton" style={{ width: 120, height: 16, marginBottom: 24 }} />
        <div className="skeleton" style={{ width: 280, height: 32, marginBottom: 12 }} />
        <div className="skeleton" style={{ width: 400, height: 16, marginBottom: 32 }} />
        <div className="card" style={{ padding: 32, display: "flex", flexDirection: "column", gap: 20 }}>
          <div className="skeleton" style={{ width: "100%", height: 44 }} />
          <div className="skeleton" style={{ width: "100%", height: 44 }} />
          <div className="skeleton" style={{ width: "100%", height: 120 }} />
        </div>
      </div>
    );
  }

  if (!source && error) {
    return (
      <div style={{ minHeight: "80vh", display: "flex", alignItems: "center", justifyContent: "center", padding: "0 24px" }}>
        <div className="card" style={{ maxWidth: 420, width: "100%", padding: "40px 32px", textAlign: "center" }}>
          <AlertCircle size={40} style={{ color: "var(--clay-400)", marginBottom: 16 }} />
          <p style={{ color: "var(--text-primary)", fontSize: 16, marginBottom: 8 }}>{error}</p>
          <Link href="/sources" className="btn btn-secondary" style={{ marginTop: 12 }}>
            <ArrowLeft size={15} />
            Back to Sources
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="page-enter" style={{ maxWidth: 720, margin: "0 auto", padding: "40px 24px", fontFamily: "var(--font-body)" }}>
      {/* Back button */}
      <Link
        href={`/sources/${params.id}`}
        className="btn btn-ghost"
        style={{ padding: "6px 14px", fontSize: "13px", marginBottom: 24 }}
      >
        <ArrowLeft size={16} style={{ color: "var(--text-secondary)" }} />
        <span style={{ color: "var(--text-secondary)" }}>Back to Source Details</span>
      </Link>

      {/* Header */}
      <div style={{ marginBottom: 32 }}>
        <h1
          style={{
            fontFamily: "var(--font-display)",
            fontSize: "32px",
            fontWeight: 400,
            fontStyle: "italic",
            color: "var(--gold-400)",
            lineHeight: 1.25,
            margin: 0,
          }}
        >
          Edit Data Source
        </h1>
        <p style={{ color: "var(--text-muted)", fontSize: "14px", marginTop: "6px", margin: 0 }}>
          Update parameters or re-upload data file for <strong style={{ color: "var(--text-primary)" }}>{source?.name}</strong>.
        </p>
      </div>

      {/* Status messages */}
      {error && (
        <div
          style={{
            padding: "14px 18px",
            borderRadius: "var(--radius-md)",
            background: "rgba(184, 92, 58, 0.08)",
            border: "1px solid var(--clay-dim)",
            color: "var(--clay-400)",
            fontSize: 13,
            marginBottom: 24,
            display: "flex",
            alignItems: "center",
            gap: 10,
          }}
        >
          <AlertCircle size={18} style={{ flexShrink: 0 }} />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div
          style={{
            padding: "14px 18px",
            borderRadius: "var(--radius-md)",
            background: "rgba(94, 178, 127, 0.08)",
            border: "1px solid rgba(94, 178, 127, 0.25)",
            color: "var(--sage-400)",
            fontSize: 13,
            marginBottom: 24,
            display: "flex",
            alignItems: "center",
            gap: 10,
          }}
        >
          <CheckCircle2 size={18} style={{ flexShrink: 0 }} />
          <span>Changes saved successfully! Redirecting...</span>
        </div>
      )}

      {/* Main form */}
      <form onSubmit={handleSubmit} className="card" style={{ padding: "32px", display: "flex", flexDirection: "column", gap: "24px" }}>
        {/* Source Name */}
        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          <label htmlFor="source-name" style={{ fontSize: "13px", fontWeight: 500, color: "var(--text-secondary)" }}>
            Source Name
          </label>
          <input
            id="source-name"
            type="text"
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Sales Q4 2025"
            required
          />
        </div>

        {/* Status Dropdown */}
        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          <label htmlFor="source-status" style={{ fontSize: "13px", fontWeight: 500, color: "var(--text-secondary)" }}>
            Status
          </label>
          <select
            id="source-status"
            className="input"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            style={{ appearance: "auto" }}
          >
            <option value="ACTIVE">ACTIVE</option>
            <option value="INACTIVE">INACTIVE</option>
            <option value="ARCHIVED">ARCHIVED</option>
          </select>
        </div>

        {/* Current File Info */}
        <div style={{ padding: "14px 16px", borderRadius: "var(--radius-md)", background: "var(--bg-root)", border: "1px solid var(--border-subtle)" }}>
          <p style={{ fontSize: "11px", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.04em", color: "var(--text-muted)", marginBottom: 8 }}>
            Current File
          </p>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <FileSpreadsheet size={18} style={{ color: "var(--gold-400)" }} />
              <div>
                <span style={{ fontSize: 13, fontWeight: 500, color: "var(--text-primary)" }}>
                  {source?.fileName || "No file attached"}
                </span>
                <span style={{ fontSize: 12, color: "var(--text-muted)", marginLeft: 8 }}>
                  ({source?.type} · {source?.rowsCount?.toLocaleString() ?? 0} rows)
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Optional Re-upload File */}
        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          <label style={{ fontSize: "13px", fontWeight: 500, color: "var(--text-secondary)" }}>
            Replace File (Optional)
          </label>

          {!file ? (
            <div
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className="card-glow"
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: "12px",
                padding: "32px 20px",
                cursor: "pointer",
                borderStyle: "dashed",
                borderWidth: "2px",
                borderColor: dragOver ? "var(--gold-400)" : "var(--border-strong)",
                background: dragOver ? "rgba(212, 168, 83, 0.06)" : "var(--bg-root)",
                borderRadius: "var(--radius-md)",
                transition: "all 180ms ease",
              }}
            >
              <Upload size={24} style={{ color: "var(--gold-400)" }} />
              <div style={{ textAlign: "center" }}>
                <p style={{ fontSize: "13px", fontWeight: 500, color: "var(--text-primary)", margin: 0 }}>
                  Click or drag & drop to upload a new CSV or Excel file
                </p>
                <p style={{ fontSize: "11px", color: "var(--text-muted)", marginTop: "4px", margin: 0 }}>
                  Supports .csv, .xlsx, .xls
                </p>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.xlsx,.xls,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                onChange={handleFileChange}
                style={{ display: "none" }}
              />
            </div>
          ) : (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "12px 16px",
                borderRadius: "var(--radius-md)",
                background: "rgba(212, 168, 83, 0.08)",
                border: "1px solid rgba(212, 168, 83, 0.2)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <FileSpreadsheet size={18} style={{ color: "var(--gold-400)" }} />
                <div>
                  <p style={{ fontSize: 13, fontWeight: 500, color: "var(--text-primary)", margin: 0 }}>
                    {file.name} (New)
                  </p>
                  <p style={{ fontSize: 11, color: "var(--text-muted)", margin: 0 }}>
                    {(file.size / 1024).toFixed(1)} KB
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={clearFile}
                className="btn btn-ghost"
                style={{ padding: "4px" }}
                title="Remove replacement file"
              >
                <X size={16} style={{ color: "var(--text-muted)" }} />
              </button>
            </div>
          )}
        </div>

        {/* Buttons */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: "12px", marginTop: "12px", paddingTop: "20px", borderTop: "1px solid var(--border-subtle)" }}>
          <Link href={`/sources/${params.id}`} className="btn btn-secondary" style={{ padding: "10px 20px" }}>
            Cancel
          </Link>
          <button
            type="submit"
            disabled={saving}
            className="btn btn-primary"
            style={{ padding: "10px 24px", gap: 8 }}
          >
            {saving ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                Saving...
              </>
            ) : (
              <>
                <Save size={16} />
                Save Changes
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
