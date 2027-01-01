"use client";

import { useCallback, useEffect, useState } from "react";
import { Cpu, RefreshCw, ShieldCheck, CheckCircle2, AlertTriangle } from "lucide-react";
import { authFetch } from "@/lib/auth-client";

interface FeatureStatus {
  feature: "dashboard" | "analyst" | "copilot" | "tanya_data";
  label: string;
  domain: "viz" | "analyst" | "agent";
  envFlag: string;
  enabled: boolean;
  model: string;
  privacyTier: "metadata_only" | "governed_readonly_sql";
}

interface AiUsageSummary {
  totalCalls: number;
  failedCalls: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  byFeature: Partial<
    Record<
      FeatureStatus["feature"],
      { calls: number; failedCalls: number; totalTokens: number }
    >
  >;
}

interface AiStatusResponse {
  provider: {
    configured: boolean;
    baseUrlHost: string;
  };
  features: FeatureStatus[];
  usage: AiUsageSummary;
}

const fmt = new Intl.NumberFormat("id-ID");

export default function AiGatewayPanel() {
  const [data, setData] = useState<AiStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadStatus = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await authFetch("/api/admin/ai-status");
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal memuat status AI Gateway");
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat status AI Gateway");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  return (
    <section className="card p-5 flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2
            className="m-0 text-lg font-medium text-(--text-primary) inline-flex items-center gap-2"
            style={{ fontFamily: "var(--font-display)" }}
          >
            <Cpu size={18} className="text-(--emerald-700)" />
            AI Gateway &amp; Pemakaian Token
          </h2>
          <p className="m-0 mt-1 text-sm text-(--text-secondary)">
            Status penyedia LLM, kontrak privasi dua tingkat, kill switch fitur, dan ringkasan token workspace ini sejak server aktif.
          </p>
        </div>

        <button
          type="button"
          onClick={loadStatus}
          disabled={loading}
          className="btn btn-secondary text-xs"
        >
          <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
          Muat Ulang
        </button>
      </div>

      {error && (
        <p role="alert" className="m-0 text-sm text-(--danger-700)">
          {error}
        </p>
      )}

      {data && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="rounded-lg border border-(--border-subtle) bg-(--bg-root) p-3.5">
              <div className="text-xs text-(--text-muted)">Status Provider</div>
              <div className="mt-1.5 flex items-center gap-1.5 text-sm font-semibold text-(--text-primary)">
                {data.provider.configured ? (
                  <>
                    <CheckCircle2 size={15} className="text-(--emerald-700)" />
                    <span>Terhubung</span>
                  </>
                ) : (
                  <>
                    <AlertTriangle size={15} className="text-(--gold-700)" />
                    <span>Rule Engine Only</span>
                  </>
                )}
              </div>
              <div className="mt-1 text-xs font-mono text-(--text-muted) truncate">
                {data.provider.baseUrlHost}
              </div>
            </div>

            <div className="rounded-lg border border-(--border-subtle) bg-(--bg-root) p-3.5">
              <div className="text-xs text-(--text-muted)">Total Panggilan AI</div>
              <div className="mt-1.5 text-xl font-semibold font-mono text-(--text-primary)">
                {fmt.format(data.usage.totalCalls)}
              </div>
              <div className="mt-1 text-xs text-(--text-muted)">
                Gagal: <span className="font-mono">{fmt.format(data.usage.failedCalls)}</span>
              </div>
            </div>

            <div className="rounded-lg border border-(--border-subtle) bg-(--bg-root) p-3.5">
              <div className="text-xs text-(--text-muted)">Total Token</div>
              <div className="mt-1.5 text-xl font-semibold font-mono text-(--text-primary)">
                {fmt.format(data.usage.totalTokens)}
              </div>
              <div className="mt-1 text-xs text-(--text-muted) font-mono">
                In {fmt.format(data.usage.promptTokens)} / Out {fmt.format(data.usage.completionTokens)}
              </div>
            </div>

            <div className="rounded-lg border border-(--border-subtle) bg-(--bg-root) p-3.5">
              <div className="text-xs text-(--text-muted)">Fitur AI Aktif</div>
              <div className="mt-1.5 text-xl font-semibold font-mono text-(--text-primary)">
                {data.features.filter((f) => f.enabled).length} / {data.features.length}
              </div>
              <div className="mt-1 text-xs text-(--text-muted)">
                Kill switch via env server
              </div>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-(--border-subtle)">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-(--border-subtle) bg-(--bg-root) text-(--text-muted)">
                  <th className="p-3 font-medium">Fitur</th>
                  <th className="p-3 font-medium">Model</th>
                  <th className="p-3 font-medium">Kontrak Privasi</th>
                  <th className="p-3 font-medium">Kill Switch</th>
                  <th className="p-3 font-medium text-right">Panggilan / Token</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-(--border-subtle)">
                {data.features.map((item) => {
                  const bucket = data.usage.byFeature[item.feature];
                  return (
                    <tr key={item.feature} className="hover:bg-(--bg-root) transition-colors">
                      <td className="p-3">
                        <div className="font-medium text-(--text-primary)">{item.label}</div>
                        <div className="font-mono text-[11px] text-(--text-muted)">
                          domain: {item.domain}
                        </div>
                      </td>
                      <td className="p-3 font-mono text-(--text-primary)">{item.model}</td>
                      <td className="p-3">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-mono text-[11px] bg-(--silver-tint) text-(--silver-700) border border-(--silver-border)">
                          <ShieldCheck size={11} />
                          {item.privacyTier}
                        </span>
                      </td>
                      <td className="p-3">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full font-mono text-[11px] font-semibold border ${
                            item.enabled
                              ? "bg-(--emerald-tint) text-(--emerald-700) border-(--emerald-border)"
                              : "bg-(--danger-tint) text-(--danger-700) border-(--danger-border)"
                          }`}
                        >
                          {item.enabled ? "Aktif" : "Nonaktif"} ({item.envFlag})
                        </span>
                      </td>
                      <td className="p-3 text-right font-mono text-(--text-primary)">
                        {fmt.format(bucket?.calls ?? 0)} req · {fmt.format(bucket?.totalTokens ?? 0)} tok
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
