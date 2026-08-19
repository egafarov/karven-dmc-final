// P1-A3 — document numbering rules (tenant_settings.config.numbering) — PURE, no DB.
// Tested in numbering.test.ts.
//
// Owner decisions (2 July 2026): reservation + quotation patterns ONLY — invoice
// numbering is the pre-existing per-tenant DB sequence (migration 0038) and is
// deliberately NOT pattern-configurable (D1). No {SEQ}/counters (D6). {RAND4} is
// mandatory in every pattern (D8) so uniqueness semantics stay exactly as today.
// Existing stored numbers are NEVER renumbered (D3/Q3) — rendering happens only
// when a NEW number is issued.

import { operationalToday } from "../time/operationalDay";

export const NUMBER_TOKENS = ["{YY}", "{YYYY}", "{MM}", "{DD}", "{RAND4}"] as const;
export const PATTERN_MAX = 40;

export const DEFAULT_NUMBERING = {
  reservation: "R-{YY}{MM}{DD}-{RAND4}",  // = today's makeReservationCode format (regression-tested)
  quotation: "Q-{YY}{MM}{DD}-{RAND4}",    // D2 — quotations get a number for the first time
} as const;

export interface NumberingConfig { reservation: string; quotation: string }

/** Pattern rule (D8): ≤40 chars, only whitelisted {tokens}, safe literals, {RAND4} required, no {SEQ}. */
export function isValidNumberPattern(pattern: string): boolean {
  const p = pattern.trim();
  if (!p || p.length > PATTERN_MAX) return false;
  if (!p.includes("{RAND4}")) return false;
  // every {...} occurrence must be a whitelisted token
  const tokens = p.match(/\{[^}]*\}/g) ?? [];
  if (!tokens.every((t) => (NUMBER_TOKENS as readonly string[]).includes(t))) return false;
  // literals outside tokens: A–Z a–z 0–9 - _ /
  const literals = p.replace(/\{[^}]*\}/g, "");
  return /^[A-Za-z0-9\-_/]*$/.test(literals);
}

const coercePattern = (raw: unknown, fallback: string): string => {
  const p = typeof raw === "string" ? raw.trim() : "";
  return isValidNumberPattern(p) ? p : fallback;
};

/** Tolerant parse of config.numbering — invalid/missing patterns fall back to the built-ins. */
export function coerceNumbering(raw: unknown): NumberingConfig {
  const o = (raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  return {
    reservation: coercePattern(o.reservation, DEFAULT_NUMBERING.reservation),
    quotation: coercePattern(o.quotation, DEFAULT_NUMBERING.quotation),
  };
}

/** Token substitution shared by the issued number and the settings preview, so the
 *  two can never drift apart in token set, order or padding. `day` is a `YYYY-MM-DD`
 *  operational day, NEVER an instant — an instant here is exactly what let the issued
 *  number keep a calendar of its own while the preview moved to Baku (NUM-DAY-01). */
function applyTokens(p: string, day: string, rand4: string): string {
  const yyyy = day.slice(0, 4);
  const yy = yyyy.slice(2);
  const mm = day.slice(5, 7);
  const dd = day.slice(8, 10);
  return p
    .replaceAll("{YYYY}", yyyy)
    .replaceAll("{YY}", yy)
    .replaceAll("{MM}", mm)
    .replaceAll("{DD}", dd)
    .replaceAll("{RAND4}", rand4);
}

/** A `YYYY-MM-DD` day put through the calendar; null when it is not a real date. The
 *  ONE validator behind both the issued number and the preview. */
function normalizeDay(day: unknown): string | null {
  const s = typeof day === "string" ? day : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(`${s}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

// NUM-DAY-01 — an issued number is stamped with the OPERATOR'S day, not the server's.
// SET-HYDR-01 moved the /settings preview onto operationalToday() and left the generator
// below reading the UTC parts of a raw instant. Between 20:00 and 24:00 UTC that is a
// different calendar day: Baku is already tomorrow, so an operator working at 01:00 local
// saw the preview say 260819 and then created a quotation numbered 260818. The document
// code is what they quote down a phone line; it has to be the day they are living in.
// The cure is that both paths now read the same rule — operationalToday for the issued
// number, the server-computed operational day for the preview — and meet at applyTokens,
// which no longer accepts an instant at all, so no caller can bring its own calendar.
// Nothing else moved: same tokens, same padding, same RAND4 draw, same uniqueness.

/** Render a pattern into a number. The date parts are the BAKU OPERATIONAL DAY of `now`
 *  — the very day /settings previews — and the RAND4 generator is the legacy one
 *  (injectable now/rand for tests). */
export function renderNumber(pattern: string, now = new Date(), rand = Math.random): string {
  const p = isValidNumberPattern(pattern) ? pattern.trim() : DEFAULT_NUMBERING.reservation;
  const rand4 = Math.floor(rand() * 0xffff).toString(16).toUpperCase().padStart(4, "0");
  return applyTokens(p, operationalToday(now), rand4);
}

// SET-HYDR-01 — the /settings numbering preview must be DETERMINISTIC.
// Same family as PR #92/#93/#94: a "use client" body renders once on the server into the
// HTML and once in the browser to hydrate, so anything it reads off the machine is read
// off two machines. Here it was renderNumber, which draws a fresh {RAND4} on every call
// AND reads the wall clock — so the two renders disagreed on every hard navigation to
// /settings. React error #418, "the server rendered text didn't match the client", 100%
// of loads, after which React discards the server HTML for the whole route. Proven on
// production 2026-08-18: two consecutive SSR responses were byte-equal apart from exactly
// these two preview strings.
// The cure follows the same shape the sweeps established: remove the randomness with a
// fixed sample, and take the day from the server as a prop instead of from a clock.
// Issued numbers are unaffected — renderNumber above is untouched and still random.

/** Fixed stand-in for {RAND4} in the settings preview. Deliberately regular-looking so
 *  it reads as a sample rather than as a number the system just allocated. */
export const PREVIEW_RAND4 = "1A2B";

/** Deterministic preview of a pattern for the settings editor.
 *  `today` is a `YYYY-MM-DD` day computed once on the server (operationalToday()) and
 *  handed down as a prop; anything else falls back to zeros, which is visibly not a date
 *  and — crucially — still deterministic. */
/** Stand-in for a day that is not a date. Rendered through the same substitution as a
 *  real day, so the fallback is visibly not a date AND cannot drift from the real path. */
const NOT_A_DAY = "0000-00-00";

export function previewNumber(pattern: string, today: string): string {
  const p = isValidNumberPattern(pattern) ? pattern.trim() : DEFAULT_NUMBERING.reservation;
  return applyTokens(p, normalizeDay(today) ?? NOT_A_DAY, PREVIEW_RAND4);
}

/** Tolerant read of a quotation's stored number (snapshot.quoteNumber — option A, D3). */
export function quoteNumberFromSnapshot(raw: unknown): string {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return "";
  const v = (raw as Record<string, unknown>).quoteNumber;
  return typeof v === "string" ? v.trim().slice(0, PATTERN_MAX + 10) : "";
}
