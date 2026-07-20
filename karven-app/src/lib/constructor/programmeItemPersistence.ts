// P2-CORE-2C B2 — pure normalization of a Constructor plan item into its persisted itinerary_plan_item
// shape. PURE (no DB / React / Next / Supabase). Tested in programmeItemPersistence.test.ts and used by
// constructor/actions.ts savePlanItems() before inserting rows.
//
// It preserves the EXACT existing mapping for catalogue/service rows (landmark, restaurant, transfer,
// legacy custom activity/museum) and adds strict invariants for the two CORE-2C supplier-less content
// items — typical_meal (custom+meal) and programme_note (custom+note): source_id=null, fee=0,
// currency="USD", with 'note' never coerced to 'activity'. Incompatible new-semantic combinations are
// REJECTED as a structured failure (never silently reinterpreted). Relative imports keep it resolvable
// under the vitest config (no "@/" alias), matching drafts.ts / programmeItems.ts / constructorImport.ts.

import { cap, nonNeg, oneOf } from "../validate";
import { CUSTOM_SOURCE_KIND, MEAL_TYPE, NOTE_TYPE, NEUTRAL_CURRENCY, normalizeProgrammeText } from "./programmeItems";

/** Server allowlists. PLAN_ITEM_TYPES adds 'note' (storable since migration 0063); source_kind unchanged. */
export const PLAN_ITEM_KINDS = ["landmark", "restaurant", "custom"] as const;
export const PLAN_ITEM_TYPES = ["museum", "activity", "meal", "transfer", "note"] as const;
/** Provenance allowlist (migration 0072). 'manual' = operator-authored (default); 'auto' = system-derived. */
export const PLAN_ITEM_ORIGINS = ["manual", "auto"] as const;

/** Loose structural view of the action's PlanItemInput (kept independent so this pure module never imports
 *  the "use server" action). The action's PlanItemInput is structurally assignable to this. */
export interface PlanItemInputLike {
  dayNo?: number; sourceKind?: string; sourceId?: string | null; title?: string; type?: string;
  startMin?: number; durationMin?: number; fee?: number; currency?: string; city?: string;
  closedDays?: number[]; note?: string; origin?: string; autoHash?: string | null;
}

/** Item-derived columns of an itinerary_plan_item row (tenant_id / plan_id are added by the action). */
export interface PlanItemRow {
  day_no: number; source_kind: string; source_id: string | null; title: string; type: string;
  start_min: number; duration_min: number; fee: number; currency: string; city: string | null;
  closed_days: number[]; note: string | null; origin: string; auto_hash: string | null;
}

export type NormalizeResult = { ok: true; row: PlanItemRow } | { ok: false; reason: string };

const intNN = (x: unknown): number => Math.max(0, Math.round(Number(x) || 0));
const dayNoOf = (x: unknown): number => Math.max(1, Math.round(Number(x) || 1));
const cleanDays = (v: unknown): number[] =>
  Array.isArray(v) ? [...new Set(v.map((d) => Number(d)).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))] : [];

/**
 * Convert one raw action item into its exact persisted row, or a structured validation failure.
 * Deterministic; never mutates the input. Service/catalogue rows keep their existing mapping; the two
 * supplier-less semantic items enforce the locked representation.
 */
export function normalizePlanItemForPersistence(input: PlanItemInputLike): NormalizeResult {
  const source_kind = oneOf(input.sourceKind, PLAN_ITEM_KINDS, CUSTOM_SOURCE_KIND);
  const type = oneOf(input.type, PLAN_ITEM_TYPES, "activity");
  const source_id: string | null = (input.sourceId || null) as string | null;
  const fee = nonNeg(input.fee);
  // Provenance (0072): default 'manual'; a 'manual' row never keeps an auto_hash. 'auto' is valid ONLY on
  // a supplier-less custom note (the derivation target) — every other row kind is coerced back to 'manual'
  // so the "only notes are auto" invariant is enforced at the write, not merely by convention.
  const isCustomNote = source_kind === CUSTOM_SOURCE_KIND && type === NOTE_TYPE;
  const origin = isCustomNote ? oneOf(input.origin, PLAN_ITEM_ORIGINS, "manual") : "manual";
  const auto_hash: string | null = origin === "auto" ? (cap(input.autoHash, 64) || null) : null;

  // The two NEW supplier-less content items. A real restaurant is source_kind="restaurant" (NOT custom),
  // so it never matches here and keeps its existing behavior in the service path below.
  const isSemanticMeal = source_kind === CUSTOM_SOURCE_KIND && type === MEAL_TYPE;
  const isSemanticNote = source_kind === CUSTOM_SOURCE_KIND && type === NOTE_TYPE;

  if (isSemanticMeal || isSemanticNote) {
    const label = isSemanticNote ? "programme_note" : "typical_meal";
    if (source_id !== null) return { ok: false, reason: `${label}_must_have_null_source` };
    if (fee !== 0) return { ok: false, reason: `${label}_must_be_zero_fee` };
    let title: string;
    try { title = normalizeProgrammeText(input.title); }
    catch { return { ok: false, reason: `invalid_${label}_title` }; }
    return { ok: true, row: {
      day_no: dayNoOf(input.dayNo), source_kind: CUSTOM_SOURCE_KIND, source_id: null, title, type,
      start_min: intNN(input.startMin), duration_min: intNN(input.durationMin),
      fee: 0, currency: NEUTRAL_CURRENCY,
      city: cap(input.city, 80) || null, closed_days: cleanDays(input.closedDays), note: cap(input.note, 300) || null,
      origin, auto_hash,
    } };
  }

  // A 'note' type with a non-custom source_kind is contradictory — reject rather than persist a mislabeled
  // note, and never fall back to 'activity'.
  if (type === NOTE_TYPE) return { ok: false, reason: "note_requires_custom_source_kind" };

  // Existing service / catalogue rows — EXACT current mapping (coercive, no throw).
  return { ok: true, row: {
    day_no: dayNoOf(input.dayNo), source_kind, source_id, title: cap(input.title, 160), type,
    start_min: intNN(input.startMin), duration_min: intNN(input.durationMin),
    fee, currency: cap(input.currency, 8) || "USD",
    city: cap(input.city, 80) || null, closed_days: cleanDays(input.closedDays), note: cap(input.note, 300) || null,
    origin, auto_hash,
  } };
}
