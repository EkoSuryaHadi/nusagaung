/**
 * Pure role helpers shared by the edge middleware (enforcement) and the client UI (affordances).
 * Keep this file free of server/client-only imports.
 */
export type AppRole = "ADMIN" | "ANALYST" | "VIEWER";

/** ADMIN and ANALYST may create/edit/delete/run; anything else (incl. unknown) is read-only. */
export function canMutate(role: string | null | undefined): boolean {
  const r = (role || "").toUpperCase();
  return r === "ADMIN" || r === "ANALYST";
}

/** Routes that only make sense for users who can create/edit data. */
const MUTATING_PAGE_PATTERNS = [
  /^\/pipelines\/new\/?$/,
  /^\/sources\/new\/?$/,
  /^\/dashboards\/new\/?$/,
  /^\/sources\/[^/]+\/edit\/?$/,
];

export function isMutatingPage(pathname: string): boolean {
  return MUTATING_PAGE_PATTERNS.some((re) => re.test(pathname));
}
