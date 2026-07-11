// CORE-2B B1.5 — Authoritative tour-duration selector for downstream display. PURE.
//
// Composes B1.1 primitives (parseTourDuration + dateSpanNights) — it introduces no new
// duration rule, never uses hotel nights, and has no React / Next / Supabase / DB import.
// Relative imports so this module and its test resolve under the vitest config (no "@/" alias).
//
// Source order (customer-facing tour duration):
//   1. a valid explicit modern tourDuration (source ≠ "legacy") → its authoritative nights;
//   2. else the exact stored date span (preserved-legacy range, or a modern fallback);
//   3. else none → "—" (MultiQuote / no valid single-tour date model — never "0 nights").
// Hotel stay nights are NEVER an input here; accommodation is displayed separately.

import { parseTourDuration, dateSpanNights } from "../../../../lib/quote/duration";

/** Authoritative tour NIGHTS for display, or null when there is no valid single-tour duration. */
export function salesTourDurationNights(
  snapshot: unknown,
  startDate: string | null | undefined,
  endDate: string | null | undefined,
): number | null {
  const explicit = parseTourDuration(snapshot);
  if (explicit && explicit.source !== "legacy") return explicit.nights; // modern explicit authority
  return dateSpanNights(startDate, endDate); // preserved-legacy / modern fallback; null ⇒ no range
}

/** Display label: "1 night" · "N nights" · "—". Never derives from hotel nights. */
export function salesTourDurationLabel(
  snapshot: unknown,
  startDate: string | null | undefined,
  endDate: string | null | undefined,
): string {
  const n = salesTourDurationNights(snapshot, startDate, endDate);
  if (n === null) return "—";
  return n === 1 ? "1 night" : `${n} nights`;
}
