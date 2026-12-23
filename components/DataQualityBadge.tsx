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

  let badgeColor = "bg-[#E6F2EE] text-[#0D5C46] border-[#BCE3D6]";
  let dotColor = "bg-[#0D5C46]";
  let label = "Bersih";

  const statusOverride = typeof parsedDetails.status === "string" ? parsedDetails.status.toUpperCase() : "";
  if (statusOverride === "DIRTY" || (!statusOverride && numScore < 70)) {
    badgeColor = "bg-[#FEF3F2] text-[#B42318] border-[#FECDCA]";
    dotColor = "bg-[#B42318]";
    label = "Kotor";
  } else if (statusOverride === "WARNING" || (!statusOverride && numScore < 95)) {
    badgeColor = "bg-[#FCF5E3] text-[#8F5B14] border-[#EAD096]";
    dotColor = "bg-[#C4841D]";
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
        <div className="absolute z-50 bottom-full mb-2 left-0 w-64 p-3 rounded-xl bg-white border border-[#DDD6C7] shadow-lg text-xs text-[#1C1B18]">
          <div className="flex items-center justify-between font-semibold border-b border-[#EAE5DA] pb-2 mb-2">
            <span className="flex items-center gap-1.5 text-[#0D5C46]">
              <ShieldCheck className="w-4 h-4" /> Skor kualitas data
            </span>
            <span className="font-mono text-sm text-[#1C1B18]">{numScore.toFixed(1)}%</span>
          </div>
          {issuesCount > 0 && (
            <div className="mb-2 px-2 py-1 rounded bg-[#FCF5E3] text-[#8F5B14] text-xs font-medium">
              {issuesCount} temuan kualitas — klik untuk detail
            </div>
          )}

          <div className="space-y-1.5 font-mono">
            <div className="flex justify-between">
              <span className="text-[#57534A]">Kelengkapan:</span>
              <span className="text-[#1C1B18] font-semibold">{parsedDetails.completeness ?? 100}%</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#57534A]">Keunikan:</span>
              <span className="text-[#1C1B18] font-semibold">{parsedDetails.uniqueness ?? 100}%</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#57534A]">Konsistensi:</span>
              <span className="text-[#1C1B18] font-semibold">{parsedDetails.consistency ?? 100}%</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#57534A]">Kesegaran:</span>
              <span className="text-[#1C1B18] font-semibold">{parsedDetails.freshness ?? 100}%</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#57534A]">Akurasi:</span>
              <span className="text-[#1C1B18] font-semibold">{parsedDetails.accuracy ?? 100}%</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
