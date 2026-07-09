// P2-CORE-1 — reservation "truth" (group lifecycle) — PURE, no DB. Tested in truth.test.ts.
//
// Owner decisions (PR #17 plan, D1–D8 + §8): quote pax tiers are commercial options only;
// the reservation NEVER auto-selects the first/default tier; documents and the card use the
// fallback chain actual → expected → selected tier → visible "not selected" placeholder;
// DURATION is counted in NIGHTS (end_date − start_date); room mix categories fixed below
// (TRPL counted separately from DBL+EXB per the standing TRPL rule).

export const ROOM_MIX_KEYS = ["SNGL", "DBL", "TWN", "DBL_EXB", "TRPL", "Other"] as const;
export type RoomMixKey = (typeof ROOM_MIX_KEYS)[number];
export type RoomMix = Record<RoomMixKey, number>;
export const ROOM_MIX_LABEL: Record<RoomMixKey, string> = {
  SNGL: "SNGL", DBL: "DBL", TWN: "TWN", DBL_EXB: "DBL+EXB", TRPL: "TRPL", Other: "Other",
};

export const ROOMING_STATUSES = ["not_received", "partial", "received", "sent_to_hotel"] as const;
export type RoomingStatus = (typeof ROOMING_STATUSES)[number];
export const ROOMING_LABEL: Record<RoomingStatus, string> = {
  not_received: "Not received", partial: "Partial", received: "Received", sent_to_hotel: "Sent to hotel",
};

export const SALES_STAGES = [
  "quote_sent", "partner_interested", "rooms_held_on_sale", "adjusting", "rooming_received", "sales_closed",
] as const;
export type SalesStage = (typeof SALES_STAGES)[number];
export const SALES_STAGE_LABEL: Record<SalesStage, string> = {
  quote_sent: "Quote sent",
  partner_interested: "Partner interested",
  rooms_held_on_sale: "Rooms held / on sale",
  adjusting: "Adjusting",
  rooming_received: "Rooming received",
  sales_closed: "Sales closed",
};

export const TRUTH_TEXT_MAX = 240;
const capText = (v: unknown, max = TRUTH_TEXT_MAX): string => String(v ?? "").trim().slice(0, max);

/** null for empty/undefined; otherwise a non-negative integer (throws on junk/negatives). */
export function nonNegIntOrNull(v: unknown, field: string): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0) throw new Error(`${field} must be a non-negative whole number.`);
  return n;
}

export function emptyRoomMix(): RoomMix {
  return { SNGL: 0, DBL: 0, TWN: 0, DBL_EXB: 0, TRPL: 0, Other: 0 };
}

/** Tolerant read (unknown → full mix, junk → 0); throws only on negative/fractional numbers. */
export function coerceRoomMix(raw: unknown): RoomMix {
  const o = (raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  const out = emptyRoomMix();
  for (const k of ROOM_MIX_KEYS) {
    const v = o[k];
    if (v === undefined || v === null || v === "") continue;
    const n = Number(v);
    if (!Number.isInteger(n) || n < 0) throw new Error(`Room mix ${ROOM_MIX_LABEL[k]} must be a non-negative whole number.`);
    out[k] = n;
  }
  return out;
}

export const roomMixTotal = (m: RoomMix): number => ROOM_MIX_KEYS.reduce((s, k) => s + m[k], 0);

export function isRoomingStatus(v: unknown): v is RoomingStatus {
  return typeof v === "string" && (ROOMING_STATUSES as readonly string[]).includes(v);
}
export function isSalesStage(v: unknown): v is SalesStage {
  return typeof v === "string" && (SALES_STAGES as readonly string[]).includes(v);
}

/* ---- duration = NIGHTS --------------------------------------------------- */

const dayUTC = (iso: string) => new Date(iso + "T00:00:00Z").getTime();
const DAY = 86400000;

/** Tour nights between start and end dates (calendar nights). null when either date is
 *  missing or the range is invalid. 3 nights = 17→20 Jul. Never returns "days". */
export function durationNights(startDate: string | null | undefined, endDate: string | null | undefined): number | null {
  if (!startDate || !endDate) return null;
  const n = Math.round((dayUTC(endDate) - dayUTC(startDate)) / DAY);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export function durationLabel(startDate: string | null | undefined, endDate: string | null | undefined): string {
  const n = durationNights(startDate, endDate);
  if (n === null) return "—";
  return n === 1 ? "1 night" : `${n} nights`;
}

/* ---- quote tiers as OPTIONS (never auto-selected) ------------------------ */

export interface TierOption { index: number; pax: number; foc: number; label: string }

/** Commercial pax tiers offered by the quotation snapshot — for the OPTIONAL picker only.
 *  FOC = snapshot tour leaders count (applies to every tier today). Order preserved. */
export function tierOptionsFromSnapshot(snapshot: unknown): TierOption[] {
  const s = (snapshot ?? {}) as { results?: { pax?: unknown; label?: unknown }[]; leaders?: unknown[] };
  const foc = Array.isArray(s.leaders) ? s.leaders.length : 0;
  const out: TierOption[] = [];
  if (!Array.isArray(s.results)) return out;
  s.results.forEach((r, index) => {
    const pax = Number((r as { pax?: unknown })?.pax) || 0;
    if (pax <= 0) return;
    const extra = capText((r as { label?: unknown })?.label, 60);
    const base = foc > 0 ? `${pax}+${foc} FOC` : `${pax} pax`;
    out.push({ index, pax, foc, label: extra ? `${base} · ${extra}` : base });
  });
  return out;
}

export interface TruthOnConvert {
  selected_tier_label: string | null;
  selected_tier_pax: number | null;
  selected_tier_foc: number | null;
  expected_pax: number | null;
  expected_foc: number | null;
}

/** Conversion rule (soft-A): tierIndex null/undefined ⇒ NOTHING selected (all null — the card
 *  will show "not selected"). A provided index is validated against the snapshot's OWN tiers
 *  (client labels are never trusted); expected pax/FOC default from the tier but stay editable. */
export function buildTruthOnConvert(snapshot: unknown, tierIndex: number | null | undefined): TruthOnConvert {
  const none: TruthOnConvert = {
    selected_tier_label: null, selected_tier_pax: null, selected_tier_foc: null,
    expected_pax: null, expected_foc: null,
  };
  if (tierIndex === null || tierIndex === undefined) return none;
  const opts = tierOptionsFromSnapshot(snapshot);
  const hit = opts.find((o) => o.index === tierIndex);
  if (!hit) throw new Error("Selected pax tier is not one of this quotation's tiers.");
  return {
    selected_tier_label: hit.label, selected_tier_pax: hit.pax, selected_tier_foc: hit.foc,
    expected_pax: hit.pax, expected_foc: hit.foc,
  };
}

/* ---- pax display fallback (card + documents) ----------------------------- */

export const PAX_NOT_SELECTED = "— (not selected)";

export interface TruthPaxSource {
  actualPax?: number | null; actualFoc?: number | null;
  expectedPax?: number | null; expectedFoc?: number | null;
  selectedTierLabel?: string | null;
}
export interface PaxDisplay { label: string; source: "actual" | "expected" | "tier" | "none" }

/** Fallback chain (owner rule): actual → expected → selected tier → visible placeholder.
 *  NEVER derives anything from quote tiers implicitly. */
export function paxDisplay(t: TruthPaxSource, travelersCount = 0): PaxDisplay {
  const fmt = (pax: number, foc: number | null | undefined) =>
    `${pax}${foc && foc > 0 ? `+${foc} FOC` : ""}`;
  const withNames = (label: string, pax: number | null) =>
    pax != null && travelersCount > 0 ? `${label} · names ${travelersCount}/${pax}` : label;

  if (t.actualPax != null) return { label: withNames(fmt(t.actualPax, t.actualFoc), t.actualPax), source: "actual" };
  if (t.expectedPax != null)
    return { label: withNames(`${fmt(t.expectedPax, t.expectedFoc)} (expected)`, t.expectedPax), source: "expected" };
  const tier = capText(t.selectedTierLabel, 80);
  if (tier) return { label: `${tier} (quoted)`, source: "tier" };
  return { label: PAX_NOT_SELECTED, source: "none" };
}

/* ---- block log (append-only adjustment notes) ---------------------------- */

export interface BlockLogEntry { at: string; by: string; note: string }
export const BLOCK_LOG_MAX = 100;

export function coerceBlockLog(raw: unknown): BlockLogEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((e) => e && typeof e === "object" && !Array.isArray(e))
    .map((e) => {
      const o = e as Record<string, unknown>;
      return { at: capText(o.at, 40), by: capText(o.by, 80), note: capText(o.note, TRUTH_TEXT_MAX) };
    })
    .filter((e) => e.note.length > 0)
    .slice(-BLOCK_LOG_MAX);
}

/** Append-only: never rewrites existing entries; caps length at BLOCK_LOG_MAX (oldest dropped). */
export function appendBlockLog(raw: unknown, note: string, by: string, atISO: string): BlockLogEntry[] {
  const cur = coerceBlockLog(raw);
  const n = capText(note);
  if (!n) return cur;
  return [...cur, { at: capText(atISO, 40), by: capText(by, 80), note: n }].slice(-BLOCK_LOG_MAX);
}

/* ---- edit patch validation (server action uses this) --------------------- */

export interface TruthPatch {
  selected_tier_label?: string | null; selected_tier_pax?: number | null; selected_tier_foc?: number | null;
  expected_pax?: number | null; expected_foc?: number | null; expected_pax_note?: string | null;
  rooming_status?: RoomingStatus; actual_pax?: number | null; actual_foc?: number | null;
  room_mix?: RoomMix; held_rooms_summary?: string | null; released_rooms_note?: string | null;
  sales_stage?: SalesStage; end_date?: string | null;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Validates + normalizes a partial edit from the card. Unknown keys are dropped.
 *  Throws with a human message on bad values. */
export function validateTruthPatch(raw: Record<string, unknown>): TruthPatch {
  const p: TruthPatch = {};
  if ("selected_tier_label" in raw) p.selected_tier_label = capText(raw.selected_tier_label, 80) || null;
  for (const k of ["selected_tier_pax", "selected_tier_foc", "expected_pax", "expected_foc", "actual_pax", "actual_foc"] as const) {
    if (k in raw) p[k] = nonNegIntOrNull(raw[k], k.replace(/_/g, " "));
  }
  if ("expected_pax_note" in raw) p.expected_pax_note = capText(raw.expected_pax_note) || null;
  if ("rooming_status" in raw) {
    if (!isRoomingStatus(raw.rooming_status)) throw new Error("Invalid rooming status.");
    p.rooming_status = raw.rooming_status;
  }
  if ("sales_stage" in raw) {
    if (!isSalesStage(raw.sales_stage)) throw new Error("Invalid sales stage.");
    p.sales_stage = raw.sales_stage;
  }
  if ("room_mix" in raw) p.room_mix = coerceRoomMix(raw.room_mix);
  if ("held_rooms_summary" in raw) p.held_rooms_summary = capText(raw.held_rooms_summary) || null;
  if ("released_rooms_note" in raw) p.released_rooms_note = capText(raw.released_rooms_note) || null;
  if ("end_date" in raw) {
    const v = capText(raw.end_date, 10);
    if (v && !DATE_RE.test(v)) throw new Error("End date must be YYYY-MM-DD.");
    p.end_date = v || null;
  }
  return p;
}
