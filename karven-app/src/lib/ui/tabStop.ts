// PFR-HH2 (option B) — WHERE TAB GOES WHEN A GRID CELL TAKES TAB BACK. Pure, import-free.
//
// WHY A GRID CELL TAKES TAB BACK AT ALL. A browser `<input type="date">` is not one field: it is a
// composite of day / month / year segments, and Tab walks BETWEEN those segments before it leaves
// the control. In a table of editable cells that is the wrong contract — an operator pressing Tab
// is saying "I am done with this cell, take me to the next one", not "move my caret one segment
// right". On the Hotel Holds row it also meant the first Tab produced no blur, so the cell never
// committed and the edit sat on screen looking saved. The owner's decision (option B) is that in
// KARVEN grid editing Tab moves to the NEXT FIELD.
//
// WHY THE COMMIT IS NOT DONE HERE, AND MUST NOT BE. The earlier attempt committed on the Tab key
// itself, and the review found what that costs: editing the month of a stored `2026-09-10` makes
// Chromium expose a COMPLETE, VALID `2026-10-10` immediately, so a key-time write records a date
// the operator never chose — and can fire a stay-inversion refusal, and restore the old value,
// while they are still typing. So nothing in this slice writes from a key event. Tab moves focus;
// the input then blurs for real; the existing blur commit runs, once, exactly as it always did.
//
// THIS MODULE IS THE DECISION ONLY: given the tab stops on the page in document order and the box
// the operator is in, which element should receive focus? The DOM query lives at the call site,
// because a pure function that reaches for `document` is not pure and cannot be executed here.

/** What counts as a tab stop. Deliberately the ordinary set — this feature must not invent its own
 *  idea of focusability, or Tab would land somewhere the browser would never have taken it. The
 *  call site additionally drops anything invisible, which is a DOM question, not a rule. */
export const TAB_STOP_SELECTOR =
  'a[href], button, input, select, textarea, [tabindex]';

/**
 * The element Tab should move to, or `null` for "leave the browser alone".
 *
 * `null` is not a failure mode, it is the safe answer, and the call site must treat it as one: if
 * this cannot name the next stop — the box is not in the list, or it is the last stop on the page
 * — then nothing is prevented and the browser does whatever it would normally do. Never wraps to
 * the top: a keyboard user who has reached the end of the document expects to leave it (the
 * browser chrome), not to be thrown back to the header. Trapping focus in a table would be a far
 * worse accessibility defect than the one this fixes.
 *
 * `backwards` is Shift+Tab and is a first-class case, not an afterthought: an operator correcting
 * the cell BEFORE the one they are in must be able to get there.
 */
export function nextTabStop<T>(
  stops: readonly T[], current: T, backwards = false,
): T | null {
  const at = stops.indexOf(current);
  if (at < 0) return null;
  const to = backwards ? at - 1 : at + 1;
  if (to < 0 || to >= stops.length) return null;
  return stops[to];
}
