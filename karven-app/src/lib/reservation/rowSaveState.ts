// DR-C — AN IN-PLACE ROW EDIT STOPS SAVING IN SILENCE. Pure, import-free.
//
// THE DEFECT. Every editable cell in the hotel-hold table and the Optional-tours table is an
// UNCONTROLLED input (`defaultValue`) that commits on blur. Blur fires, a server action runs, and
// the cell itself says nothing at all — not while it is in flight, not when it lands, not when it
// is refused. The screen has one message box, at the top of a very long page, and by the time an
// operator has tabbed across four cells that box holds one sentence about one of them.
//
// So four different facts all look identical at the row: the value saved, the value was never
// sent (an equality check returned early), the server REFUSED it, and the answer was LOST. The
// last two are the dangerous pair, because an uncontrolled box keeps showing what was typed
// whatever happened — a refused figure sits on a money screen looking exactly like a saved one,
// and is read back off it an hour later as if it were the record.
//
// WHAT THIS MODULE IS. The state machine for ONE cell, and nothing else. Four states:
//
//   saving       the action is in flight. Says "your keystroke left the building".
//   saved        the server answered and the write is on the record.
//   refused      the server DECIDED against it. Nothing was written, so the box must be put
//                back to the last value the server confirmed — see `restoresServerValue`.
//   unconfirmed  no usable answer came back. It MAY be on the record. The typed value STAYS on
//                screen, because it is the operator's only copy of it.
//
// It deliberately mirrors the vocabulary of `lib/ui/saveOutcome.ts` rather than inventing a
// second one: the cell must never say something the message box above it contradicts.
//
// KEYED BY ROW ID AND FIELD, NEVER BY POSITION. Both tables re-order and re-length themselves
// from server props on every refresh — a hold can be released, an optional removed, another
// operator can add a row. An index-keyed map would move a "Saved" tick, or worse a "Not saved"
// restore, onto a different booking's row the moment the list shifted under it. `cellKey` is the
// only way a key is built anywhere in this feature.
//
// PURE: no React, no DOM, no timers, no clock, no database. The screen decides WHEN to call it.

export type RowSaveState = "saving" | "saved" | "refused" | "unconfirmed";

/** What the screen holds: one state per edited cell. Absent means "nothing to say about this
 *  cell", which is the correct resting state — a row that has not been touched this session must
 *  not display anything at all. */
export type RowSaveMap = Readonly<Record<string, RowSaveState>>;

/**
 * The identity of one editable cell: the ROW's database id and the FIELD's name.
 *
 * Both halves are percent-encoded before they are joined, so the separator cannot occur inside
 * either half and two different cells can never collide on one key. That matters more than it
 * looks: a collision would show one cell's outcome on another cell, which on a refusal means
 * restoring a value into a box the operator never touched.
 *
 * The separator is a plain visible colon on purpose. A sibling module in this feature was once
 * written with invisible control characters as delimiters and read as though it had none; nothing
 * here may depend on a byte a reviewer cannot see.
 */
export function cellKey(rowId: unknown, field: unknown): string {
  return `${encodeURIComponent(String(rowId ?? ""))}:${encodeURIComponent(String(field ?? ""))}`;
}

/** Read one cell's state. `null`, never `undefined`, so a caller cannot accidentally render a
 *  missing key as a falsy state and a real one as truthy in the same expression. */
export function cellState(map: RowSaveMap, key: string): RowSaveState | null {
  const v = map[key];
  return v === undefined ? null : v;
}

/** Record a state for one cell. Returns a NEW map — React state is replaced, never mutated, and a
 *  mutated map would not re-render the row that just saved. */
export function markCell(map: RowSaveMap, key: string, state: RowSaveState): RowSaveMap {
  return { ...map, [key]: state };
}

/** Forget a cell. Called when the operator starts editing it again: a tick that was earned by a
 *  previous save must not sit beside a value that has since been typed over, which is the same
 *  false confidence this module exists to remove. */
export function clearCell(map: RowSaveMap, key: string): RowSaveMap {
  if (!(key in map)) return map;
  const next: Record<string, RowSaveState> = { ...map };
  delete next[key];
  return next;
}

/**
 * A HOLD write reports its outcome as data (`lib/reservation/holdOutcome.ts`), so the cell reads
 * the kind rather than a message.
 *
 *   saved       → saved.
 *   saved_but   → saved. The hold IS on the record; only the option-release recompute after it
 *                 failed. The VALUE in the box is therefore true and must not be put back, and
 *                 the message box above already carries the amber sentence explaining the rest.
 *                 Calling this cell "unconfirmed" would tell the operator to go and check a write
 *                 the server has explicitly confirmed.
 *   unconfirmed → unconfirmed.
 *   refused     → refused. HHR-01: the server DECIDED against the write, so nothing moved and the
 *                 box must be put back to the stored value — that is the ONE state
 *                 `restoresServerValue` says yes to, and until this slice a hold could never
 *                 reach it, because a decided refusal was thrown instead of returned and the
 *                 throw never survived a production build.
 *
 * Anything else — including a value that is not a hold outcome at all — is `unconfirmed`, never
 * `saved` and never `refused`. Guessing "saved" invents a confirmation; guessing "refused" would
 * overwrite the operator's typing on a write that may well have landed; guessing "unconfirmed"
 * costs one refresh.
 */
export function holdOutcomeState(outcome: unknown): RowSaveState {
  const kind = typeof outcome === "object" && outcome !== null
    ? (outcome as { kind?: unknown }).kind
    : undefined;
  if (kind === "saved" || kind === "saved_but") return "saved";
  if (kind === "refused") return "refused";
  return "unconfirmed";
}

/**
 * A MONEY write reports a three-state `SaveOutcome` (`lib/ui/saveOutcome.ts`). The mapping is
 * one-to-one, with the same deny-by-default rule: only the literal "saved" and "refused" are
 * believed, and everything else is `unconfirmed`.
 */
export function saveOutcomeState(outcome: unknown): RowSaveState {
  if (outcome === "saved") return "saved";
  if (outcome === "refused") return "refused";
  return "unconfirmed";
}

/**
 * MAY the screen put the last server value back into the box?
 *
 * ONLY on a decided refusal. That is the single case in which we know the record did not move, so
 * showing the stored value is showing the truth.
 *
 * On `unconfirmed` it must NOT: the write may well have committed, and even if it did not, the
 * typed value is the operator's only copy of what they meant to enter. Overwriting it would
 * destroy work AND assert a certainty nobody has. On `saved` there is nothing to put back, and on
 * `saving` the answer has not arrived.
 *
 * The Optional-tours actions carry no refusal marker at all — by construction, recorded in
 * `optionalActions.ts` — so `saveOutcomeState` can never return "refused" for them and no
 * optional cell is ever restored. That is correct and deliberate, not an oversight: a block that
 * cannot prove a refusal must not act as though it had one.
 */
export function restoresServerValue(state: RowSaveState): boolean {
  return state === "refused";
}

/** Enter commits the cell. It does so by BLURRING the box, so the save travels the same onBlur
 *  path as every other commit and no second write path exists to drift from it. Only Enter — a
 *  keyboard walk across a row (Tab, arrows, Escape) must never write.
 *
 *  PFR-HH2 AMENDS THE SECOND SENTENCE, PRECISELY. "Tab must never write" was written for boxes
 *  where Tab DOES blur, and there it is still exactly right: the blur writes, so a second Tab
 *  path would be a duplicate. It is wrong for one box in this app — see `isTabCommitKey`. */
export function isSaveKey(key: unknown): boolean {
  return key === "Enter";
}

/* ==============================================================================
   PFR-HH2 — TAB DOES NOT LEAVE A DATE BOX, SO TAB NEVER SAVED ONE.
   The rule above is drawn in plain ASCII on purpose: every byte in this file has
   to be one a reviewer can see, and its own test scans for exactly that.
   ============================================================================ */

/**
 * A browser's `<input type="date">` is not one field. It is a composite of day / month / year
 * segments, and Tab walks BETWEEN THOSE SEGMENTS before it leaves the control. So the first Tab
 * after typing a date does not blur the input, no `onBlur` runs, and the edit is dropped with no
 * request, no message and no mark — while the typed date sits on screen looking committed.
 *
 * That is exactly the field-by-field pattern the manual repro found: text, number and select
 * cells save on Tab (Tab really does blur them), the three date cells do not, and all of them
 * save on a mouse click-away (which blurs whatever it lands away from).
 *
 * So a date cell — and ONLY a date cell — commits on Tab in place. It must NOT blur to do it:
 * calling `blur()` inside a Tab keydown moves focus to the document body, and the browser's own
 * sequential navigation then walks from the TOP of the page instead of to the next cell. The
 * commit runs, focus is left entirely alone, and `alreadyCommitted` below is what stops the real
 * blur that eventually follows from sending the same value twice.
 *
 * Shift+Tab counts. Leaving a field backwards is still leaving it, and an operator correcting the
 * cell before the one they are in would otherwise lose the correction they just made.
 */
export function isTabCommitKey(key: unknown): boolean {
  return key === "Tab";
}

/**
 * MAY a Tab commit send this value?
 *
 * A half-typed date reads as the EMPTY STRING — a browser reports no value at all until every
 * segment is filled. An empty box is also how an operator deliberately clears a date. The two are
 * indistinguishable from the value alone, and the difference matters enormously: committing the
 * first would write NULL over a stored date the operator was in the middle of retyping, which is
 * data loss far worse than the dropped save this whole slice exists to fix.
 *
 * So a Tab commit refuses to turn a stored date into nothing. Clearing a date is not lost — it
 * still works by mouse click-away, and by Enter, both of which are REAL blurs the operator can
 * only reach deliberately. Tab, which fires halfway through typing a year, is the one trigger
 * that cannot tell the two apart, so it is the one trigger that does not get to decide.
 */
export function tabMayCommit(nextValue: unknown, storedValue: unknown): boolean {
  const next = String(nextValue ?? "").trim();
  if (next !== "") return true;
  return String(storedValue ?? "").trim() === "";
}

/** What each cell last SENT, so the same value is never sent twice. Keyed exactly like
 *  `RowSaveMap` — by `cellKey(rowId, field)`, never by position. */
export type CommittedMap = Readonly<Record<string, string>>;

/** Remember what this cell just sent. Returns a NEW map; nothing here is mutated. */
export function rememberCommitted(map: CommittedMap, key: string, value: unknown): CommittedMap {
  return { ...map, [key]: String(value ?? "") };
}

/**
 * Has this cell ALREADY sent this exact value?
 *
 * This is the whole double-submit guard. A Tab commit runs while focus is still inside the date
 * box; the real blur arrives later — when the operator finally leaves it — and would otherwise
 * send the identical value a second time. The server would accept both, and the second one would
 * race the first's refresh.
 *
 * Deliberately NOT "has this cell sent anything": a second, DIFFERENT value must always go.
 */
export function alreadyCommitted(map: CommittedMap, key: string, value: unknown): boolean {
  return key in map && map[key] === String(value ?? "");
}

/** Forget what a cell sent. Called when the operator focuses it again, which is the only way back
 *  into a box — so a refusal can be corrected and RE-SENT with the very same value they first
 *  typed. Without this, retrying a rejected save by retyping the same date would do nothing. */
export function forgetCommitted(map: CommittedMap, key: string): CommittedMap {
  if (!(key in map)) return map;
  const next: Record<string, string> = { ...map };
  delete next[key];
  return next;
}

/** What the cell SHOWS. Short, because it sits inside a table column a few characters wide.
 *  "Not saved" rather than "Refused": the operator's question is what happened to their number,
 *  and "refused" invites the reading "the system is broken" instead of "correct it and retry". */
export const CELL_STATE_TEXT: Readonly<Record<RowSaveState, string>> = Object.freeze({
  saving: "Saving…",
  saved: "✓ Saved",
  refused: "⛔ Not saved",
  unconfirmed: "⚠ Not confirmed",
});

/** What a screen reader says. Longer, because it has no colour and no icon to lean on, and
 *  because the amber case has to name the ACTION — go and look — not just the state. */
export const CELL_STATE_SPOKEN: Readonly<Record<RowSaveState, string>> = Object.freeze({
  saving: "Saving.",
  saved: "Saved.",
  refused: "Not saved. The value shown is the saved one.",
  unconfirmed: "Not confirmed. Reload the page and check this row before you change it again.",
});
