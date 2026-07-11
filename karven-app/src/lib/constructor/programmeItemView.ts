// P2-CORE-2C B3 — pure view-model helpers for the Constructor authoring UI (typical meals + programme
// notes) and the reopen/card semantic labels. PURE (no React/DB) — keeps JSX thin and testable, and
// reuses the B1 factories/presets/classification as the single source of truth (no duplicated preset
// IDs, labels, normalization, max length, city-template logic, or persisted semantic constants).
// Relative imports keep it resolvable under the vitest config (no "@/" alias).

import {
  MEAL_PRESETS, NOTE_PRESETS,
  makeTypicalMeal, makeTypicalMealFromPreset, makeProgrammeNote, makeProgrammeNoteFromPreset,
  classifyPersistedRow, type ProgrammeItemDraft, type ProgrammeItemKind,
} from "./programmeItems";

/** Sentinel preset id meaning "use the free-text customText instead of a managed preset". */
export const CUSTOM_CHOICE = "__custom__";

export interface MealPickerOption { id: string; label: string; }
export interface NotePickerOption { id: string; label: string; requiresCity: boolean; }

/** Managed picker options, derived from the B1 presets (single source of truth). */
export function mealPickerOptions(): MealPickerOption[] {
  return MEAL_PRESETS.map((p) => ({ id: p.id, label: p.label }));
}
export function notePickerOptions(): NotePickerOption[] {
  return NOTE_PRESETS.map((p) => ({ id: p.id, label: p.label, requiresCity: p.requiresCity }));
}
/** True when the chosen note preset needs a city before it can be created (a {city} template). */
export function notePresetNeedsCity(presetId: string): boolean {
  return NOTE_PRESETS.some((p) => p.id === presetId && p.requiresCity);
}

export type BuildResult = { ok: true; draft: ProgrammeItemDraft } | { ok: false; error: string };

/** Map a B1 validation error into concise user-facing text — never exposes reason codes or a stack. */
function userError(fallback: string, e: unknown): string {
  const m = e instanceof Error ? e.message.toLowerCase() : "";
  if (m.includes("city")) return "Please enter a city for this note.";
  if (m.includes("empty") || m.includes("must not")) return "Please enter some text.";
  if (m.includes("exceed")) return "That text is too long (maximum 160 characters).";
  return fallback;
}

/** Build a typical-meal draft from a preset id or free text. Returns the B1 draft or a user message. */
export function buildTypicalMeal(presetId: string, customText = ""): BuildResult {
  try {
    const draft = presetId === CUSTOM_CHOICE ? makeTypicalMeal(customText) : makeTypicalMealFromPreset(presetId);
    return { ok: true, draft };
  } catch (e) { return { ok: false, error: userError("This meal could not be added.", e) }; }
}

/** Build a programme-note draft from a preset id (+ city for {city} presets) or free text. */
export function buildProgrammeNote(presetId: string, opts: { customText?: string; city?: string } = {}): BuildResult {
  try {
    const draft = presetId === CUSTOM_CHOICE
      ? makeProgrammeNote(opts.customText ?? "")
      : makeProgrammeNoteFromPreset(presetId, opts.city);
    return { ok: true, draft };
  } catch (e) { return { ok: false, error: userError("This note could not be added.", e) }; }
}

/** Concise semantic labels — TEXT identity for cards, so the distinction is never colour-only. */
export const KIND_LABEL: Record<ProgrammeItemKind, string> = {
  service: "Service", typical_meal: "Typical meal", programme_note: "Programme note", unknown: "Item",
};

/** Classify a Constructor row (camelCase Local/PlanItemInput OR snake_case persisted) into kind + label.
 *  Deterministic and independent of the title. */
export function itemDisplayKind(
  item: { sourceKind?: unknown; source_kind?: unknown; type?: unknown; sourceId?: unknown; source_id?: unknown },
): { kind: ProgrammeItemKind; label: string } {
  const kind = classifyPersistedRow({
    source_kind: item.source_kind ?? item.sourceKind,
    type: item.type,
    source_id: item.source_id ?? item.sourceId,
  });
  return { kind, label: KIND_LABEL[kind] };
}

/** True for the two new supplier-less content kinds — the cards that need a semantic content label. */
export function isSemanticContent(
  item: { sourceKind?: unknown; source_kind?: unknown; type?: unknown; sourceId?: unknown; source_id?: unknown },
): boolean {
  const k = itemDisplayKind(item).kind;
  return k === "typical_meal" || k === "programme_note";
}
