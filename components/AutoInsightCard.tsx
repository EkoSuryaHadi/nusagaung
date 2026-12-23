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
      <div className="p-4 rounded-xl border border-(--border-subtle) bg-(--bg-root) text-(--text-secondary) text-xs text-center">
        Belum ada narasi auto-insight untuk dataset ini. Tambahkan step{" "}
        <code className="px-1.5 py-0.5 rounded bg-(--emerald-tint) text-(--emerald-700) font-mono font-medium">INSIGHT</code> pada
        pipeline Anda.
      </div>
    );
  }

  return (
    <div className="p-4 rounded-2xl border border-(--border-subtle) bg-white shadow-sm">
      <div className="flex items-center justify-between pb-3 border-b border-(--border-subtle) mb-3">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-(--emerald-tint) text-(--emerald-700) border border-(--emerald-border)">
            <Sparkles className="w-4 h-4 animate-spin-slow" />
          </div>
          <h4 className="text-sm font-semibold text-(--text-primary)">{title}</h4>
        </div>
        <span className="text-xs font-mono font-medium px-2 py-0.5 rounded bg-(--gold-tint) text-(--gold-700) border border-(--gold-border)">
          AI Generated
        </span>
      </div>

      <div className="space-y-2 text-xs text-(--text-primary)">
        {insights.map((item, idx) => {
          let Icon = BarChart2;
          let iconColor = "text-(--emerald-700)";
          if (item.includes("Rata-rata")) Icon = TrendingUp;
          if (item.includes("anomali") || item.includes("outlier")) {
            Icon = AlertTriangle;
            iconColor = "text-[#B45309]";
          }
          if (item.includes("Hubungan") || item.includes("Korelasi")) Icon = Link2;
          if (item.includes("Kategori terbanyak")) {
            Icon = Trophy;
            iconColor = "text-(--gold-700)";
          }

          return (
            <div
              key={idx}
              className="flex items-start gap-2.5 p-2.5 rounded-lg bg-(--bg-root) hover:bg-(--bg-sidebar) transition-colors border border-(--border-subtle)"
            >
              <Icon className={`w-4 h-4 ${iconColor} mt-0.5 shrink-0`} />
              <p className="leading-relaxed text-(--text-secondary)">
                {item.split("**").map((part, i) =>
                  i % 2 === 1 ? (
                    <strong key={i} className="text-(--text-primary) font-semibold">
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
