"use client";

import React, { useState } from "react";
import { ShieldCheck, ShieldAlert, Sparkles, CheckCircle2, Info } from "lucide-react";

interface DataQualityBadgeProps {
  score?: number | null;
  details?: {
    completeness?: number;
    uniqueness?: number;
    consistency?: number;
    freshness?: number;
    accuracy?: number;
  } | string | null;
}

export default function DataQualityBadge({ score = 100, details }: DataQualityBadgeProps) {
  const [showTooltip, setShowTooltip] = useState(false);

  const numScore = score ?? 100;
  
  let parsedDetails: any = {
    completeness: 100,
    uniqueness: 100,
    consistency: 100,
    freshness: 100,
    accuracy: 100,
  };

  if (typeof details === "string") {
    try {
      parsedDetails = JSON.parse(details);
    } catch (e) {
      // Fallback
    }
  } else if (details && typeof details === "object") {
    parsedDetails = details;
  }

  let badgeColor = "bg-(--emerald-tint) text-(--emerald-700) border-(--emerald-border)";
  let dotColor = "bg-(--emerald-700)";
  let label = "Bersih";

  const statusOverride = typeof parsedDetails.status === "string" ? parsedDetails.status.toUpperCase() : "";
  if (statusOverride === "DIRTY" || (!statusOverride && numScore < 70)) {
    badgeColor = "bg-(--danger-tint) text-(--danger-700) border-(--danger-border)";
    dotColor = "bg-(--danger-700)";
    label = "Kotor";
  } else if (statusOverride === "WARNING" || (!statusOverride && numScore < 95)) {
    badgeColor = "bg-(--gold-tint) text-(--gold-700) border-(--gold-border)";
    dotColor = "bg-(--gold-500)";
    label = "Perlu dibersihkan";
  }

  const issuesCount = Array.isArray(parsedDetails.issues) ? parsedDetails.issues.length : 0;
  const domainLabel = parsedDetails.domain === "IOT_TELEMETRY" ? "IoT" : null;

  return (
    <div className="relative inline-block">
      <div
        onMouseEnter={() => setShowTooltip(true)}
        onMouseLeave={() => setShowTooltip(false)}
        className={`flex items-center gap-2 whitespace-nowrap px-2.5 py-1 rounded-full border text-xs font-medium cursor-pointer transition-all ${badgeColor}`}
      >
        <span className={`w-2 h-2 rounded-full ${dotColor}`} />
        <span className="font-mono font-bold">{numScore.toLocaleString("id-ID", { maximumFractionDigits: 1 })}</span>
        <span className="font-normal">{label}</span>
        {domainLabel && (
          <span className="px-1.5 py-0.5 rounded bg-white/70 text-xs font-semibold uppercase tracking-wide">
            {domainLabel}
          </span>
        )}
      </div>

      {showTooltip && (
        <div className="absolute z-50 bottom-full mb-2 left-0 w-64 p-3 rounded-xl bg-white border border-(--border-default) shadow-lg text-xs text-(--text-primary)">
          <div className="flex items-center justify-between font-semibold border-b border-(--border-subtle) pb-2 mb-2">
            <span className="flex items-center gap-1.5 text-(--emerald-700)">
              <ShieldCheck className="w-4 h-4" /> Skor kualitas data
            </span>
            <span className="font-mono text-sm text-(--text-primary)">{numScore.toFixed(1)}%</span>
          </div>
          {issuesCount > 0 && (
            <div className="mb-2 px-2 py-1 rounded bg-(--gold-tint) text-(--gold-700) text-xs font-medium">
              {issuesCount} temuan kualitas — klik untuk detail
            </div>
          )}

          <div className="space-y-1.5 font-mono">
            <div className="flex justify-between">
              <span className="text-(--text-secondary)">Kelengkapan:</span>
              <span className="text-(--text-primary) font-semibold">{parsedDetails.completeness ?? 100}%</span>
            </div>
            <div className="flex justify-between">
              <span className="text-(--text-secondary)">Keunikan:</span>
              <span className="text-(--text-primary) font-semibold">{parsedDetails.uniqueness ?? 100}%</span>
            </div>
            <div className="flex justify-between">
              <span className="text-(--text-secondary)">Konsistensi:</span>
              <span className="text-(--text-primary) font-semibold">{parsedDetails.consistency ?? 100}%</span>
            </div>
            <div className="flex justify-between">
              <span className="text-(--text-secondary)">Kesegaran:</span>
              <span className="text-(--text-primary) font-semibold">{parsedDetails.freshness ?? 100}%</span>
            </div>
            <div className="flex justify-between">
              <span className="text-(--text-secondary)">Akurasi:</span>
              <span className="text-(--text-primary) font-semibold">{parsedDetails.accuracy ?? 100}%</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
