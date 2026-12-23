"use client";

import React from "react";
import { MEDALLION_BADGE_STYLES } from "@/lib/antd-theme";

export type MedallionTier = keyof typeof MEDALLION_BADGE_STYLES;

export interface StudioStepCardProps {
  selected?: boolean;
  tier?: MedallionTier;
  header?: React.ReactNode;
  actions?: React.ReactNode;
  children?: React.ReactNode;
  onClick?: () => void;
  className?: string;
  draggable?: boolean;
  onDragStart?: React.DragEventHandler<HTMLDivElement>;
  onDragOver?: React.DragEventHandler<HTMLDivElement>;
  onDrop?: React.DragEventHandler<HTMLDivElement>;
  onDragEnd?: React.DragEventHandler<HTMLDivElement>;
}

export function StudioStepCard({
  selected = false,
  tier,
  header,
  actions,
  children,
  onClick,
  className = "",
  draggable,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
}: StudioStepCardProps) {
  const tierStyle = tier ? MEDALLION_BADGE_STYLES[tier] : null;

  return (
    <div
      onClick={onClick}
      draggable={draggable}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
      className={`bg-white rounded-xl transition-all ${
        selected
          ? "border-2 border-(--emerald-700) ring-2 ring-(--emerald-tint) shadow-md"
          : "border border-(--border-default) hover:border-(--emerald-700) shadow-xs"
      } ${onClick ? "cursor-pointer" : ""} ${className}`}
    >
      {(header || tierStyle || actions) && (
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-(--bg-subtle)">
          <div className="flex items-center gap-2 min-w-0 flex-1">{header}</div>
          <div className="flex items-center gap-2 shrink-0">
            {tierStyle && (
              <span
                className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border"
                style={{
                  backgroundColor: tierStyle.bg,
                  color: tierStyle.text,
                  borderColor: tierStyle.border,
                }}
              >
                {tierStyle.label}
              </span>
            )}
            {actions}
          </div>
        </div>
      )}
      {children && <div className="px-4 py-3">{children}</div>}
    </div>
  );
}
