// CORE-2B B2 — pure Constructor-draft → Quote-Builder seed mapper. PURE (no React/Next/Supabase/DB/server).
//
// Turns a reusable, DATE-FREE Constructor draft (itinerary_plan + itinerary_plan_item) into the
// minimum quote seed: title + programme (ProgramDay[]) + countries + halalFriendly. It writes NO
// dates, NO hotels/stays, NO pricing and NO tourDuration — B1 derives the authoritative duration
// from the programme LENGTH once this seed is loaded into the builder. Relative imports so this
// module and its test resolve under the vitest config (which has no "@/" alias).

import { seedProgram, type ProgramDay, type ProgramCat } from "./program";

/** Allowed tour country codes — mirrors quote/actions.ts COUNTRY_CODES (kept local: pure module). */
const COUNTRY_CODES = ["AZ", "GE", "AM", "TR"] as const;

/** Minimal structural view of an itinerary_plan row the seed needs. */
export interface ConstructorPlanInput {
  name?: string | null;
  nights?: number | null;
  countries?: unknown;
  halal?: unknown;
}

/** Minimal structural view of an itinerary_plan_item row (no pricing fields are read). */
export interface ConstructorItemInput {
  day_no?: unknown;
  title?: unknown;
  type?: unknown;          // museum | activity | meal | transfer
  source_kind?: unknown;   // landmark | restaurant | custom
  note?: unknown;
  start_min?: unknown;
}

export interface ConstructorQuoteSeed {
  title: string;
  program: ProgramDay[];
  countries: string[];
  halalFriendly: boolean;
  dayCount: number; // diagnostic (tests): number of programme days created
}

const str = (v: unknown, max = 300): string => (typeof v === "string" ? v : String(v ?? "")).slice(0, max);

/** Dedupe + uppercase + keep only allowed country codes; input order preserved. */
function cleanCountries(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of v) {
    const c = String(raw ?? "").trim().toUpperCase();
    if ((COUNTRY_CODES as readonly string[]).includes(c) && !seen.has(c)) { seen.add(c); out.push(c); }
  }
  return out;
}

/** A positive integer day_no (>= 1), else null. */
function validDay(v: unknown): number | null {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 ? n : null;
}

/** nights -> empty programme days (mirrors constructor drafts.daysFromNights: 1..30 => n+1, else 0). */
function nightsToDays(nights: unknown): number {
  const n = Number(nights);
  return Number.isInteger(n) && n >= 1 && n <= 30 ? n + 1 : 0;
}

/**
 * ProgramItem category from the real Constructor item enums — never a pricing category:
 *   transfer                       -> "trans"
 *   note                           -> "note"
 *   meal | restaurant source       -> "meal"
 *   museum | activity | landmark   -> "land"
 *   anything else / unknown        -> "custom"
 */
export function catFromItem(type: unknown, sourceKind: unknown): ProgramCat {
  const t = String(type ?? "").toLowerCase();
  const s = String(sourceKind ?? "").toLowerCase();
  if (t === "transfer") return "trans";
  if (t === "note") return "note";                 // CORE-2C: non-service programme note keeps its own category
  if (t === "meal" || s === "restaurant") return "meal";
  if (t === "museum" || t === "activity" || s === "landmark") return "land";
  return "custom";
}

/**
 * Programme day count for an imported draft:
 *   max( nights + 1 , highest valid item day_no , 1 )
 * `nights` only seeds EMPTY days; a legacy item on day 32 legitimately yields 32 days (a valid
 * >30-night quote that B1 warns on). No clamping to 30.
 */
export function draftDayCount(nights: unknown, items: ReadonlyArray<ConstructorItemInput>): number {
  let maxItemDay = 0;
  for (const it of items ?? []) {
    const d = validDay(it.day_no);
    if (d !== null && d > maxItemDay) maxItemDay = d;
  }
  return Math.max(nightsToDays(nights), maxItemDay, 1);
}

/** Pure map of a Constructor draft (+ its items) into the minimum quote seed. Never mutates input. */
export function constructorSeedFromDraft(
  plan: ConstructorPlanInput,
  items: ReadonlyArray<ConstructorItemInput>,
): ConstructorQuoteSeed {
  const list = items ?? [];
  const dayCount = draftDayCount(plan?.nights ?? null, list);
  const program: ProgramDay[] = seedProgram(dayCount); // [{ title:"Day K", items:[] }] — quote convention

  // Stable deterministic order: day_no, then start_min, then original index (matches the DB query).
  const ordered = list
    .map((it, idx) => ({ it, idx }))
    .filter(({ it }) => validDay(it.day_no) !== null && str(it.title, 200).trim() !== "")
    .sort((a, b) => {
      const da = validDay(a.it.day_no)!, db = validDay(b.it.day_no)!;
      if (da !== db) return da - db;
      const sa = Number(a.it.start_min), sb = Number(b.it.start_min);
      const na = Number.isFinite(sa) ? sa : 0, nb = Number.isFinite(sb) ? sb : 0;
      if (na !== nb) return na - nb;
      return a.idx - b.idx;
    });

  for (const { it } of ordered) {
    const day = validDay(it.day_no)!;
    if (day < 1 || day > dayCount) continue; // safety — dayCount >= maxItemDay, so normally in range
    const name = str(it.title, 200).trim();
    const cat = catFromItem(it.type, it.source_kind);
    const desc = str(it.note, 600).trim();
    program[day - 1].items.push(desc ? { cat, name, desc } : { cat, name });
  }

  return {
    title: str(plan?.name, 160).trim(),
    program,
    countries: cleanCountries(plan?.countries),
    halalFriendly: Boolean(plan?.halal),
    dayCount,
  };
}
