// Pure helpers behind the shared <NumberField> (alpha Repair Pack 1).
// They fix the reported data-entry bug: the common `value={x ?? 0}` +
// `onChange={parseFloat(e.target.value) || 0}` pattern makes a numeric field impossible to
// clear (empty snaps straight back to 0, so you cannot delete the 0 to retype) and can leave
// a stale leading digit ("025"). These are UI-only string<->number helpers; no rounding or
// business/pricing rules live here.

/** Parse the raw text of a numeric <input> into a number.
 *  - blank ("" / whitespace) -> `emptyAsZero ? 0 : null` (this is what lets the user clear it)
 *  - a non-finite / partial entry ("", "-", "1e", "abc") -> null (caller keeps the last good value) */
export function parseNumberInput(raw: string, emptyAsZero = false): number | null {
  if (raw.trim() === "") return emptyAsZero ? 0 : null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

/** Model value -> field text. null / undefined / NaN -> "" (empty field); otherwise the number. */
export function numberToText(value: number | null | undefined): string {
  return value == null || Number.isNaN(value) ? "" : String(value);
}

/** Canonical display text once editing ends (onBlur): drops a stale leading zero ("025" -> "25").
 *  Blank stays blank, unless the field is required (`emptyAsZero`), where it settles to "0". */
export function normalizeNumberText(text: string, emptyAsZero = false): string {
  if (text.trim() === "") return emptyAsZero ? "0" : "";
  const n = Number(text);
  return Number.isFinite(n) ? String(n) : text;
}
