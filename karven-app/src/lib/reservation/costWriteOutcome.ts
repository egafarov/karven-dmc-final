// A-008 MONEY-01 — the cost-sheet's refusal vocabulary, and the rule that decides which refusal.
//
// WHY THIS FILE EXISTS AT ALL. Two separate reasons, and the second is the one that pays.
//
// 1. TRANSPORT. `saveResult.ts` established it: a DECIDED refusal must travel as a RETURN VALUE.
//    A sentence thrown from a server action is replaced by Next in a production build with a
//    generic message plus a digest, so the `KARVEN_REFUSED:` marker never survives, every decided
//    refusal classifies `unconfirmed`, and the money screen paints it AMBER. Amber says "this MAY
//    already be on the record — go and check", which over a permission check that ran before any
//    insert is a false statement about money. costActions.ts was one of the modules that file
//    named as still carrying the defect. This is that slice.
//
// 2. EXECUTABILITY. The load-bearing rule of CC-26 — that a driver error with a SQLSTATE is a
//    DECISION and one without is a LOST ANSWER — lived inside a `"use server"` module, where no
//    test can call it. It could only ever be matched as a string. It is a rule about money and it
//    now lives here, where the tests CALL it.
//
// WHAT DELIBERATELY STILL THROWS, in the action rather than here: a lost answer. A driver error
// with no code means the write may or may not have landed, and "we do not know" is not a decision.
// Those keep throwing UNMARKED and keep reading amber, which is already the correct default for
// them — masking is harmless precisely there.

// Relative, not `@/`: this module is imported DIRECTLY by tests, and the alias does not resolve
// under vitest. Same reason `teamWriteOutcome.ts` next door does it this way.
import {
  isDatabaseInternalMessage, safeDatabaseMessage, DB_REFUSAL_TEXT,
} from "../ui/saveOutcome";
import { type SaveResult, type SaveRefusalCode } from "../ui/saveResult";

/** A refusal, narrowed out of the shared result so the helpers below can be typed honestly.
 *  It is the SAME shape `saveResult.ts` defines — narrowed, not redefined — so a `CostRefusal`
 *  is assignable to `SaveResult<T>` for any T and every converted action can simply return it. */
export type CostRefusal = Extract<SaveResult<unknown>, { ok: false }>;

/** Build one. The shared `refused()` is declared `SaveResult<never>`, whose ok-true arm is
 *  uninhabitable in practice but is not eliminated by the compiler, so a guard that returns it
 *  cannot be narrowed by its caller. This constructs the refusal arm directly and types it as
 *  such — one line, so that `if (!x.ok) return x;` type-checks at every call site. */
export function deny(code: SaveRefusalCode, message: string): CostRefusal {
  return { ok: false, code, message };
}

/** The shape a driver hands back. Deliberately structural: `postgrest-js` returns an object, not
 *  an Error, and this module must judge it without importing the driver. */
export interface DriverError { message?: string | null; code?: string | null }

/* ── THE AUTHORED SENTENCES ───────────────────────────────────────────────────────────────────
 * Carried over WORD FOR WORD from costActions.ts. Every one was written against a real operator
 * failure and several record a specific lesson; this slice changes how they travel, not what they
 * say. Naming them here is what lets a test assert the exact sentence an operator will read. */

/** RLS filtered the row out, or it is not there. Said the same way by five call sites on purpose:
 *  an operator who sees two wordings for one condition concludes there are two conditions. */
export const COST_NOT_FOUND = "Not found or not permitted.";

/** Names the SAME three roles the on-screen lock banner names, and says what to do. The banner
 *  used to list only Master and Admin while phase.PRIVILEGED has included finance all along — a
 *  Supervisor read it and escalated abroad instead of asking the Finance colleague next door. */
export const TOUR_STARTED_MONEY =
  "The tour has started — only Finance, Master or Admin can change prices and costs now. Ask one of them to make this change.";

/** Must not name a control that does not exist. Neither Add form on this screen carries a note
 *  field, so "fill the note" sent the operator hunting for a box that is not there and then
 *  pressing Add again. Two short sentences, no subordinate clauses: this is the hardest sentence
 *  on the screen for a second-language reader. */
export const ARCHIVED_ADJUSTMENT =
  "This reservation is archived. Money can only be changed here with a written reason, and this form cannot record one — ask your Master or Admin to enter the adjustment.";

export const CORRECTION_REASON_REQUIRED =
  "The tour has started — a correction reason is required (it is recorded in the audit log).";

/** Same verb and same WHERE as the tooltip on the disabled ✕ in ReservationDetailClient — two
 *  wordings for one rule is how an operator concludes they are two different rules. */
export const LINKED_SERVICE_LINE =
  "This cost line is owned by a service line — go to the Services panel above and cancel the service line instead.";

/* ── COST-EMPTY-01 — THE TWO SENTENCES THAT KEEP AN EMPTY ROW OFF THE COST SHEET ──────────────
 *
 * `+ Add cost line` used to INSERT before the operator typed anything: a real row reading
 * "$0.00 New cost" appeared the instant the button was pressed, and it stayed there if the
 * operator was interrupted, closed the tab, or simply changed their mind. Those rows are not
 * cosmetic — they sit in the cost sheet, in supplier reconciliation and in AP by office.
 *
 * The screen keeps a new line in the BROWSER until Save now, so the accident cannot happen by
 * distraction any more. These sentences are the SERVER's half of that: the browser is where the
 * operator is helped, the server is where the rule is enforced, and both read the same words from
 * here — a client rule and a server rule that disagree is how an operator learns to trust
 * neither. */

/** A row with no description is the `$0.00 New cost` garbage under another name: unreadable on a
 *  cost sheet a month later, and impossible to reconcile against a supplier invoice. It names the
 *  control the operator is looking at (Save), not the one that opened the row. */
export const COST_LINE_NEEDS_DESCRIPTION =
  "A cost line needs a description — type what the money is for (the supplier, or the service you are paying for) and press Save.";

/** Deliberately NOT "the amount must be greater than zero". A cost line with a real description
 *  and a zero amount is a legitimate placeholder — it is exactly what `createDefaultCostLines`
 *  writes when it drafts from a quotation, so the operator can fill the actual in later. What is
 *  refused here is an amount that is not a number at all, or a negative one: `nonNeg` would
 *  silently turn either into 0 and write the row, which puts a wrong figure on the cost sheet
 *  wearing the face of a real one. */
export const COST_LINE_AMOUNT_INVALID =
  "The amount must be a number, and it cannot be negative. Type the supplier's cost — leave it at 0 if you do not know it yet — and press Save.";

/** COST-CTRL-01 — the characters that occupy no space on a cost sheet and survive `.trim()`.
 *
 *  `.trim()` already removes everything Unicode calls WhiteSpace, which is more than it looks:
 *  U+00A0 NBSP, the U+2000–U+200A quad/em/thin spaces, U+3000 IDEOGRAPHIC SPACE and U+FEFF are all
 *  gone before this class is consulted. What survives `.trim()` is the FORMAT (Cf) block, whose
 *  members are not spaces at all — they are instructions to the renderer, and they draw nothing.
 *
 *  The Revisor named four of them on PR #179:
 *      U+200B  ZERO WIDTH SPACE
 *      U+200C  ZERO WIDTH NON-JOINER
 *      U+200D  ZERO WIDTH JOINER
 *      U+2060  WORD JOINER
 *
 *  PR #180 added the bidi MARKS, and the Revisor's follow-up found the gap that left: the marks
 *  are three characters out of a family, and the rest of the family — the EMBEDDING, OVERRIDE and
 *  ISOLATE controls — draw nothing either. A description of only those still passed. COST-CTRL-01
 *  closes the family, and the class is now stated in full.
 *
 *  WHAT IS STRIPPED, all of it Cf (FORMAT) except where noted, none of it drawing a glyph:
 *      U+00AD  SOFT HYPHEN                 renders only at a line break the layout chooses; on its
 *                                          own it is nothing at all
 *      U+061C  ARABIC LETTER MARK        ─┐
 *      U+200E  LEFT-TO-RIGHT MARK        ─┤ the bidi MARKS (PR #180). They arrive in text pasted
 *      U+200F  RIGHT-TO-LEFT MARK        ─┘ from Arabic and Hebrew sources as a matter of course
 *      U+200B  ZERO WIDTH SPACE          ─┐
 *      U+200C  ZERO WIDTH NON-JOINER     ─┤ the four the Revisor named on PR #179
 *      U+200D  ZERO WIDTH JOINER         ─┤
 *      U+2060  WORD JOINER               ─┘
 *      U+202A  LEFT-TO-RIGHT EMBEDDING   ─┐
 *      U+202B  RIGHT-TO-LEFT EMBEDDING   ─┤ the bidi EMBEDDING and OVERRIDE controls, and the POP
 *      U+202C  POP DIRECTIONAL FORMATTING─┤ that closes them. They come in pairs in real text and
 *      U+202D  LEFT-TO-RIGHT OVERRIDE    ─┤ a pair on its own — RLE followed by PDF — is a
 *      U+202E  RIGHT-TO-LEFT OVERRIDE    ─┘ two-character description with nothing in it
 *      U+2066  LEFT-TO-RIGHT ISOLATE     ─┐
 *      U+2067  RIGHT-TO-LEFT ISOLATE     ─┤ the ISOLATE controls, the modern replacement for the
 *      U+2068  FIRST STRONG ISOLATE      ─┤ embeddings, and their POP. Same pairing, same result
 *      U+2069  POP DIRECTIONAL ISOLATE   ─┘
 *      U+2061–U+2064                       invisible math operators — no glyph, ever
 *      U+180E  MONGOLIAN VOWEL SEPARATOR   reclassified Cf in Unicode 6.3, so no longer trimmed
 *      U+FEFF  ZERO WIDTH NO-BREAK SPACE   already trimmed today; named so a future engine or
 *                                          polyfill that stops trimming it cannot reopen the hole
 *
 *  U+2065 sits inside the 2060..2069 span and is deliberately NOT in the class: it is unassigned,
 *  so there is no character to have an opinion about. That is why the class is written as two
 *  spans rather than one.
 *
 *  WHAT IS DELIBERATELY NOT STRIPPED, so no reader infers a boundary this does not have. This is
 *  NOT "every character that draws nothing" — it is the format controls, and nothing else:
 *      · the VISIBLE-BLANK family, which are letters and symbols rather than format characters:
 *        U+3164 HANGUL FILLER, U+115F/U+1160 Hangul choseong/jungseong fillers, U+2800 BRAILLE
 *        PATTERN BLANK. Refusing them is a different judgement with a real false-positive risk;
 *      · U+034F COMBINING GRAPHEME JOINER and the other invisible COMBINING marks (Mn), which
 *        attach to a base character and are not free-standing text;
 *      · the VARIATION SELECTORS U+FE00–U+FE0F and U+E0100–U+E01EF, which modify a preceding
 *        glyph rather than standing alone;
 *      · the TAG characters U+E0000–U+E007F, deprecated and vanishingly unlikely in a paste;
 *      · U+2028 LINE SEPARATOR and U+2029 PARAGRAPH SEPARATOR, which `.trim()` already removes as
 *        WhiteSpace and which therefore never reach this class.
 *
 *  Every character IN the class renders as no glyph, so a description made only of them is
 *  unreadable BY CONSTRUCTION and there is none this can turn from valid into blank. Every
 *  character listed as OUT is named so the next reader knows the edge was seen and decided, not
 *  missed. The executed enumeration in the test file derives the covered set from the shipped
 *  rule itself, so this comment cannot drift away from the code beneath it. */
const INVISIBLE_DESCRIPTION =
  /[\u00AD\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g;

/** What an operator would actually be able to read. Used to DECIDE blankness and nowhere else. */
const visibleText = (value: unknown): string =>
  String(value ?? "").replace(INVISIBLE_DESCRIPTION, "").trim();

/** THE RULE ITSELF, in one place, so the browser and the server cannot drift apart.
 *
 *  Both callers need it and they need it to agree: `ReservationDetailClient` runs it on the
 *  unsaved draft row so the operator is answered instantly and no request is sent, and
 *  `addCostLine` runs it again as the authority, because a screen is a courtesy and never a
 *  guard. Two copies of a validation rule is how a screen ends up refusing something the server
 *  accepts, or — far worse here — accepting something the server writes anyway.
 *
 *  Deliberately takes UNKNOWNS, not a typed row: the browser holds `amount` as a STRING (a number
 *  input bound to a number rewrites a half-typed "1." under the operator's fingers), the server
 *  holds it as a number, and an empty box means "not filled in yet" rather than NaN.
 *
 *  COST-ZWSP-01 — BLANKNESS IS DECIDED ON THE VISIBLE TEXT, NOT ON `.trim()` ALONE.
 *
 *  `String.prototype.trim` removes Unicode WhiteSpace and line terminators. It does NOT remove
 *  FORMAT characters, which render as nothing at all. A description pasted as a run of zero-width
 *  characters therefore passed this rule, was written, and appeared on the cost sheet as a row
 *  with no readable name — the same unexplainable line COST-EMPTY-01 exists to prevent, arriving
 *  by a different door. `INVISIBLE_DESCRIPTION` is stripped BEFORE the emptiness test.
 *
 *  IT IS USED ONLY TO DECIDE BLANK. The description that is SAVED is the operator's own string,
 *  untouched — a zero-width joiner inside a real supplier name is meaningful text and this rule
 *  has no business rewriting it. Nothing here normalises what is stored.
 *
 *  Returns the sentence to show, or `null` when the row may be written. */
export function costLineShapeRefusal(description: unknown, amount: unknown): string | null {
  if (!visibleText(description)) return COST_LINE_NEEDS_DESCRIPTION;
  const blank = amount === "" || amount === null || amount === undefined;
  const n = Number(blank ? 0 : amount);
  if (!Number.isFinite(n) || n < 0) return COST_LINE_AMOUNT_INVALID;
  return null;
}

/** The sentence for the LOST-ANSWER throw. Deliberately NOT `DB_REFUSAL_TEXT`, which opens with
 *  "Nothing was written." — the exact promise this module exists to stop making, and the one claim
 *  that is false precisely here. The browser substitutes its own amber sentence and never prints
 *  this; the Error OBJECT must still not carry a false claim, because the next thing to read it
 *  would reproduce the original duplicate-row bug verbatim. */
export const COST_LOST_ANSWER =
  "KARVEN did not get an answer from the database. This change may or may not have been saved — reload the page and check before trying again.";

/** When `actionContext` refuses but says nothing an operator can use. */
export const CONTEXT_REFUSED_FALLBACK =
  "KARVEN could not confirm who you are signed in as. Sign in again and reopen this reservation.";

/** Every sentence this module can put in front of an operator. */
export const COST_REFUSAL_MESSAGES: readonly string[] = [
  COST_NOT_FOUND, TOUR_STARTED_MONEY, ARCHIVED_ADJUSTMENT, CORRECTION_REASON_REQUIRED,
  LINKED_SERVICE_LINE, CONTEXT_REFUSED_FALLBACK, DB_REFUSAL_TEXT,
  COST_LINE_NEEDS_DESCRIPTION, COST_LINE_AMOUNT_INVALID,
] as const;

/* ── THE DISCRIMINATOR ────────────────────────────────────────────────────────────────────────
 * The load-bearing rule, moved out of `"use server"` so it can be CALLED.
 *
 * supabase-js does not throw on transport failure — `shouldThrowOnError` is false by default, so
 * postgrest-js RETURNS a dropped socket, an aborted request or a non-JSON 5xx from the gateway in
 * the very same `error` field a constraint violation arrives in. Writes are never auto-retried, so
 * the write MAY ALREADY HAVE COMMITTED when one of those appears. Treating every `error` as a
 * refusal would promise "nothing was written" on exactly the failure amber was built for, and the
 * operator, told to try again, would add a second cost line.
 *
 * The discriminator is the CODE. A real Postgres/PostgREST decision always carries one (23505,
 * 42501, P0001, PGRST116…); the transport paths above carry none. */

/** The codes under which KARVEN raises its OWN operator sentences — READ OUT OF THE MIGRATIONS,
 *  not assumed, and there are two:
 *    P0001  a bare `raise exception` — 0039's correction-reason and not-found sentences;
 *    23514  `raise … using errcode = 'check_violation'` — how 0037's ARCHIVED FINANCIAL LOCK and
 *           0073's service-line guards chose to raise.
 *  Allowing only P0001 (the first version of this) silenced 0037 entirely: Finance correcting a
 *  cost on an archived reservation was told "check the values and try again" — a loop no value
 *  change can leave — instead of the one instruction that works. Trust the migrations, not the
 *  shape they were expected to have.
 *
 *  The TEXT is deny-by-default underneath: a genuine CHECK violation still carries
 *  'violates check constraint' / 'relation "', both of which safeDatabaseMessage redacts. A
 *  message ALLOW-list could only ever name the leaks somebody already thought of — `numeric field
 *  overflow` and `canceling statement due to statement timeout` are both reachable from this
 *  screen and neither is in DB_INTERNAL_SIGNS. */
export const AUTHORED_DB_CODES: ReadonlySet<string> = new Set(["P0001", "23514"]);

/** Our own raised sentence if the code says it is one, otherwise the neutral refusal text. Total:
 *  a missing code, a missing message and a leaky message all land on `DB_REFUSAL_TEXT`. */
export function authoredOrNeutral(err: DriverError | null | undefined): string {
  return AUTHORED_DB_CODES.has(String(err?.code ?? ""))
    ? safeDatabaseMessage(err?.message)
    : DB_REFUSAL_TEXT;
}

/** Did the database DECIDE, or did we simply never hear back?
 *
 *  Returns a refusal when a SQLSTATE came back — the transaction rolled back, "nothing was
 *  written" is true, and retrying after a correction is safe. Returns `null` when there is no
 *  code, and null is the important half: it is the caller's instruction to THROW an unmarked
 *  lost-answer error so the screen says amber. A classifier that answers for every input is not a
 *  classifier, and here it would be a classifier that invents duplicate money rows. */
export function classifyWriteError(err: DriverError | null | undefined): CostRefusal | null {
  return String(err?.code ?? "")
    ? deny("WRITE_REFUSED", authoredOrNeutral(err))
    : null;
}

/** A read that runs BEFORE any write on the same path. Its failure means the write was never
 *  attempted, so "nothing was written" is unconditionally true and it is ALWAYS a refusal — code
 *  or no code. Routing these through the discriminator above told the operator a delete "may
 *  already be gone" when the DELETE had never been issued, and an insert "may already be on the
 *  reservation" when nothing had been inserted. On a money screen a false maybe is not harmless. */
export function classifyPreCheckError(err: DriverError | null | undefined): CostRefusal {
  return deny("READ_FAILED", authoredOrNeutral(err));
}

/** `actionContext` refuses deterministically ("Not signed in.", "…no office assigned…") and writes
 *  nothing, so its sentence is a decision and must reach the screen as one. Read here on the
 *  SERVER, where the throw crosses no boundary and the words are still intact — and sanitised, so
 *  that an unexpected failure inside the context builder cannot smuggle driver text onto a money
 *  screen under the authority of a red refusal. */
export function contextRefusalText(err: unknown): string {
  // Only an Error is trusted to carry an authored sentence — `actionContext` throws nothing else.
  // Stringifying whatever turns up would let `0`, `null` or an object become a red refusal that
  // says "0" on a money screen.
  if (!(err instanceof Error)) return CONTEXT_REFUSED_FALLBACK;
  const text = err.message.trim();
  return !text || isDatabaseInternalMessage(text) ? CONTEXT_REFUSED_FALLBACK : text;
}
