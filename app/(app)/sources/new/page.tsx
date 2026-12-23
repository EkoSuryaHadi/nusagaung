"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Upload, Globe, Server } from "lucide-react";
import { getStoredAuth } from "@/lib/auth-client";
import { useDraft } from "@/hooks/useDraft";
import DraftBanner from "@/components/DraftBanner";
import DatabaseForm from "./_components/DatabaseForm";
import FileUploadForm from "./_components/FileUploadForm";
import SheetsForm from "./_components/SheetsForm";
import SuccessScreen from "./_components/SuccessScreen";
import type { ConnectorTab, ImportedSource } from "./_components/types";
import { INITIAL_DB_CONFIG, useDbImport } from "./_components/useDbImport";
import { useFileUpload } from "./_components/useFileUpload";
import { useSheetsImport } from "./_components/useSheetsImport";

const INITIAL_FIELDS = {
  activeTab: "file" as ConnectorTab,
  name: "",
  uploadAutoPromote: true,
  sheetsUrl: "",
  sheetsName: "",
  db: dbDraftFields(INITIAL_DB_CONFIG),
  dbSourceName: "",
  dbImportLimit: 10000,
  dbAutoPromote: true,
};

/** The database password is deliberately left out: drafts live in localStorage. */
function dbDraftFields({ type, host, port, database, user, ssl }: typeof INITIAL_DB_CONFIG) {
  return { type, host, port, database, user, ssl };
}

export default function NewSourcePage() {
  // Remounting is the reset: every connector and the draft start from scratch.
  const [attempt, setAttempt] = useState(0);
  return <SourceWizard key={attempt} onReset={() => setAttempt((n) => n + 1)} />;
}

function SourceWizard({ onReset }: { onReset: () => void }) {
  const [activeTab, setActiveTab] = useState<ConnectorTab>("file");
  const [success, setSuccess] = useState<ImportedSource | null>(null);
  const [draftKey] = useState(() => {
    const userId = getStoredAuth()?.session.userId ?? getStoredAuth()?.session.id;
    return userId ? `gaung_draft_source_${userId}` : null;
  });

  const onImported = (source: ImportedSource) => {
    draft.clear();
    setSuccess(source);
  };
  const upload = useFileUpload(onImported);
  const sheets = useSheetsImport(onImported);
  const database = useDbImport(onImported);

  // A chosen file cannot be stored, so only the typed fields are kept.
  const fields: typeof INITIAL_FIELDS = {
    activeTab,
    name: upload.name,
    uploadAutoPromote: upload.uploadAutoPromote,
    sheetsUrl: sheets.sheetsUrl,
    sheetsName: sheets.sheetsName,
    db: dbDraftFields(database.dbConfig),
    dbSourceName: database.dbSourceName,
    dbImportLimit: database.dbImportLimit,
    dbAutoPromote: database.dbAutoPromote,
  };
  const draft = useDraft({
    key: draftKey,
    value: fields,
    // Looking at another tab is not work worth keeping.
    dirty: JSON.stringify({ ...fields, activeTab: "file" }) !== JSON.stringify(INITIAL_FIELDS),
  });

  const restoreDraft = () => {
    const d = draft.restore();
    if (!d) return;
    setActiveTab(d.activeTab);
    upload.setName(d.name);
    upload.setUploadAutoPromote(d.uploadAutoPromote);
    sheets.setSheetsUrl(d.sheetsUrl);
    sheets.setSheetsName(d.sheetsName);
    database.setDbConfig({ ...d.db, password: "" });
    database.setDbSourceName(d.dbSourceName);
    database.setDbImportLimit(d.dbImportLimit);
    database.setDbAutoPromote(d.dbAutoPromote);
  };

  return (
    <div className="max-w-3xl mx-auto px-6 py-8 page-enter" style={{ fontFamily: "var(--font-body)" }}>
      {/* ── Back link ── */}
      <Link
        href="/sources"
        className="btn btn-ghost mb-6"
        style={{ padding: "6px 14px", fontSize: "13px" }}
      >
        <ArrowLeft size={16} style={{ color: "var(--text-secondary)" }} />
        <span style={{ color: "var(--text-secondary)" }}>Kembali ke Sumber Data</span>
      </Link>

      {/* ── Page header ── */}
      <div className="mb-8" style={{ textAlign: "center" }}>
        <h1
          style={{
            fontFamily: "var(--font-display)",
            fontSize: "clamp(26px, 3.5vw, 34px)",
            fontWeight: 500,
            color: "var(--text-primary)",
            lineHeight: 1.2,
            margin: 0,
          }}
        >
          Hubungkan Sumber Data
        </h1>
        <p style={{ color: "var(--text-secondary)", fontSize: "14px", marginTop: "8px", marginBottom: 0 }}>
          Upload file lokal, sambungkan Google Sheets, atau tarik tabel dari PostgreSQL ke Bronze Lakehouse.
        </p>
      </div>

      {draft.pending && (
        <DraftBanner
          savedAt={draft.pending.savedAt}
          onRestore={restoreDraft}
          onDiscard={draft.discard}
          className="mb-6 rounded-lg border"
          note="File dan password database tidak ikut tersimpan."
        />
      )}

      {success ? (
        <SuccessScreen success={success} onReset={onReset} />
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
          {/* ── Connector Type Tabs ── */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr 1fr",
              gap: "8px",
              padding: "6px",
              background: "var(--bg-sidebar)",
              borderRadius: "var(--radius-lg)",
              border: "1px solid var(--border-subtle)",
            }}
          >
            <button
              type="button"
              onClick={() => setActiveTab("file")}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "8px",
                padding: "10px 14px",
                borderRadius: "var(--radius-md)",
                fontSize: "13px",
                fontWeight: 600,
                cursor: "pointer",
                border: activeTab === "file" ? "1px solid var(--emerald-border)" : "1px solid transparent",
                transition: "all 0.2s ease",
                background: activeTab === "file" ? "#FFFFFF" : "transparent",
                color: activeTab === "file" ? "var(--emerald-700)" : "var(--text-secondary)",
                boxShadow: activeTab === "file" ? "0 1px 2px rgba(28,27,24,0.06)" : "none",
              }}
            >
              <Upload size={16} />
              Unggah File
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("sheets")}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "8px",
                padding: "10px 14px",
                borderRadius: "var(--radius-md)",
                fontSize: "13px",
                fontWeight: 600,
                cursor: "pointer",
                border: activeTab === "sheets" ? "1px solid var(--emerald-border)" : "1px solid transparent",
                transition: "all 0.2s ease",
                background: activeTab === "sheets" ? "#FFFFFF" : "transparent",
                color: activeTab === "sheets" ? "var(--emerald-700)" : "var(--text-secondary)",
                boxShadow: activeTab === "sheets" ? "0 1px 2px rgba(28,27,24,0.06)" : "none",
              }}
            >
              <Globe size={16} />
              Google Sheets
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("database")}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "8px",
                padding: "10px 14px",
                borderRadius: "var(--radius-md)",
                fontSize: "13px",
                fontWeight: 600,
                cursor: "pointer",
                border: activeTab === "database" ? "1px solid var(--emerald-border)" : "1px solid transparent",
                transition: "all 0.2s ease",
                background: activeTab === "database" ? "#FFFFFF" : "transparent",
                color: activeTab === "database" ? "var(--emerald-700)" : "var(--text-secondary)",
                boxShadow: activeTab === "database" ? "0 1px 2px rgba(28,27,24,0.06)" : "none",
              }}
            >
              <Server size={16} />
              Database Eksternal
            </button>
          </div>

          {activeTab === "file" && <FileUploadForm state={upload} />}
          {activeTab === "sheets" && <SheetsForm state={sheets} />}
          {activeTab === "database" && <DatabaseForm state={database} />}
        </div>
      )}
    </div>
  );
}
