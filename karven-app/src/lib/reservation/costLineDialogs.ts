/* ── COST-DIALOG-01 — THE WORDS THE COST SHEET SAYS WHEN IT HAS TO STOP AND ASK ───────────────
 *
 * Two questions on the Supplier cost lines table used to be asked by the BROWSER:
 *
 *     window.confirm("Delete the cost line \"…\"?")
 *     window.prompt("The tour has started. Enter a reason for this correction …")
 *
 * Both are gone. They were replaced because a native dialog is the wrong instrument here, and for
 * four separate reasons, none of them cosmetic:
 *
 *   · IT BLOCKS THE PAGE AND EVERYTHING WATCHING IT. A native modal freezes the renderer, which
 *     means it also freezes browser automation — so the one money flow that most needs a
 *     reproducible smoke was the one flow that could not be smoke-tested end to end.
 *   · IT IS NOT KARVEN'S VOICE. Every other refusal and confirmation on this screen is an authored
 *     sentence in a tone this product chose. A grey OS box with "OK" and "Cancel" is not.
 *   · A BROWSER MAY SIMPLY REFUSE TO SHOW IT. Chrome offers "prevent this page from creating
 *     additional dialogs", and after that `confirm()` returns false and `prompt()` returns null
 *     for the rest of the session — silently. An operator who ticked that box once would find the
 *     delete button doing nothing at all, with no way to know why.
 *   · `prompt()` CANNOT VALIDATE. It cannot say "that reason is empty" and stay open; it can only
 *     be re-opened, which is why the old code silently gave up and sent no reason at all.
 *
 * WHAT THIS MODULE IS. Only the words and the two pure rules behind them. No React, no state, no
 * side effects — the same shape as costWriteOutcome.ts, and for the same reason: the screen and
 * the tests must read the identical sentence, so a reworded dialog cannot pass a test that still
 * asserts the old wording.
 *
 * WHAT THIS MODULE IS NOT. It is not a permission check and not a guard. Deleting a cost line is
 * authorised by assertCanEditMoney and by RLS; a correction reason is required by the server, which
 * refuses with CORRECTION_REASON_REQUIRED when one is missing. Everything here is a last-chance
 * question asked of a human, and nothing on the server may rely on it having been asked. */

/* ── DELETE A COST LINE ────────────────────────────────────────────────────────────────────── */

/** The dialog's accessible name. Short, and a question, because that is what it is. */
export const DELETE_COST_LINE_TITLE = "Delete this cost line?";

/** Names the row. The old native confirm did too, and losing that would be a real regression: the
 *  ✕ buttons sit in a dense table of near-identical rows, and "are you sure?" beside fifteen of
 *  them is a question the operator cannot actually answer.
 *
 *  Bounded at 60 characters for the same reason the success messages are: a pasted supplier note
 *  in a description must not stretch the dialog off the screen. A blank description reads "Cost",
 *  matching what the rest of the screen calls an unnamed row. */
export function deleteCostLineQuestion(description: string): string {
  return `Delete the cost line "${(description || "Cost").slice(0, 60)}"?`;
}

/** What actually happens, in the operator's terms rather than the database's. It says the two
 *  things a person hesitating over this button wants to know — is this reversible, and does it
 *  touch anything else — and it does NOT promise the table will visibly update, because the
 *  success sentence already owns that claim. */
export const DELETE_COST_LINE_BODY =
  "The line is removed from this reservation's cost sheet and cannot be brought back. Nothing else on the reservation changes.";

/** The primary action REPEATS THE VERB. "OK" is what a native dialog offers and it is exactly the
 *  word that lets a person confirm something they did not read. */
export const DELETE_COST_LINE_CONFIRM = "Delete cost line";

/** The way out, named for its outcome rather than for the dialog. "Cancel" on a money screen is
 *  ambiguous — this screen also CANCELS holds and service lines, where it means something else
 *  entirely and does write to the database. */
export const DELETE_COST_LINE_CANCEL = "Keep it";

/* ── THE CORRECTION REASON ─────────────────────────────────────────────────────────────────── */

/** The dialog's accessible name. It leads with the FACT that forces the question, because the
 *  operator did not ask for this dialog and needs to know instantly why it is in front of them. */
export const CORRECTION_REASON_TITLE = "This tour has started — a reason is required";

/** Names the change being made, so a reason typed here is a reason for THAT and the operator is
 *  not guessing which of several half-finished edits triggered the interruption. The caller passes
 *  a short operator-facing phrase ("the cost line \"Baku transfer\"", "the commission …"), never a
 *  field name or a table name. */
export function correctionReasonQuestion(what: string): string {
  return `Why is ${what} being changed after the tour started?`;
}

/** The two facts that change what an operator types: this is kept, and it is asked once. Without
 *  the first they write "fix"; without the second they brace for a dialog per keystroke and give
 *  up on the edit instead. */
export const CORRECTION_REASON_HINT =
  "It is recorded in the audit log and reused for the rest of your edits in this session.";

/** The local refusal for an empty reason. `window.prompt` could not do this at all — it had no way
 *  to stay open and say so, so the old code discarded the empty value and sent NO reason, and the
 *  server then refused the whole edit with a sentence about a reason the operator thought they had
 *  given. This one is shown inside the dialog, next to the box, before anything is sent. */
export const CORRECTION_REASON_EMPTY =
  "Type the reason for this correction — it is recorded in the audit log, so it has to say something.";

/** Names what pressing it does — sends the change AND the reason together. */
export const CORRECTION_REASON_SUBMIT = "Save with this reason";

/** Explicit about the consequence, because on this dialog cancelling does not merely close a box:
 *  it abandons the edit that opened it, and the control that was touched goes back to the stored
 *  value. An operator must not discover that by watching a dropdown jump. */
export const CORRECTION_REASON_CANCEL = "Cancel — change nothing";

/** SAID AFTER CANCELLING, and the addendum to COST-DIALOG-01 exists because it was not.
 *
 *  Closing the dialog silently is defensible on the two SELECTS, which snap back to the stored
 *  value in front of the operator. It is not defensible anywhere else. The commission status
 *  select is uncontrolled (`defaultValue`) and the segment fields are free text — nothing this
 *  screen sets can move them — so cancelling there left a control displaying a value that was
 *  never written, with no message at all. That is the same silent-stale-value failure the cost
 *  sheet already has a sentence for, arriving by a new door.
 *
 *  It says CANCELLED and NOTHING WAS WRITTEN, in that order, because those are the two questions
 *  an operator has after a dialog disappears. */
export const CORRECTION_REASON_CANCELLED =
  "Cancelled — no reason was given, so nothing was written.";

/** THE ONE RULE. Returns the sentence to show, or null when the reason may be sent.
 *
 *  Deliberately plain `.trim()` and NOTHING more. The cost DESCRIPTION rule strips the invisible
 *  format-character family (COST-ZWSP-01 / COST-CTRL-01) before deciding blankness, and the
 *  temptation to reuse it here is exactly the widening the reviewer of COST-CTRL-01 asked us to
 *  stop. These are different fields with different readers: a description is read off a cost sheet
 *  by an operator reconciling a supplier invoice, while a reason is read out of the audit log by
 *  someone investigating one specific edit, who has the row, the timestamp and the actor beside it.
 *  A zero-width reason is a worse audit entry, not a corrupted cost sheet, and the fix for it — if
 *  a real case ever appears — is one shared helper, not a second copy of a growing regex. */
export function correctionReasonRefusal(value: unknown): string | null {
  return String(value ?? "").trim() ? null : CORRECTION_REASON_EMPTY;
}

/** The value actually sent. Separate from the rule above so the screen cannot trim in one place
 *  and test in another, and so the audit log never receives the operator's stray spaces. */
export function correctionReasonValue(value: unknown): string {
  return String(value ?? "").trim();
}

/** Every sentence this module can put on the screen, in one list.
 *
 *  It exists for the same reason COST_REFUSAL_MESSAGES does next door: a guard can assert that the
 *  dialogs say only authored things, and a future sentence added here without a test is visible in
 *  the diff of this array rather than hidden in a JSX attribute. */
export const COST_LINE_DIALOG_MESSAGES: readonly string[] = [
  DELETE_COST_LINE_TITLE, DELETE_COST_LINE_BODY, DELETE_COST_LINE_CONFIRM, DELETE_COST_LINE_CANCEL,
  CORRECTION_REASON_TITLE, CORRECTION_REASON_HINT, CORRECTION_REASON_EMPTY,
  CORRECTION_REASON_SUBMIT, CORRECTION_REASON_CANCEL, CORRECTION_REASON_CANCELLED,
] as const;
