// Restaurant cuisines — PURE helpers for the multi-cuisine model (Spec Pack S · Phase S1).
// The DB keeps BOTH columns: cuisines text[] (full set) + cuisine text (primary, back-compat).
// CUISINES (from menu.ts) is the SUGGESTED controlled list, but custom values are preserved
// (the legacy input allowed free text via a datalist), so normalisation never DROPS a value.
import { CUISINES } from "./menu";

export { CUISINES };

/** Clean a raw cuisines list: coerce to strings, trim, cap length, drop blanks, de-dupe,
 *  preserve order. Falls back to the legacy single `cuisine` when the array is empty so a
 *  restaurant that only ever had `cuisine` still yields a one-element set. */
export function normalizeCuisines(raw: unknown, fallbackPrimary?: string | null): string[] {
  const out: string[] = [];
  const push = (v: unknown) => {
    const s = (typeof v === "string" ? v : String(v ?? "")).trim().slice(0, 60);
    if (s && !out.includes(s)) out.push(s);
  };
  if (Array.isArray(raw)) for (const v of raw) push(v);
  if (out.length === 0 && fallbackPrimary != null) push(fallbackPrimary);
  return out.slice(0, 12);
}

/** The primary (first) cuisine, kept in the legacy `cuisine` column for back-compat. */
export function primaryCuisine(cuisines: string[]): string | null {
  return cuisines.length ? cuisines[0] : null;
}

/** Canonical display set for a row that may carry either/both columns (readers see one API). */
export function displayCuisines(row: { cuisine?: string | null; cuisines?: string[] | null }): string[] {
  return normalizeCuisines(row.cuisines ?? [], row.cuisine ?? null);
}

/** Short label for lists/pickers, e.g. "Azerbaijani · Chinese" (empty → "—" handled by caller). */
export function cuisinesLabel(row: { cuisine?: string | null; cuisines?: string[] | null }): string {
  return displayCuisines(row).join(" · ");
}
