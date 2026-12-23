"use client";

import React from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export interface StudioHeaderBarProps {
  backHref?: string;
  backLabel?: string;
  onBack?: () => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  badges?: React.ReactNode;
  centerSlot?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}

export function StudioHeaderBar({
  backHref,
  backLabel = "Kembali",
  onBack,
  title,
  subtitle,
  badges,
  centerSlot,
  actions,
  className = "",
}: StudioHeaderBarProps) {
  return (
    <header
      className={`min-h-[56px] shrink-0 bg-[#FFFFFF] border-b border-(--border-subtle) px-5 py-2.5 flex flex-wrap items-center justify-between gap-3 ${className}`}
    >
      <div className="flex items-center gap-3 min-w-0">
        {backHref ? (
          <Link
            href={backHref}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-(--text-secondary) hover:text-(--text-primary) transition-colors shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{backLabel}</span>
          </Link>
        ) : onBack ? (
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-(--text-secondary) hover:text-(--text-primary) transition-colors shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{backLabel}</span>
          </button>
        ) : null}

        {(backHref || onBack) && (
          <span className="h-5 w-px bg-(--border-subtle) shrink-0" aria-hidden="true" />
        )}

        <div className="flex flex-col min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap min-w-0">
            {typeof title === "string" ? (
              <h1
                className="text-lg font-medium text-(--text-primary) tracking-tight truncate"
                style={{ fontFamily: "var(--font-display)" }}
              >
                {title}
              </h1>
            ) : (
              <div
                className="text-lg font-medium text-(--text-primary) tracking-tight min-w-0 flex items-center"
                style={{ fontFamily: "var(--font-display)" }}
              >
                {title}
              </div>
            )}
            {badges && <div className="flex items-center gap-1.5 flex-wrap">{badges}</div>}
          </div>
          {subtitle && (
            <div className="text-xs text-(--text-muted) truncate mt-0.5">{subtitle}</div>
          )}
        </div>
      </div>

      {centerSlot && (
        <div className="flex items-center justify-center gap-2">{centerSlot}</div>
      )}

      {actions && (
        <div className="flex items-center gap-2 min-w-0 max-w-full flex-wrap">{actions}</div>
      )}
    </header>
  );
}
