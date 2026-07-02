// P1-A3 — document numbering rules (tenant_settings.config.numbering) — PURE, no DB.
// Tested in numbering.test.ts.
//
// Owner decisions (2 July 2026): reservation + quotation patterns ONLY — invoice
// numbering is the pre-existing per-tenant DB sequence (migration 0038) and is
// deliberately NOT pattern-configurable (D1). No {SEQ}/counters (D6). {RAND4} is
// mandatory in every pattern (D8) so uniqueness semantics stay exactly as today.
// Existing stored numbers are NEVER renumbered (D3/Q3) — rendering happens only
// when a NEW number is issued.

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

/** Render a pattern into a number. Same date parts (UTC) and the exact same RAND4
 *  generator as the legacy makeReservationCode (injectable now/rand for tests). */
export function renderNumber(pattern: string, now = new Date(), rand = Math.random): string {
  const p = isValidNumberPattern(pattern) ? pattern.trim() : DEFAULT_NUMBERING.reservation;
  const yyyy = String(now.getUTCFullYear());
  const yy = yyyy.slice(2);
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(now.getUTCDate()).padStart(2, "0");
  const rand4 = Math.floor(rand() * 0xffff).toString(16).toUpperCase().padStart(4, "0");
  return p
    .replaceAll("{YYYY}", yyyy)
    .replaceAll("{YY}", yy)
    .replaceAll("{MM}", mm)
    .replaceAll("{DD}", dd)
    .replaceAll("{RAND4}", rand4);
}

/** Tolerant read of a quotation's stored number (snapshot.quoteNumber — option A, D3). */
export function quoteNumberFromSnapshot(raw: unknown): string {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return "";
  const v = (raw as Record<string, unknown>).quoteNumber;
  return typeof v === "string" ? v.trim().slice(0, PATTERN_MAX + 10) : "";
}
