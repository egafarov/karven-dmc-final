// S4b / LEG-011 — Itinerary auto-notes (provenance-aware derivation + 3-way merge). PURE: no DB /
// React / Next / Supabase. Tested in itineraryAutoNotes.test.ts. Reuses the CORE-2C programme-note
// presets/normalization as the single source of truth for wording and text rules (no duplicated
// templates or max-length). Relative imports keep it resolvable under the vitest config (no "@/").
//
// What it does:
//   deriveAutoNotes(items)      -> the Overnight/Return notes the plan structure implies, using ONLY
//                                  city data already present on items (never fabricates a place; no
//                                  airport/flight data). At most one auto note per day: Overnight in
//                                  <city> for every day before the last, Return to <city> for the last.
//   computeAutoHash(title)      -> deterministic, dependency-free content fingerprint of a note title,
//                                  used to detect whether an auto row was later hand-edited.
//   computeAutoNoteApplicationPlan(items, derived)
//                               -> the 3-way merge / operator-confirmation plan: what to insert,
//                                  refresh, or remove, and which human-edited auto rows are CONFLICTS
//                                  that must never be silently overwritten.
//   autoNoteToPlanItemInput(note) -> the persistence-ready fields for a derived note (origin='auto').
//
// Design note (delete-all+insert persistence): itinerary_plan_item has no stable row identity across
// saves, so the merge is keyed by (day_no + provenance), not row id. An auto row is "unedited" iff the
// fingerprint of its CURRENT title still equals its stored auto_hash; any mismatch, or origin='manual',
// makes it human-owned and protected.

import { NOTE_TYPE, CUSTOM_SOURCE_KIND, getNotePreset, resolveCityTemplate } from "./programmeItems";

export const AUTO_ORIGIN = "auto" as const;
export const MANUAL_ORIGIN = "manual" as const;
export type ItemOrigin = typeof AUTO_ORIGIN | typeof MANUAL_ORIGIN;
export type AutoNoteRole = "overnight" | "return";

/** Version prefix for the fingerprint. Ordinary wording changes need NO bump (derived titles change, so
 *  unedited rows simply refresh via the merge). Bump ONLY to force a global re-fingerprint — doing so
 *  makes every pristine auto row read as edited (=> conflicts, never auto-refreshed), so use deliberately. */
export const AUTO_NOTE_HASH_VERSION = "v1";

/** Auto notes (overnight/return) sort to the END of their day in any start_min-ordered view. */
export const AUTO_NOTE_START_MIN = 1439; // 23:59

/** Owner-authored templates, pulled from the CORE-2C presets so wording lives in ONE place. */
export const OVERNIGHT_TEMPLATE = getNotePreset("overnight_in_city").label; // "Overnight in {city}"
export const RETURN_TEMPLATE = getNotePreset("return_to_city").label;       // "Return to {city}"

const normText = (s: unknown): string => String(s ?? "").replace(/\s+/g, " ").trim();
const dayNoOf = (x: unknown): number => Math.max(1, Math.round(Number(x) || 1));

/** One 32-bit FNV-1a pass (Number-only via Math.imul; no BigInt literals — the tsconfig target predates
 *  ES2020). Hashes each UTF-16 unit as two bytes for determinism across Node + browser. */
function fnv1a32(s: string, seed: number): number {
  let h = seed >>> 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h = Math.imul(h ^ (c & 0xff), 0x01000193) >>> 0;
    h = Math.imul(h ^ ((c >> 8) & 0xff), 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** 16 lowercase hex chars = two decorrelated 32-bit FNV-1a passes. NOT cryptographic — it only needs to
 *  change when the visible title changes, to flag operator edits. Deterministic across Node + browser. */
function fnv1a64Hex(s: string): string {
  const a = fnv1a32(s, 0x811c9dc5);
  const b = fnv1a32(s, 0x7ee3623b);
  return a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0");
}

/** Fingerprint a note title (whitespace-normalized + version-prefixed). Pure + synchronous. */
export function computeAutoHash(title: string): string {
  return fnv1a64Hex(`${AUTO_NOTE_HASH_VERSION}|${normText(title)}`);
}

/** Read view of a persisted/local plan item — only the columns derivation + merge need. */
export interface AutoNoteItemView {
  dayNo: number;
  city?: string | null;
  startMin?: number | null;
  title?: string | null;
  type?: string | null;
  sourceKind?: string | null;
  origin?: string | null;
  autoHash?: string | null;
}

export interface DerivedAutoNote {
  dayNo: number;
  role: AutoNoteRole;
  title: string;
  hash: string;
}

/** City where a day ENDS = the last non-empty city among that day's items, ordered by (startMin asc,
 *  then original position). Days with no city are absent from the map (=> no auto note is fabricated). */
function endCityByDay(items: AutoNoteItemView[]): Map<number, string> {
  const buckets = new Map<number, { city: string; startMin: number; idx: number }[]>();
  items.forEach((it, idx) => {
    const city = normText(it.city);
    if (!city) return;
    const d = dayNoOf(it.dayNo);
    let arr = buckets.get(d);
    if (!arr) { arr = []; buckets.set(d, arr); }
    arr.push({ city, startMin: Number(it.startMin) || 0, idx });
  });
  const out = new Map<number, string>();
  for (const [d, arr] of buckets) {
    const sorted = [...arr].sort((a, b) => a.startMin - b.startMin || a.idx - b.idx);
    out.set(d, sorted[sorted.length - 1].city);
  }
  return out;
}

/** Derive the Overnight/Return auto notes implied by the plan's day structure + item cities. At most
 *  one per day. Never fabricates: a day with no derivable city yields no note. Deterministic. */
export function deriveAutoNotes(items: AutoNoteItemView[]): DerivedAutoNote[] {
  const list = Array.isArray(items) ? items : [];
  if (!list.length) return [];
  const lastDay = Math.max(...list.map((it) => dayNoOf(it.dayNo)));
  const cityByDay = endCityByDay(list);
  const out: DerivedAutoNote[] = [];
  // Iterate only days that actually have a city (bounded by item count, never by a large day_no value).
  // Role is positional: the last day of the plan (== lastDay) is Return, every earlier day is Overnight.
  // NOTE: if the plan's last day has no derivable city, no Return note is emitted (conservative — the
  // engine never fabricates a place). That derivation-semantics choice is flagged for owner review.
  for (const d of [...cityByDay.keys()].sort((a, b) => a - b)) {
    const city = cityByDay.get(d) ?? "";
    if (!city) continue;
    const role: AutoNoteRole = d < lastDay ? "overnight" : "return";
    const template = role === "overnight" ? OVERNIGHT_TEMPLATE : RETURN_TEMPLATE;
    let title: string;
    try { title = resolveCityTemplate(template, city); } catch { continue; }
    out.push({ dayNo: d, role, title, hash: computeAutoHash(title) });
  }
  return out;
}

export type ConflictReason = "edited-auto" | "orphan-edited-auto";
export interface AutoNoteConflict { item: AutoNoteItemView; desired: DerivedAutoNote | null; reason: ConflictReason; }
export interface AutoNoteRefresh { from: AutoNoteItemView; to: DerivedAutoNote; }
export interface AutoNoteApplicationPlan {
  toInsert: DerivedAutoNote[];
  toRefresh: AutoNoteRefresh[];
  toRemove: AutoNoteItemView[];
  conflicts: AutoNoteConflict[];
  unchanged: number;
}

const isNote = (it: AutoNoteItemView): boolean => String(it.type) === NOTE_TYPE;
const isManagedAuto = (it: AutoNoteItemView): boolean => isNote(it) && String(it.origin) === AUTO_ORIGIN;

/** An auto row is unedited iff the fingerprint of its CURRENT title still equals its stored auto_hash.
 *  Manual rows and auto rows with a missing/mismatched fingerprint are human-owned (never unedited). */
export function isUneditedAuto(it: AutoNoteItemView): boolean {
  if (!isManagedAuto(it)) return false;
  const stored = typeof it.autoHash === "string" ? it.autoHash : "";
  if (!stored) return false;
  return computeAutoHash(String(it.title ?? "")) === stored;
}

/**
 * 3-way merge / operator-confirmation plan. Keyed by day_no (at most one auto note per day). For each
 * day: unedited auto rows are system-owned (refresh to the desired note, or remove when the plan no
 * longer implies one); human-edited auto rows are surfaced as CONFLICTS and NEVER overwritten; a
 * desired note already covered by a manual note (same title) is left as-is. Non-conflicting inserts /
 * refreshes / removes are safe to apply; conflicts require explicit operator resolution.
 */
export function computeAutoNoteApplicationPlan(
  items: AutoNoteItemView[],
  derived: DerivedAutoNote[],
): AutoNoteApplicationPlan {
  const plan: AutoNoteApplicationPlan = { toInsert: [], toRefresh: [], toRemove: [], conflicts: [], unchanged: 0 };
  const list = Array.isArray(items) ? items : [];
  const desiredByDay = new Map<number, DerivedAutoNote>();
  for (const d of derived ?? []) if (!desiredByDay.has(d.dayNo)) desiredByDay.set(d.dayNo, d);

  const autoByDay = new Map<number, AutoNoteItemView[]>();
  const manualNoteTitles = new Map<number, Set<string>>();
  for (const it of list) {
    const d = dayNoOf(it.dayNo);
    if (isManagedAuto(it)) {
      let arr = autoByDay.get(d); if (!arr) { arr = []; autoByDay.set(d, arr); }
      arr.push(it);
    } else if (isNote(it)) {
      let set = manualNoteTitles.get(d); if (!set) { set = new Set(); manualNoteTitles.set(d, set); }
      set.add(normText(it.title).toLowerCase());
    }
  }

  const days = [...new Set<number>([...desiredByDay.keys(), ...autoByDay.keys()])].sort((a, b) => a - b);
  for (const d of days) {
    const desired = desiredByDay.get(d) ?? null;
    const autos = autoByDay.get(d) ?? [];
    const unedited = autos.filter(isUneditedAuto);
    const edited = autos.filter((a) => !isUneditedAuto(a));
    // Human-edited auto rows are ALWAYS protected (surfaced as conflicts, never overwritten).
    for (const a of edited) plan.conflicts.push({ item: a, desired, reason: desired ? "edited-auto" : "orphan-edited-auto" });
    if (desired) {
      if (unedited.length >= 1) {
        const canonical = unedited[0];
        if (normText(canonical.title) === normText(desired.title)) plan.unchanged++;
        else plan.toRefresh.push({ from: canonical, to: desired });
        for (const extra of unedited.slice(1)) plan.toRemove.push(extra); // dedupe stray system rows
      } else if (edited.length === 0) {
        const manualHas = (manualNoteTitles.get(d) ?? new Set<string>()).has(normText(desired.title).toLowerCase());
        if (manualHas) plan.unchanged++;
        else plan.toInsert.push(desired);
      }
      // else: slot held by a protected human-edited auto -> do not insert a duplicate.
    } else {
      for (const a of unedited) plan.toRemove.push(a); // orphaned unedited system rows are safe to drop
    }
  }
  return plan;
}

export interface AutoNotePlanItemInput {
  dayNo: number;
  title: string;
  type: typeof NOTE_TYPE;
  sourceKind: typeof CUSTOM_SOURCE_KIND;
  sourceId: null;
  fee: 0;
  startMin: number;
  origin: typeof AUTO_ORIGIN;
  autoHash: string;
}

/** Persistence-ready fields for a derived note (origin='auto' + its fingerprint). The save layer adds
 *  tenant/plan and normalizes; this never carries a price or a supplier. start_min sorts it to end-of-day. */
export function autoNoteToPlanItemInput(note: DerivedAutoNote): AutoNotePlanItemInput {
  return {
    dayNo: note.dayNo, title: note.title, type: NOTE_TYPE, sourceKind: CUSTOM_SOURCE_KIND,
    sourceId: null, fee: 0, startMin: AUTO_NOTE_START_MIN, origin: AUTO_ORIGIN, autoHash: note.hash,
  };
}

export interface AutoNotePlanSummary {
  insert: number; refresh: number; remove: number; conflicts: number; unchanged: number;
  hasConflicts: boolean; hasChanges: boolean;
}

/** Compact counts for the operator confirmation prompt. hasChanges excludes conflicts (which are never
 *  auto-applied); hasConflicts drives the "needs your decision" surface. */
export function summarizeAutoNotePlan(plan: AutoNoteApplicationPlan): AutoNotePlanSummary {
  const insert = plan.toInsert.length, refresh = plan.toRefresh.length;
  const remove = plan.toRemove.length, conflicts = plan.conflicts.length;
  return {
    insert, refresh, remove, conflicts, unchanged: plan.unchanged,
    hasConflicts: conflicts > 0, hasChanges: insert + refresh + remove > 0,
  };
}
