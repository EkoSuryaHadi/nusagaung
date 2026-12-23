export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Minimal markdown for assistant replies: code blocks, bold, italic, inline code, bullets.
 * The reply can quote lakehouse data, so everything is escaped before any tag is added.
 */
export function renderMarkdown(text: string): string {
  let html = escapeHtml(text);
  // Code blocks (triple backtick)
  html = html.replace(/```(\w*)\n([\s\S]*?)```/g, (_m, _lang, code) => {
    return `<pre style="background:#F4F0E8;color:#1C1B18;border:1px solid #EAE5DA;padding:10px;border-radius:8px;overflow-x:auto;font-size:0.85rem;white-space:pre-wrap"><code>${code}</code></pre>`;
  });
  // Inline code
  html = html.replace(
    /`([^`]+)`/g,
    '<code style="background:#F4F0E8;color:#1C1B18;border:1px solid #EAE5DA;padding:1px 5px;border-radius:4px;font-size:0.85rem">$1</code>'
  );
  // Bold
  html = html.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  // Italic
  html = html.replace(/\*(.+?)\*/g, "<em>$1</em>");
  // Bullet lists
  html = html.replace(/^- (.+)$/gm, '<li style="margin-left:16px">$1</li>');
  // Line breaks
  html = html.replace(/\n/g, "<br/>");
  return html;
}
