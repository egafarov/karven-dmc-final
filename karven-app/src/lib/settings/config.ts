// P1-A — tenant production config (tenant_settings.config JSONB) — PURE, no DB.
// Tested in config.test.ts.
//
// A1 scope: fxDefaults only. Later sub-batches extend TenantConfig with
// markupLadder / childPolicy / docRules / numbering — the parser stays tolerant
// so unknown keys are preserved-by-DB and ignored-by-code until implemented.
//
// Rule (D12): EMPTY config = today's behavior — every consumer falls back to its
// current hardcoded default when a config section is absent.

import { VEH_CAP, type Tier, type Leader } from "../pricing/engine";
import { coerceNumbering, DEFAULT_NUMBERING, type NumberingConfig } from "./numbering";

export interface TenantConfig {
  fxDefaults: Record<string, number>; // A1 — units per USD; pre-fills NEW quotes only
  quoteDefaults: { validityDays: number; leaders: number; tiers: Tier[] }; // A2-S1 + A2-S2
  documentDefaults: { childPolicy: string[]; packageExcludes: string[] }; // A2-S1 — render-time doc text (Q8)
  numbering: NumberingConfig; // A3 — reservation/quotation number patterns (invoice = DB sequence, D1)
}

/* ---- A2-S1 fallbacks = today's hardcoded behavior (owner Q3/Q5/Q6/Q9) ---- */
export const DEFAULT_VALIDITY_DAYS = 30; // owner Q3 (doc previously hardcoded 14)
export const VALIDITY_MIN = 1;
export const VALIDITY_MAX = 120;
export const DOC_LINES_MAX = 10;
export const DOC_LINE_LEN_MAX = 300;
export const DEFAULT_CHILD_POLICY: readonly string[] = [
  "Children 0–2 years: free of charge (no separate bed).",
  "Children 3–10 years: reduced rate sharing parents' room; rates on request.",
  "From 11 years: charged as adult.",
];
export const DEFAULT_PACKAGE_EXCLUDES: readonly string[] = [
  "International & domestic flights (unless stated)",
  "Visa fees and travel insurance",
  "Personal expenses, tips and gratuities",
  "Optional tours and anything not listed under inclusions",
];

/* ---- A2-S2 fallbacks = current hardcoded DEMO_INPUT behavior (owner Q2/Q3) ----
 * config.test.ts asserts deep-equality with DEMO_INPUT.tiers/leaders so these can
 * never silently drift from the engine fixture. */
export const DEFAULT_LEADERS = 1; // owner Q3
export const LEADERS_MIN = 0;
export const LEADERS_MAX = 10;
export const TIERS_MAX = 10;
export const TIER_NOTE_MAX = 60;
export const TIER_PAX_MAX = 500;
export const TIER_PCT_MAX = 100;
export const TIER_PP_MAX = 10000;
export const DEFAULT_TIERS: readonly Tier[] = [
  { pax: 40, veh: "bus", pct: 11, pp: 0 },
  { pax: 30, veh: "bus", pct: 12, pp: 0 },
  { pax: 10, veh: "sprinter", pct: 17, pp: 0, note: "Sprinter" },
  { pax: 10, veh: "midi", pct: 16, pp: 0, note: "Midi-bus" },
];

/** Config leaders count → engine Leader[] rows (each {cost:null}, as today). */
export const leadersToRows = (n: number): Leader[] => Array.from({ length: n }, () => ({ cost: null }));

export const EMPTY_TENANT_CONFIG: TenantConfig = {
  fxDefaults: {},
  quoteDefaults: { validityDays: DEFAULT_VALIDITY_DAYS, leaders: DEFAULT_LEADERS, tiers: structuredClone(DEFAULT_TIERS) as Tier[] },
  documentDefaults: { childPolicy: [...DEFAULT_CHILD_POLICY], packageExcludes: [...DEFAULT_PACKAGE_EXCLUDES] },
  numbering: { ...DEFAULT_NUMBERING },
};

const CCY_RE = /^[A-Z]{3}$/;

const coerceValidityDays = (v: unknown): number => {
  const n = Number(v);
  return Number.isInteger(n) && n >= VALIDITY_MIN && n <= VALIDITY_MAX ? n : DEFAULT_VALIDITY_DAYS;
};

const coerceLeaders = (v: unknown): number => {
  if (v == null) return DEFAULT_LEADERS; // missing ≠ zero leaders (Number(null) would be 0)
  const n = Number(v);
  return Number.isInteger(n) && n >= LEADERS_MIN && n <= LEADERS_MAX ? n : DEFAULT_LEADERS;
};

/** A2-S2: coerce one config tier row; null = row dropped (any invalid field drops the row). */
function coerceConfigTier(raw: unknown): Tier | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const pax = Number(o.pax);
  const veh = String(o.veh ?? "");
  const pct = Number(o.pct);
  const pp = Number(o.pp);
  if (!Number.isInteger(pax) || pax < 1 || pax > TIER_PAX_MAX) return null;
  if (!(veh in VEH_CAP)) return null;
  if (!Number.isFinite(pct) || pct < 0 || pct > TIER_PCT_MAX) return null;
  if (!Number.isFinite(pp) || pp < 0 || pp > TIER_PP_MAX) return null;
  const note = typeof o.note === "string" ? o.note.trim().slice(0, TIER_NOTE_MAX) : "";
  return { pax, veh: veh as Tier["veh"], pct, pp, ...(note ? { note } : {}) };
}

/** Tier ladder: valid rows kept in order (max 10); empty/invalid set → built-in DEMO ladder. */
export function coerceConfigTiers(raw: unknown): Tier[] {
  if (!Array.isArray(raw)) return structuredClone(DEFAULT_TIERS) as Tier[];
  const rows = raw.map(coerceConfigTier).filter((t): t is Tier => t !== null).slice(0, TIERS_MAX);
  return rows.length ? rows : (structuredClone(DEFAULT_TIERS) as Tier[]);
}

/** Doc text lines: trim, drop blanks, cap length + count; empty/invalid → fallback copy. */
export function coerceDocLines(raw: unknown, fallback: readonly string[]): string[] {
  if (!Array.isArray(raw)) return [...fallback];
  const lines = raw
    .map((l) => String(l ?? "").trim().slice(0, DOC_LINE_LEN_MAX))
    .filter(Boolean)
    .slice(0, DOC_LINES_MAX);
  return lines.length ? lines : [...fallback];
}

/** Tolerant parse of tenant_settings.config — returns EFFECTIVE values (fallbacks applied).
 *  Junk/missing/partial config never throws; the input object is never mutated. */
export function parseTenantConfig(raw: unknown): TenantConfig {
  const o = (raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;

  const fxDefaults: Record<string, number> = {};
  if (o.fxDefaults && typeof o.fxDefaults === "object" && !Array.isArray(o.fxDefaults)) {
    for (const [k, v] of Object.entries(o.fxDefaults as Record<string, unknown>)) {
      const ccy = String(k).trim().toUpperCase();
      const rate = Number(v);
      if (CCY_RE.test(ccy) && Number.isFinite(rate) && rate > 0) fxDefaults[ccy] = rate;
    }
  }

  const qd = (o.quoteDefaults && typeof o.quoteDefaults === "object" && !Array.isArray(o.quoteDefaults) ? o.quoteDefaults : {}) as Record<string, unknown>;
  const dd = (o.documentDefaults && typeof o.documentDefaults === "object" && !Array.isArray(o.documentDefaults) ? o.documentDefaults : {}) as Record<string, unknown>;

  return {
    fxDefaults,
    quoteDefaults: {
      validityDays: coerceValidityDays(qd.validityDays),
      leaders: coerceLeaders(qd.leaders),
      tiers: coerceConfigTiers(qd.tiers),
    },
    documentDefaults: {
      childPolicy: coerceDocLines(dd.childPolicy, DEFAULT_CHILD_POLICY),
      packageExcludes: coerceDocLines(dd.packageExcludes, DEFAULT_PACKAGE_EXCLUDES),
    },
    numbering: coerceNumbering(o.numbering),
  };
}

/** FX table for a NEW quote: configured defaults when present, else the caller's
 *  hardcoded fallback (DEMO_INPUT.fx today). Loaded snapshots always win upstream —
 *  this is only consulted when there is no snapshot to reopen. */
export function fxForNewQuote(config: Pick<TenantConfig, "fxDefaults">, fallback: Record<string, number>): Record<string, number> {
  const fx = { ...config.fxDefaults };
  if (Object.keys(fx).length === 0) return { ...fallback };
  if (fx.USD !== 1) fx.USD = 1; // USD is the engine's base — always 1
  return fx;
}
