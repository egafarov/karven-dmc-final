// S3 — pax-tier hierarchy domain (PURE: no DB / React / Next / Supabase / server actions / UI).
// Tested in paxTiers.test.ts. Canonical decisions LEG-008/009/010 (2026-07-14 ledger).
//
// LEG-008: the GLOBAL default ladder has EXACTLY eight rows (both 10+1 rows distinct).
// LEG-009: precedence Global default → Partner full setup → Quotation override; every level is a
//          COMPLETE replacement, never a patch; no silent write-back in either direction.
// LEG-010: role matrix enforced by callers (UI/server/DB) — this module only computes over data.
// AQA-019: tiers are commercial options only — nothing here reads or writes actual/expected pax.
//
// FOC note: "+1 FOC" is the QUOTE-level tour-leaders count (leaders[], default 1) — not a row
// field. The ladder's uniform "+1 FOC" is preserved by the existing DEFAULT_LEADERS = 1.
// Markup percentages for the 8 rows: owner decision 2026-07-16 (option A — monotone fill between
// the previously approved 4-row values 40→11, 30→12, 10 Midi→16, 10 Sprinter→17).
//
// Purity/immutability (repo convention, matches supplierAssignment.ts / officeScope.ts):
// canonical collections deep-frozen; no input mutation; deterministic; results deep-copied.

import { VEH_CAP, type Tier } from "./engine";

/** Recursively freeze exported collections (matches programmeItems.ts / officeScope.ts). */
function deepFreeze<T>(o: T): T {
  if (o && typeof o === "object") {
    for (const v of Object.values(o as Record<string, unknown>)) deepFreeze(v);
    Object.freeze(o);
  }
  return o;
}

/* ---- row bounds (moved here from settings/config so both layers share ONE source; the
 * settings module re-exports them for its existing consumers) ---- */
export const PAX_TIERS_MAX = 10;
export const PAX_TIER_NOTE_MAX = 60;
export const PAX_TIER_PAX_MAX = 500;
export const PAX_TIER_PCT_MAX = 100;
export const PAX_TIER_PP_MAX = 10000;

/** LEG-008 — the exact eight-row global default ladder, in canonical order.
 *  "Coach" is `bus` in the engine's vehicle vocabulary (VEH_CAP). Both 10+1 rows are distinct. */
export const GLOBAL_PAX_TIER_LADDER: readonly Tier[] = deepFreeze([
  { pax: 40, veh: "bus", pct: 11, pp: 0, note: "Coach" },
  { pax: 35, veh: "bus", pct: 11.5, pp: 0, note: "Coach" },
  { pax: 30, veh: "bus", pct: 12, pp: 0, note: "Coach" },
  { pax: 25, veh: "bus", pct: 13, pp: 0, note: "Coach" },
  { pax: 20, veh: "midi", pct: 14, pp: 0, note: "Midi" },
  { pax: 15, veh: "midi", pct: 15, pp: 0, note: "Midi" },
  { pax: 10, veh: "midi", pct: 16, pp: 0, note: "Midi" },
  { pax: 10, veh: "sprinter", pct: 17, pp: 0, note: "Sprinter" },
] as Tier[]);

/* ---- origin metadata (LEG-009) ---- */
export const PAX_TIERS_ORIGINS = deepFreeze(["global", "partner", "quotation"] as const);
export type PaxTiersOrigin = (typeof PAX_TIERS_ORIGINS)[number];
export const PAX_TIERS_ORIGIN_LABEL: Record<PaxTiersOrigin, string> = deepFreeze({
  global: "Global default", partner: "Partner default", quotation: "Quotation override",
});
export const isPaxTiersOrigin = (v: unknown): v is PaxTiersOrigin =>
  typeof v === "string" && (PAX_TIERS_ORIGINS as readonly string[]).includes(v);

/* ---- canonical resolution (LEG-009) ---- */
export interface ResolvePaxTiersInput {
  readonly globalDefault: readonly Tier[];
  readonly partnerSetup?: readonly Tier[] | null;
  readonly quotationOverride?: readonly Tier[] | null;
}
export interface ResolvedPaxTiers { readonly tiers: Tier[]; readonly origin: PaxTiersOrigin; }

/** Precedence: explicit quotation override → partner full setup → global default.
 *  Every level is a COMPLETE replacement. Result is a deep copy (inputs never aliased or
 *  mutated); array order and duplicate rows are preserved verbatim. No pricing math here. */
export function resolvePaxTiers(input: ResolvePaxTiersInput): ResolvedPaxTiers {
  if (input.quotationOverride && input.quotationOverride.length > 0) {
    return { tiers: structuredClone(input.quotationOverride) as Tier[], origin: "quotation" };
  }
  if (input.partnerSetup && input.partnerSetup.length > 0) {
    return { tiers: structuredClone(input.partnerSetup) as Tier[], origin: "partner" };
  }
  return { tiers: structuredClone(input.globalDefault) as Tier[], origin: "global" };
}

/* ---- strict row validation (shared by tenant config + partner setups) ---- */

/** Coerce ONE tier row; null = invalid row. Bounds identical to the pre-S3 tenant-config rule
 *  (pax int 1..500, vehicle from VEH_CAP, pct 0..100, pp 0..10000, note trimmed to 60). */
export function coercePaxTierRow(raw: unknown): Tier | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const pax = Number(o.pax);
  const veh = String(o.veh ?? "");
  const pct = Number(o.pct);
  const pp = Number(o.pp);
  if (!Number.isInteger(pax) || pax < 1 || pax > PAX_TIER_PAX_MAX) return null;
  if (!(veh in VEH_CAP)) return null;
  if (!Number.isFinite(pct) || pct < 0 || pct > PAX_TIER_PCT_MAX) return null;
  if (!Number.isFinite(pp) || pp < 0 || pp > PAX_TIER_PP_MAX) return null;
  const note = typeof o.note === "string" ? o.note.trim().slice(0, PAX_TIER_NOTE_MAX) : "";
  return { pax, veh: veh as Tier["veh"], pct, pp, ...(note ? { note } : {}) };
}

/** READ-side parse of partner.default_pax_tiers: null/absent/non-array/empty → null (= the
 *  partner INHERITS the global default); otherwise valid rows in stored order (invalid rows
 *  dropped, capped at 10). Duplicates and order are preserved. Never throws. */
export function parsePartnerPaxTiers(raw: unknown): Tier[] | null {
  if (!Array.isArray(raw)) return null;
  const rows = raw.map(coercePaxTierRow).filter((t): t is Tier => t !== null).slice(0, PAX_TIERS_MAX);
  return rows.length > 0 ? rows : null;
}

/** WRITE-side validation for a partner full setup (server action). Unlike the tolerant read,
 *  EVERY row must be valid — nothing is silently dropped on save. Throws human messages.
 *  `null` (remove the custom setup → inherit global) is allowed and returned as-is. */
export function validatePartnerPaxTiersInput(raw: unknown): Tier[] | null {
  if (raw === null || raw === undefined) return null;
  if (!Array.isArray(raw)) throw new Error("Tier setup must be a list of rows.");
  if (raw.length < 1) throw new Error("A custom setup needs at least one row — or remove it to inherit the global default.");
  if (raw.length > PAX_TIERS_MAX) throw new Error(`At most ${PAX_TIERS_MAX} tier rows are allowed.`);
  return raw.map((r, i) => {
    const t = coercePaxTierRow(r);
    if (!t) throw new Error(`Tier row ${i + 1} is invalid — check pax (1–${PAX_TIER_PAX_MAX}), vehicle, markup % (0–${PAX_TIER_PCT_MAX}) and /pp (0–${PAX_TIER_PP_MAX}).`);
    return t;
  });
}

/* ---- shared row operations for the tier editors (Pricing / Quotation / Partner) ----
 * Per-tier SELL overrides are keyed by array index ("t<i>") in the quotation snapshot, so every
 * structural operation must remap those keys to stay aligned (same rule the Quote editor already
 * used for removal). All ops are pure: they return NEW state and never mutate their inputs. */

export interface TierRowsState {
  readonly tiers: readonly Tier[];
  readonly overrides: Readonly<Record<string, number>>;
}

const remapOverrides = (
  overrides: Readonly<Record<string, number>>,
  map: (idx: number) => number | null,
): Record<string, number> => {
  const nx: Record<string, number> = {};
  for (const key of Object.keys(overrides)) {
    if (!/^t\d+$/.test(key)) continue;
    const to = map(Number(key.slice(1)));
    if (to !== null) nx["t" + to] = overrides[key];
  }
  return nx;
};

/** Append a new row (defaults mirror the existing editors' add action). */
export function addTierRow(s: TierRowsState, row?: Tier): TierRowsState {
  const t: Tier = row ? structuredClone(row) : { pax: 10, veh: "sprinter", pct: 0, pp: 0, note: "" };
  return { tiers: [...structuredClone(s.tiers as Tier[]), t], overrides: { ...s.overrides } };
}

/** Remove row i; overrides above shift down (existing Quote rule, now shared). */
export function removeTierRow(s: TierRowsState, i: number): TierRowsState {
  if (i < 0 || i >= s.tiers.length) return { tiers: structuredClone(s.tiers as Tier[]), overrides: { ...s.overrides } };
  return {
    tiers: structuredClone(s.tiers as Tier[]).filter((_, k) => k !== i),
    overrides: remapOverrides(s.overrides, (idx) => (idx === i ? null : idx > i ? idx - 1 : idx)),
  };
}

/** Duplicate row i (identical values are allowed — LEG-009). The copy is inserted at i+1 with
 *  NO sell override of its own; overrides at indexes > i shift up by one. */
export function duplicateTierRow(s: TierRowsState, i: number): TierRowsState {
  if (i < 0 || i >= s.tiers.length) return { tiers: structuredClone(s.tiers as Tier[]), overrides: { ...s.overrides } };
  const tiers = structuredClone(s.tiers as Tier[]);
  tiers.splice(i + 1, 0, structuredClone(tiers[i]));
  return {
    tiers,
    overrides: remapOverrides(s.overrides, (idx) => (idx > i ? idx + 1 : idx)),
  };
}

/** Move row i one step up (dir -1) or down (dir +1); the two sell overrides swap with the rows. */
export function moveTierRow(s: TierRowsState, i: number, dir: -1 | 1): TierRowsState {
  const j = i + dir;
  if (i < 0 || i >= s.tiers.length || j < 0 || j >= s.tiers.length) {
    return { tiers: structuredClone(s.tiers as Tier[]), overrides: { ...s.overrides } };
  }
  const tiers = structuredClone(s.tiers as Tier[]);
  [tiers[i], tiers[j]] = [tiers[j], tiers[i]];
  return {
    tiers,
    overrides: remapOverrides(s.overrides, (idx) => (idx === i ? j : idx === j ? i : idx)),
  };
}
