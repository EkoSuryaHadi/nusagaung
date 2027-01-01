/**
 * Plain-language reasons shown to users when an AI feature falls back to the rule engine.
 * Never includes provider response bodies, which can echo keys or internal details.
 */
export const AI_KEY_MISSING = "AI belum terhubung: AI_API_KEY belum diisi di .env server.";
export const AI_ANSWER_UNUSABLE = "Jawaban AI tidak bisa dipakai, jadi mesin aturan yang menjawab.";
export const AI_FEATURE_DISABLED = "Fitur AI ini sedang dinonaktifkan di pengaturan server.";

export function describeAiHttpError(status: number): string {
  if (status === 401 || status === 403) return `AI menolak kunci API (HTTP ${status}). Periksa AI_API_KEY.`;
  if (status === 404) return "Alamat atau model AI tidak ditemukan (HTTP 404). Periksa AI_BASE_URL dan AI_MODEL_DASHBOARD.";
  if (status === 429) return "Kuota atau batas permintaan AI habis (HTTP 429).";
  return `Penyedia AI mengembalikan error (HTTP ${status}).`;
}

export function describeAiException(err: unknown): string {
  const name = err instanceof Error ? err.name : "";
  if (name === "TimeoutError" || name === "AbortError") return "AI tidak menjawab dalam batas waktu.";
  if (err instanceof SyntaxError) return AI_ANSWER_UNUSABLE;
  return "Tidak bisa terhubung ke penyedia AI. Periksa AI_BASE_URL dan jaringan server.";
}
