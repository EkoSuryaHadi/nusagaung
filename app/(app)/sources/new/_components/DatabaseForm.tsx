"use client";

import Link from "next/link";
import { Check, Loader2, Database, Server, RefreshCw, AlertCircle } from "lucide-react";
import type { useDbImport } from "./useDbImport";

export default function DatabaseForm({ state }: { state: ReturnType<typeof useDbImport> }) {
  const {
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
  } = state;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
      {/* Connection Card */}
      <div
        className="bg-white border border-[#EAE5DA] rounded-xl"
        style={{
          padding: "24px",
          display: "flex",
          flexDirection: "column",
          gap: "20px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          <div
            style={{
              width: "44px",
              height: "44px",
              borderRadius: "var(--radius-md)",
              background: "#FCF5E3",
              border: "1px solid #EAD096",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Server size={22} style={{ color: "#8F5B14" }} />
          </div>
          <div>
            <h3 style={{ margin: 0, fontSize: "16px", color: "#1C1B18", fontWeight: 600 }}>
              Konektor Remote Relational Database
            </h3>
            <p style={{ margin: "2px 0 0", fontSize: "12px", color: "#57534A" }}>
              Hubungkan PostgreSQL, MySQL/MariaDB, atau ClickHouse eksternal, lakukan introspeksi schema tabel, dan stream data ke Bronze.
            </p>
          </div>
        </div>

        {/* Engine Selector */}
        <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
          <label style={{ fontSize: "12px", fontWeight: 500, color: "#57534A" }}>
            Tipe Database Engine
          </label>
          <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
            {[
              { id: "postgresql", label: "PostgreSQL", defaultPort: 5432 },
              { id: "mysql", label: "MySQL / MariaDB", defaultPort: 3306 },
              { id: "clickhouse", label: "ClickHouse (HTTP)", defaultPort: 8123 },
            ].map((eng) => {
              const active =
                (dbConfig.type === "postgres" ? "postgresql" : dbConfig.type) === eng.id;
              return (
                <button
                  key={eng.id}
                  type="button"
                  onClick={() => {
                    setDbConfig({
                      ...dbConfig,
                      type: eng.id,
                      port: eng.defaultPort,
                    });
                    setDbTables([]);
                    setSelectedDbTable("");
                    setDbTestResult(null);
                  }}
                  style={{
                    padding: "8px 16px",
                    borderRadius: "8px",
                    fontSize: "13px",
                    fontWeight: 500,
                    cursor: "pointer",
                    border: active ? "1px solid #0D5C46" : "1px solid #DDD6C7",
                    background: active ? "#E6F2EE" : "#FFFFFF",
                    color: active ? "#0D5C46" : "#57534A",
                  }}
                >
                  {eng.label} (:{eng.defaultPort})
                </button>
              );
            })}
          </div>
        </div>

        {/* Connection Parameters Grid */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "16px" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <label style={{ fontSize: "12px", fontWeight: 500, color: "#57534A" }}>
              Host Database
            </label>
            <input aria-label="Host Database"
              type="text"
              placeholder="localhost atau db.company.com"
              value={dbConfig.host}
              onChange={(e) => setDbConfig({ ...dbConfig, host: e.target.value })}
              className="input"
            />
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <label style={{ fontSize: "12px", fontWeight: 500, color: "#57534A" }}>
              Port
            </label>
            <input aria-label="Port"
              type="number"
              placeholder="5432"
              value={dbConfig.port}
              onChange={(e) => setDbConfig({ ...dbConfig, port: parseInt(e.target.value) || 5432 })}
              className="input"
            />
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <label style={{ fontSize: "12px", fontWeight: 500, color: "#57534A" }}>
              Nama Database
            </label>
            <input aria-label="Nama Database"
              type="text"
              placeholder="misal: production_db"
              value={dbConfig.database}
              onChange={(e) => setDbConfig({ ...dbConfig, database: e.target.value })}
              className="input"
            />
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <label style={{ fontSize: "12px", fontWeight: 500, color: "#57534A" }}>
              Nama Pengguna
            </label>
            <input aria-label="Nama Pengguna"
              type="text"
              placeholder={
                dbConfig.type === "clickhouse"
                  ? "default atau analytics_user"
                  : dbConfig.type === "mysql"
                  ? "root atau readonly_user"
                  : "postgres atau read_only_user"
              }
              value={dbConfig.user}
              onChange={(e) => setDbConfig({ ...dbConfig, user: e.target.value })}
              className="input"
            />
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <label style={{ fontSize: "12px", fontWeight: 500, color: "#57534A" }}>
              Kata Sandi
            </label>
            <input aria-label="Kata Sandi"
              type="password"
              placeholder="••••••••"
              value={dbConfig.password}
              onChange={(e) => setDbConfig({ ...dbConfig, password: e.target.value })}
              className="input"
            />
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "10px", marginTop: "24px" }}>
            <input
              id="dbSsl"
              type="checkbox"
              checked={dbConfig.ssl}
              onChange={(e) => setDbConfig({ ...dbConfig, ssl: e.target.checked })}
              style={{ cursor: "pointer", accentColor: "#0D5C46" }}
            />
            <label htmlFor="dbSsl" style={{ fontSize: "13px", color: "#57534A", cursor: "pointer" }}>
              Gunakan SSL / TLS Connection
            </label>
          </div>
        </div>

        {/* Test Connection Button */}
        <div style={{ display: "flex", alignItems: "center", gap: "12px", paddingTop: "8px", flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={handleTestDbConnection}
            disabled={dbTesting || !dbConfig.host || !dbConfig.database || !dbConfig.user}
            className="btn btn-secondary"
            style={{ fontSize: "13px", padding: "8px 16px" }}
          >
            {dbTesting ? (
              <>
                <Loader2 size={14} className="animate-spin" />
                Menguji Koneksi...
              </>
            ) : (
              <>
                <RefreshCw size={14} />
                Uji Koneksi &amp; Introspeksi Tabel
              </>
            )}
          </button>

          {dbTestResult && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "6px",
                fontSize: "12px",
                fontWeight: 500,
                color: dbTestResult.success ? "#0D5C46" : "#B42318",
              }}
            >
              {dbTestResult.success ? <Check size={15} /> : <AlertCircle size={15} />}
              <span>{dbTestResult.message}</span>
            </div>
          )}
        </div>

        {dbIntrospecting && (
          <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "12px", color: "#57534A" }}>
            <Loader2 size={14} className="animate-spin" />
            <span>Membaca daftar tabel &amp; skema dari database...</span>
          </div>
        )}

        {dbError && dbTables.length === 0 && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "10px",
              padding: "10px 14px",
              borderRadius: "var(--radius-md)",
              background: "#FEF3F2",
              border: "1px solid #FECDCA",
            }}
          >
            <AlertCircle size={15} style={{ color: "#B42318", flexShrink: 0 }} />
            <p style={{ fontSize: "12px", color: "#B42318", margin: 0 }}>{dbError}</p>
          </div>
        )}

        {dbTestResult?.success && !dbIntrospecting && !dbError && dbTables.length === 0 && (
          <div
            style={{
              padding: "10px 14px",
              borderRadius: "var(--radius-md)",
              background: "#FCF5E3",
              border: "1px solid #EAD096",
              fontSize: "12px",
              color: "#8F5B14",
            }}
          >
            Koneksi berhasil, namun tidak ditemukan tabel pada database &ldquo;{dbConfig.database}&rdquo;. Pastikan nama database dan hak akses user sudah sesuai.
          </div>
        )}
      </div>

      {/* Table Selection & Import Card */}
      {dbTables.length > 0 && (
        <form
          onSubmit={handleRemoteDbImport}
          className="bg-white rounded-xl"
          style={{
            padding: "24px",
            display: "flex",
            flexDirection: "column",
            gap: "18px",
            border: "1px solid #BCE3D6",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <Database size={18} style={{ color: "#0D5C46" }} />
            <h4 style={{ margin: 0, fontSize: "15px", color: "#1C1B18", fontWeight: 600 }}>
              Pilih Tabel Sumber untuk Di-ingest
            </h4>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr 1fr", gap: "14px" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <label style={{ fontSize: "12px", fontWeight: 500, color: "#57534A" }}>
                Tabel Database ({dbTables.length} ditemukan)
              </label>
              <select aria-label="Tabel Database"
                value={selectedDbTable}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedDbTable(val);
                  const pureName = val.includes(".") ? val.split(".").slice(1).join(".") : val;
                  setDbSourceName(`remote_${pureName}`);
                }}
                className="input select"
                required
              >
                {dbTables.map((t: any) => {
                  const fullId = t.fullIdentifier || `${t.schema || "public"}.${t.name}`;
                  const estRows = Number(t.estimatedRows ?? 0);
                  return (
                    <option key={fullId} value={fullId}>
                      {fullId} ({t.columnCount ?? 0} kolom, ~{estRows.toLocaleString("id-ID")} baris)
                    </option>
                  );
                })}
              </select>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <label style={{ fontSize: "12px", fontWeight: 500, color: "#57534A" }}>
                Nama Sumber Data di Lakehouse
              </label>
              <input aria-label="Nama Sumber Data di Lakehouse"
                type="text"
                value={dbSourceName}
                onChange={(e) => setDbSourceName(e.target.value)}
                placeholder={`remote_${selectedDbTable}`}
                className="input"
                required
              />
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <label style={{ fontSize: "12px", fontWeight: 500, color: "#57534A" }}>
                Batas Baris (Limit)
              </label>
              <input aria-label="Batas Baris"
                type="number"
                value={dbImportLimit}
                onChange={(e) => setDbImportLimit(parseInt(e.target.value) || 0)}
                placeholder="10000"
                className="input"
              />
              <span style={{ fontSize: "12px", color: "#6E685C" }}>
                0 = Tanpa batas (semua baris)
              </span>
            </div>
          </div>

          <label
            style={{
              display: "flex",
              alignItems: "center",
              gap: "10px",
              padding: "10px 14px",
              borderRadius: "var(--radius-md)",
              background: "#E6F2EE",
              border: "1px solid #BCE3D6",
              cursor: "pointer",
              fontSize: "12px",
              color: "#0D5C46",
              fontWeight: 500,
            }}
          >
            <input
              type="checkbox"
              checked={dbAutoPromote}
              onChange={(e) => setDbAutoPromote(e.target.checked)}
            />
            <span>
              Otomatis deteksi kualitas di Bronze &amp; promosikan baris bersih ke Silver (baris kotor/glitch masuk Quarantine)
            </span>
          </label>

          {dbError && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "10px",
                padding: "10px 14px",
                borderRadius: "var(--radius-md)",
                background: "#FEF3F2",
                border: "1px solid #FECDCA",
              }}
            >
              <AlertCircle size={15} style={{ color: "#B42318" }} />
              <p style={{ fontSize: "12px", color: "#B42318", margin: 0 }}>{dbError}</p>
            </div>
          )}

          <div style={{ display: "flex", justifyContent: "flex-end", gap: "12px", marginTop: "6px" }}>
            <Link href="/sources" className="btn btn-secondary">
              Batal
            </Link>
            <button
              type="submit"
              disabled={dbImporting || !selectedDbTable}
              className="btn btn-primary"
            >
              {dbImporting ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  Streaming ke Bronze...
                </>
              ) : (
                <>
                  <Check size={16} />
                  Impor Tabel ke Bronze Layer
                </>
              )}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
