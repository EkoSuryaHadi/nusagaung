"use client";

import React from "react";
import { Sparkles, TrendingUp, AlertTriangle, Link2, Trophy, BarChart2 } from "lucide-react";

interface AutoInsightCardProps {
  insights?: string[];
  title?: string;
}

export default function AutoInsightCard({ insights = [], title = "💡 Auto-Insights (Bahasa Indonesia)" }: AutoInsightCardProps) {
  if (!insights || insights.length === 0) {
    return (
      <div className="p-4 rounded-xl border border-[#EAE5DA] bg-[#FAF8F5] text-[#57534A] text-xs text-center">
        Belum ada narasi auto-insight untuk dataset ini. Tambahkan step{" "}
        <code className="px-1.5 py-0.5 rounded bg-[#E6F2EE] text-[#0D5C46] font-mono font-medium">INSIGHT</code> pada
        pipeline Anda.
      </div>
    );
  }

  return (
    <div className="p-4 rounded-2xl border border-[#EAE5DA] bg-white shadow-sm">
      <div className="flex items-center justify-between pb-3 border-b border-[#EAE5DA] mb-3">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-[#E6F2EE] text-[#0D5C46] border border-[#BCE3D6]">
            <Sparkles className="w-4 h-4 animate-spin-slow" />
          </div>
          <h4 className="text-sm font-semibold text-[#1C1B18]">{title}</h4>
        </div>
        <span className="text-[10px] font-mono font-medium px-2 py-0.5 rounded bg-[#FCF5E3] text-[#8F5B14] border border-[#EAD096]">
          AI Generated
        </span>
      </div>

      <div className="space-y-2 text-xs text-[#1C1B18]">
        {insights.map((item, idx) => {
          let Icon = BarChart2;
          let iconColor = "text-[#0D5C46]";
          if (item.includes("Rata-rata")) Icon = TrendingUp;
          if (item.includes("anomali") || item.includes("outlier")) {
            Icon = AlertTriangle;
            iconColor = "text-[#B45309]";
          }
          if (item.includes("Hubungan") || item.includes("Korelasi")) Icon = Link2;
          if (item.includes("Kategori terbanyak")) {
            Icon = Trophy;
            iconColor = "text-[#8F5B14]";
          }

          return (
            <div
              key={idx}
              className="flex items-start gap-2.5 p-2.5 rounded-lg bg-[#FAF8F5] hover:bg-[#F4F0E8] transition-colors border border-[#EAE5DA]"
            >
              <Icon className={`w-4 h-4 ${iconColor} mt-0.5 shrink-0`} />
              <p className="leading-relaxed text-[#57534A]">
                {item.split("**").map((part, i) =>
                  i % 2 === 1 ? (
                    <strong key={i} className="text-[#1C1B18] font-semibold">
                      {part}
                    </strong>
                  ) : (
                    part
                  )
                )}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
