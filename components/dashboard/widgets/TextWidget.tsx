"use client";

import { SafeMarkdown } from "@/components/dashboard/SafeMarkdown";
import type { WidgetProps } from "./shared";

export default function TextWidget({ config, compact }: WidgetProps) {
  return (
    <div className={`w-full h-full overflow-auto ${compact ? "p-3" : "p-5"}`}>
      {config.content && config.content.trim().length > 0 ? (
        <SafeMarkdown content={config.content} />
      ) : (
        <p className="text-xs italic text-(--text-muted) m-0">
          Belum ada teks narasi. Tulis ringkasan atau catatan Markdown di panel properti.
        </p>
      )}
    </div>
  );
}
