// P2-CORE-2C B1 — Programme content foundation (PURE: no DB / React / Next / Supabase / server actions).
// Tested in programmeItems.test.ts.
//
// Beyond catalogue services (landmarks, real restaurants, transfers), the Constructor's sales-stage
// programme can hold two supplier-less content items the owner authors by hand:
//   - typical_meal   (AQA-026): a "typical" meal descriptor — Local dinner, Asian lunch, ... — with NO real
//                    restaurant/supplier. Persists as source_kind="custom", type="meal", source_id=null.
//   - programme_note (AQA-027): a non-service narrative line — Free time, Overnight in <city>, ... — with no
//                    supplier and no price. Persists as source_kind="custom", type="note", source_id=null.
//
// Neither carries a price (fee 0) or supplier identity. The "note" type became storable via migration 0063
// (itinerary_plan_item.type CHECK now allows 'note'). This module is pure logic + a narrow normalized shape
// for a later persistence step (B2); it performs NO persistence and edits no UI. Relative imports keep it
// resolvable under the vitest config (no "@/" alias), matching drafts.ts / constructorImport.ts.

/** Semantic classification of a programme item. */
export type ProgrammeItemKind = "service" | "typical_meal" | "programme_note" | "unknown";

/** Persisted-column values locked by the owner. Mirror the itinerary_plan_item CHECKs
 *  (source_kind in landmark|restaurant|custom [0048]; type in museum|activity|meal|transfer|note [0048+0063]). */
export const CUSTOM_SOURCE_KIND = "custom" as const;
export const MEAL_TYPE = "meal" as const;
export const NOTE_TYPE = "note" as const;
export const NEUTRAL_CURRENCY = "USD" as const;

/** Max length for the visible programme text. Aligned with savePlanItems' `cap(i.title, 160)` in
 *  constructor/actions.ts: the server truncates title at 160, so this pure layer treats >160 as invalid and
 *  REJECTS it (never silently truncates). See report section 14. */
export const PROGRAMME_ITEM_TEXT_MAX = 160;

/** Narrow shape a future persistence step (B2) maps into a plan-item row. Deliberately excludes
 *  day/order/date/hotel/pricing-total/supplier/tenant/office/quotation/UI concerns. */
export interface PersistedProgrammeItemFields {
  title: string;
  source_kind: typeof CUSTOM_SOURCE_KIND;
  type: typeof MEAL_TYPE | typeof NOTE_TYPE;
  source_id: null;
  fee: 0;
  currency: typeof NEUTRAL_CURRENCY;
}

/** Factory output: the persistence fields plus the semantic tag (semanticKind is NOT a persisted column). */
export interface ProgrammeItemDraft extends PersistedProgrammeItemFields {
  semanticKind: "typical_meal" | "programme_note";
}

export interface MealPresetDef { readonly id: string; readonly label: string; }
export interface NotePresetDef { readonly id: string; readonly label: string; readonly requiresCity: boolean; }

function deepFreeze<T>(o: T): T {
  if (o && typeof o === "object") {
    for (const v of Object.values(o as Record<string, unknown>)) deepFreeze(v);
    Object.freeze(o);
  }
  return o;
}

/** Typical-meal starter presets (AQA-026). Free text is also supported via makeTypicalMeal(). */
export const MEAL_PRESETS: readonly MealPresetDef[] = deepFreeze([
  { id: "breakfast", label: "Breakfast" },
  { id: "lunch", label: "Lunch" },
  { id: "dinner", label: "Dinner" },
  { id: "asian_lunch", label: "Asian lunch" },
  { id: "local_lunch", label: "Local lunch" },
  { id: "local_dinner", label: "Local dinner" },
  { id: "halal_lunch", label: "Halal lunch" },
  { id: "halal_dinner", label: "Halal dinner" },
  { id: "gala_dinner", label: "Gala dinner" },
  { id: "packed_lunch", label: "Packed lunch" },
]);

/** Programme-note starter presets (AQA-027). {city} presets require a city; free text also supported. */
export const NOTE_PRESETS: readonly NotePresetDef[] = deepFreeze([
  { id: "free_time", label: "Free time", requiresCity: false },
  { id: "free_time_for_shopping", label: "Free time for shopping", requiresCity: false },
  { id: "meet_with_guide", label: "Meet with your guide", requiresCity: false },
  { id: "return_to_hotel", label: "Return to hotel", requiresCity: false },
  { id: "overnight_in_city", label: "Overnight in {city}", requiresCity: true },
  { id: "return_to_city", label: "Return to {city}", requiresCity: true },
]);

export function listMealPresets(): readonly MealPresetDef[] { return MEAL_PRESETS; }
export function listNotePresets(): readonly NotePresetDef[] { return NOTE_PRESETS; }

export function getMealPreset(id: unknown): MealPresetDef {
  const found = MEAL_PRESETS.find((p) => p.id === id);
  if (!found) throw new Error(`Unknown typical-meal preset: ${String(id)}`);
  return found;
}
export function getNotePreset(id: unknown): NotePresetDef {
  const found = NOTE_PRESETS.find((p) => p.id === id);
  if (!found) throw new Error(`Unknown programme-note preset: ${String(id)}`);
  return found;
}

// ---------------------------------------------------------------------------
// Text normalization
// ---------------------------------------------------------------------------

/** Trim, collapse internal whitespace runs to one space, preserve punctuation/Unicode; reject
 *  non-string, empty/whitespace-only, and over-limit text (never truncates). Pure. */
export function normalizeProgrammeText(raw: unknown): string {
  if (typeof raw !== "string") throw new Error("Programme text must be a string.");
  const text = raw.replace(/\s+/g, " ").trim();
  if (text === "") throw new Error("Programme text must not be empty.");
  if (text.length > PROGRAMME_ITEM_TEXT_MAX) {
    throw new Error(`Programme text exceeds ${PROGRAMME_ITEM_TEXT_MAX} characters.`);
  }
  return text;
}

/** Resolve a {city} note template into final plain text. Requires a non-empty city; trims + collapses
 *  city whitespace; never returns unresolved "{city}". Pure. */
export function resolveCityTemplate(template: string, city: unknown): string {
  const cleanCity = typeof city === "string" ? city.replace(/\s+/g, " ").trim() : "";
  if (cleanCity === "") throw new Error("This note requires a non-empty city.");
  const rendered = template.split("{city}").join(cleanCity);
  if (rendered.includes("{city}")) throw new Error("City placeholder left unresolved.");
  return normalizeProgrammeText(rendered);
}

// ---------------------------------------------------------------------------
// Factories -> normalized future-persistence drafts
// ---------------------------------------------------------------------------

function mealDraft(title: string): ProgrammeItemDraft {
  return { semanticKind: "typical_meal", title, source_kind: CUSTOM_SOURCE_KIND, type: MEAL_TYPE, source_id: null, fee: 0, currency: NEUTRAL_CURRENCY };
}
function noteDraft(title: string): ProgrammeItemDraft {
  return { semanticKind: "programme_note", title, source_kind: CUSTOM_SOURCE_KIND, type: NOTE_TYPE, source_id: null, fee: 0, currency: NEUTRAL_CURRENCY };
}

/** Typical meal from free text (AQA-026). */
export function makeTypicalMeal(text: unknown): ProgrammeItemDraft { return mealDraft(normalizeProgrammeText(text)); }
/** Typical meal from a starter preset id. */
export function makeTypicalMealFromPreset(presetId: unknown): ProgrammeItemDraft {
  return mealDraft(normalizeProgrammeText(getMealPreset(presetId).label));
}

/** Programme note from free text (AQA-027). */
export function makeProgrammeNote(text: unknown): ProgrammeItemDraft { return noteDraft(normalizeProgrammeText(text)); }
/** Programme note from a starter preset id (+ city for {city} presets). */
export function makeProgrammeNoteFromPreset(presetId: unknown, city?: unknown): ProgrammeItemDraft {
  const preset = getNotePreset(presetId);
  const title = preset.requiresCity ? resolveCityTemplate(preset.label, city) : normalizeProgrammeText(preset.label);
  return noteDraft(title);
}

/** Strip the semantic tag -> exactly the persisted plan-item fields a later step (B2) will write. */
export function toPersistedFields(d: ProgrammeItemDraft): PersistedProgrammeItemFields {
  return { title: d.title, source_kind: d.source_kind, type: d.type, source_id: d.source_id, fee: d.fee, currency: d.currency };
}

// ---------------------------------------------------------------------------
// Persisted-row classification (read-only; never mutates the row)
// ---------------------------------------------------------------------------

/** Minimal read view of a persisted itinerary_plan_item row (only the discriminating columns). */
export interface PersistedItemRowView { source_kind?: unknown; type?: unknown; source_id?: unknown; }

const asStr = (v: unknown): string => (typeof v === "string" ? v : "");
const hasRealSource = (v: unknown): boolean => v != null && String(v).trim() !== "";

/**
 * Classify a persisted row WITHOUT mutating it.
 *   landmark / restaurant source_kind        -> service (catalogue-backed supplier rows)
 *   custom + transfer | activity | museum    -> service (transfers + legacy custom activities)
 *   custom + meal + null source_id           -> typical_meal
 *   custom + note + null source_id           -> programme_note
 *   custom + meal | note WITH a source_id    -> unknown (violates the supplier-less contract)
 *   anything else                            -> unknown
 *
 * Backward-compat note: today the UI only produces meals from the restaurant catalogue
 * (source_kind="restaurant"), so "custom + meal + null source" is effectively new to CORE-2C;
 * reclassifying any hypothetical legacy such row as a typical meal is semantically consistent
 * (a supplier-less meal descriptor). "note" is brand new via 0063 (zero pre-existing note rows).
 */
export function classifyPersistedRow(row: PersistedItemRowView): ProgrammeItemKind {
  const sk = asStr(row?.source_kind);
  const ty = asStr(row?.type);
  if (sk === "landmark" || sk === "restaurant") return "service";
  if (sk === CUSTOM_SOURCE_KIND) {
    if (ty === "transfer" || ty === "activity" || ty === "museum") return "service";
    if (ty === MEAL_TYPE) return hasRealSource(row?.source_id) ? "unknown" : "typical_meal";
    if (ty === NOTE_TYPE) return hasRealSource(row?.source_id) ? "unknown" : "programme_note";
    return "unknown";
  }
  return "unknown";
}

export const isServiceRow = (row: PersistedItemRowView): boolean => classifyPersistedRow(row) === "service";
export const isTypicalMealRow = (row: PersistedItemRowView): boolean => classifyPersistedRow(row) === "typical_meal";
export const isProgrammeNoteRow = (row: PersistedItemRowView): boolean => classifyPersistedRow(row) === "programme_note";
