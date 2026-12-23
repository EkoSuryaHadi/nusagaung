"use client";

import React from "react";

/**
 * Pure React Safe Markdown Renderer (zero dangerouslySetInnerHTML, XSS-safe).
 * Supports:
 * - # H1, ## H2, ### H3 headings
 * - **bold** inline segments
 * - - / * bullet lists
 * - --- horizontal dividers
 * - blank-line paragraphs
 */
function renderInlineBold(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-(--text-primary)">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export function SafeMarkdown({ content }: { content: string }) {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const elements: React.ReactNode[] = [];
  let bulletBuffer: string[] = [];

  const flushBullets = (keyPrefix: number) => {
    if (bulletBuffer.length === 0) return;
    elements.push(
      <ul key={`ul-${keyPrefix}`} className="list-disc pl-5 my-1.5 space-y-1 text-sm text-(--text-secondary)">
        {bulletBuffer.map((item, i) => (
          <li key={i}>{renderInlineBold(item)}</li>
        ))}
      </ul>
    );
    bulletBuffer = [];
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) {
      flushBullets(idx);
      return;
    }
    if (/^---+$/.test(line)) {
      flushBullets(idx);
      elements.push(<hr key={`hr-${idx}`} className="my-2.5 border-(--border-subtle)" />);
      return;
    }
    if (line.startsWith("### ")) {
      flushBullets(idx);
      elements.push(
        <h4 key={`h3-${idx}`} className="text-sm font-semibold text-(--text-primary) mt-2 mb-1">
          {renderInlineBold(line.slice(4))}
        </h4>
      );
      return;
    }
    if (line.startsWith("## ")) {
      flushBullets(idx);
      elements.push(
        <h3 key={`h2-${idx}`} className="text-base font-semibold text-(--text-primary) mt-2 mb-1">
          {renderInlineBold(line.slice(3))}
        </h3>
      );
      return;
    }
    if (line.startsWith("# ")) {
      flushBullets(idx);
      elements.push(
        <h2
          key={`h1-${idx}`}
          className="text-lg font-medium text-(--emerald-700) mt-1 mb-1.5"
          style={{ fontFamily: "var(--font-display)" }}
        >
          {renderInlineBold(line.slice(2))}
        </h2>
      );
      return;
    }
    if (/^[-*]\s+/.test(line)) {
      bulletBuffer.push(line.replace(/^[-*]\s+/, ""));
      return;
    }
    flushBullets(idx);
    elements.push(
      <p key={`p-${idx}`} className="text-sm leading-relaxed text-(--text-secondary) my-1 wrap-break-word">
        {renderInlineBold(line)}
      </p>
    );
  });

  flushBullets(lines.length);

  return <div className="space-y-0.5">{elements}</div>;
}
