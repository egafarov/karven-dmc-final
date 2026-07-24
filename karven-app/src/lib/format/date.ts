// Shared day-month-year date display (alpha Repair Pack 1b, backlog P1.3).
// Owner rule: user-facing dates show day-month-year (e.g. "17 Jul 2026"), not raw ISO.
// Pure + timezone-safe: an ISO date is read as a calendar date in UTC so it never shifts a
// day. Non-date input returns an em dash. The document pages already render this en-GB
// "17 Jul 2026" shape; this centralizes it for the operational screens that still show raw ISO.

/** Format an ISO date ("YYYY-MM-DD", optionally with a time part) as "17 Jul 2026".
 *  Blank / invalid input -> "—". */
export function formatDMY(value: string | null | undefined): string {
  if (!value) return "—";
  const iso = String(value).slice(0, 10);
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
}

/** "17 Jul 2026 → 20 Jul 2026" for a start/end span; a missing side collapses gracefully. */
export function formatDMYRange(start: string | null | undefined, end: string | null | undefined): string {
  const s = formatDMY(start), e = formatDMY(end);
  if (s === "—" && e === "—") return "—";
  if (e === "—") return s;
  if (s === "—") return e;
  return `${s} → ${e}`;
}
