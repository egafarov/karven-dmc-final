// A-008 MONEY-02 — the service-line panel's refusal vocabulary, its input rules, and the two
// judgements that decide what an operator is told when a write does not go through.
//
// WHY IT EXISTS. Same two reasons as costWriteOutcome.ts next door, and the second is again the
// one that pays.
//
// 1. TRANSPORT. A sentence THROWN from a server action is replaced by Next in a production build
//    with a generic message plus a digest. The `KARVEN_REFUSED:` marker does not survive that, so
//    every decided refusal reaches the panel unmarked, classifies `unconfirmed`, and is painted
//    AMBER. Amber says "this MAY already be on the record — go and check". Said over a guard that
//    ran BEFORE the RPC was called, that is a false statement about money: it sends an operator to
//    look for a service line that cannot exist, in the same words used when one really might.
//    `saveResult.ts` named serviceLineActions.ts as still carrying the defect. This is that slice.
//
// 2. EXECUTABILITY. The rules that decide WHICH refusal — a zero per-person quantity, an unknown
//    category, a partial update payload, and above all whether a database error is a decision or a
//    lost answer — lived inside a `"use server"` module where no test can call them. They are
//    rules about money and they now live here, where the tests CALL them.
//
// WHAT DELIBERATELY STILL THROWS, in the action rather than here: a lost answer. A driver error
// with no SQLSTATE means the write may or may not have landed, and "we do not know" is not a
// decision. Those keep throwing UNMARKED and keep reading amber, which is already correct for them.
//
// Relative imports, not `@/`: this module is imported DIRECTLY by tests and the alias does not
// resolve under vitest — the same reason costWriteOutcome.ts and teamWriteOutcome.ts do it.
import {
  isDatabaseInternalMessage, safeDatabaseMessage, DB_REFUSAL_TEXT,
} from "../ui/saveOutcome";
import { type SaveResult, deny } from "../ui/saveResult";
import { SERVICE_LINE_CATEGORIES } from "./direct";
import { oneOf } from "../validate";

/** A refusal, narrowed out of the shared result so the helpers below can be typed honestly. The
 *  SAME shape `saveResult.ts` defines — narrowed, not redefined — so it is assignable to
 *  `SaveResult<T>` for any T and every converted action can simply return it. */
export type ServiceLineRefusal = Extract<SaveResult<unknown>, { ok: false }>;

/** The shape a driver hands back. Deliberately structural: `postgrest-js` returns an object, not
 *  an Error, and this module must judge it without importing the driver. */
export interface DriverError { message?: string | null; code?: string | null }

/** The line payload, moved here from the action so that the rules which judge it can be executed
 *  by a test. Unchanged field for field — this slice changes how a refusal travels, not what the
 *  caller sends. */
export interface ServiceLineInput {
  name: string;
  category?: string;               // SERVICE_LINE_CATEGORIES; unknown → 'other'
  supplierId?: string | null;      // REQUIRED by the RPC when cost > 0
  serviceDate?: string | null;
  sellBasis?: string;              // 'pp' | 'total'
  sellQty?: number;                // pax multiplier for 'pp' (pre-filled from expected_pax in PR-2 UI)
  sellUnitPrice?: number;
  costBasis?: string;
  costQty?: number;
  costUnitPrice?: number;
  costCurrency?: string;           // free-form (AZN/GEL/USD/EUR…); sale currency is derived server-side
  note?: string;
}

/* ── THE AUTHORED SENTENCES ───────────────────────────────────────────────────────────────────
 * Carried over WORD FOR WORD from serviceLineActions.ts. This slice changes how they travel, not
 * what they say; naming them here is what lets a test assert the exact sentence an operator reads.
 * Where one of them differs from the cost sheet's wording for the same rule, it is left ALONE and
 * reported — re-wording an operator-facing sentence is a product decision, not a transport fix. */

/** RLS filtered the reservation out, or it is not there. */
export const SERVICE_LINE_NOT_FOUND = "Not found or not permitted.";

/** v1 scope: service lines exist only on reservations created without a quotation. */
export const QUOTE_BASED_RESERVATION =
  "Service lines are only for direct reservations — this reservation originates from a quotation.";

/** The phase money-gate. NOTE for the reader: the cost sheet says the same rule in different words
 *  (`TOUR_STARTED_MONEY` in costWriteOutcome.ts) and both boxes sit on the SAME screen. That is a
 *  real UX defect and it predates this slice; it is reported, not silently rewritten here. */
export const TOUR_STARTED_SERVICE_LINE =
  "Tour has started — only Finance, Master or Admin can edit prices/costs.";

export const SERVICE_NAME_REQUIRED = "Service name is required.";

/** A zero/invalid per-person quantity is an ERROR, never a silent 1 — a coerced quantity would
 *  invent revenue out of a caller mistake. */
export const PER_PERSON_QTY_POSITIVE = "Per-person quantity must be greater than zero.";

/** An unknown category must surface loudly: silently filing it under 'other' would put hotel cost
 *  in the wrong bucket in AP reporting. */
export const UNKNOWN_SERVICE_CATEGORY = "Unknown service category.";

export const SUPPLIER_NOT_VISIBLE = "Supplier not found or not visible.";

/** An UPDATE must echo the whole line: a partial payload would silently re-default basis, qty and
 *  prices, and that MOVES MONEY. Creates may omit the cost fields (a zero-cost line). */
export const FULL_ECHO_REQUIRED = "Service line updates must send the complete line (full echo).";

/** The sentence for the LOST-ANSWER throw. Deliberately NOT `DB_REFUSAL_TEXT`, which opens with
 *  "Nothing was written." — the one claim that is false precisely here. The browser substitutes its
 *  own amber sentence and never prints this; the Error OBJECT must still not carry a false claim,
 *  because the next thing to read it would reproduce the duplicate-line bug verbatim. */
export const SERVICE_LINE_LOST_ANSWER =
  "KARVEN did not get an answer from the database. This service may or may not have been saved — reload the page and check the Services list before trying again.";

/** When `actionContext` refuses but says nothing an operator can use. */
export const CONTEXT_REFUSED_FALLBACK =
  "KARVEN could not confirm who you are signed in as. Sign in again and reopen this reservation.";

/** Every sentence this module can put in front of an operator. */
export const SERVICE_LINE_REFUSAL_MESSAGES: readonly string[] = [
  SERVICE_LINE_NOT_FOUND, QUOTE_BASED_RESERVATION, TOUR_STARTED_SERVICE_LINE,
  SERVICE_NAME_REQUIRED, PER_PERSON_QTY_POSITIVE, UNKNOWN_SERVICE_CATEGORY,
  SUPPLIER_NOT_VISIBLE, FULL_ECHO_REQUIRED, CONTEXT_REFUSED_FALLBACK, DB_REFUSAL_TEXT,
] as const;

/* ── THE DISCRIMINATOR ────────────────────────────────────────────────────────────────────────
 * supabase-js does not throw on transport failure — `shouldThrowOnError` is false by default, so
 * postgrest-js RETURNS a dropped socket, an aborted request or a non-JSON 5xx from the gateway in
 * the very same `error` field a rolled-back RPC arrives in. Writes are never auto-retried, so the
 * transaction MAY ALREADY HAVE COMMITTED when one of those appears.
 *
 * Before this slice, `serviceLineActions.ts` had NO code gate at all: every `error` became a marked
 * refusal claiming the transaction rolled back. `upsert_reservation_service_line` writes a service
 * line AND its linked reservation_cost row in one transaction, so a false "nothing was written" on
 * a dropped socket is an invitation to press Add again and enter the money twice — on a table with
 * no idempotency key. That is the defect this discriminator closes.
 *
 * The discriminator is the CODE. A real Postgres/PostgREST decision always carries one; the
 * transport paths above carry none. */

/** The codes under which KARVEN raises its OWN operator sentences ON THIS PATH — RE-DERIVED from
 *  the migrations for this slice, deliberately NOT copied from the cost sheet's list.
 *
 *  Reachable writes: `upsert_reservation_service_line` and `cancel_reservation_service_line`
 *  (0073), both SECURITY INVOKER, writing `reservation_service_line` and `reservation_cost`.
 *  Everything those two statements can fire:
 *    P0001  every bare `raise exception` in the two RPC bodies — 23 of them, all authored prose.
 *    23514  `raise … using errcode = 'check_violation'` — 0073's own tamper-guard trigger (two
 *           sentences) and 0037's ARCHIVED FINANCIAL LOCK (one). Allowing only P0001 would silence
 *           0037 exactly as it did on the cost sheet.
 *  The other triggers on those two tables cannot raise at all: 0032 and 0033 are office-scope
 *  stampers and 0036 is `audit_capture` — verified, none contains a `raise`.
 *
 *  The set happens to match the cost sheet's. That is a coincidence of the same two mechanisms,
 *  not a copy: the derivation above stands on its own, and the SHAPE gate below is what this path
 *  adds, because the code alone is not enough. */
export const AUTHORED_DB_CODES: ReadonlySet<string> = new Set(["P0001", "23514"]);

/** The longest sentence 0073/0037 can raise is 112 characters. A cap well above that bounds an
 *  unexpected multi-clause dump without touching anything the migrations actually say. */
export const AUTHORED_SENTENCE_MAX = 240;

/** An authored sentence opens with a capital followed by a lowercase letter or a space
 *  ("Not found…", "A cancelled service line…"). Two families of text fail it, and both must:
 *    · SCREAMING_SNAKE tokens — `ROLE_NOT_ALLOWED`, `CATEGORY_IS_NA`, `ASSIGNMENT_NOT_FOUND`,
 *      `CORE3A: reservation % not found`, `PARTNER_NOT_FOUND: …` — capital followed by capital;
 *    · PostgreSQL's own error text, which by its style guide always begins lowercase
 *      ("new row for relation … violates check constraint …").
 *  The second is why the shape gate is load-bearing rather than decorative: a GENUINE check
 *  constraint on this very table (`sell_qty > 0`, `cost_unit_price >= 0`) raises 23514 — the same
 *  SQLSTATE as 0037's authored lock — so the code cannot separate them and the shape can. */
export const AUTHORED_SENTENCE_START = /^[A-Z](?:[a-z]|\s)/;

/** Is this message KARVEN-authored operator prose, rather than a token or driver text?
 *  Total, and deny-by-default: anything that is not a string, is empty, spans lines, is a single
 *  word, is over-long, or opens the wrong way is NOT authored. */
export function isAuthoredOperatorSentence(message: unknown): boolean {
  if (typeof message !== "string") return false;
  const text = message.trim();
  return text.length > 0
    && text.length <= AUTHORED_SENTENCE_MAX
    && !text.includes("\n")
    && text.includes(" ")
    && AUTHORED_SENTENCE_START.test(text);
}

/** Our own raised sentence if BOTH the code and the shape say it is one, otherwise the neutral
 *  refusal text. Three independent filters, in order of how much they can be trusted: the CODE
 *  (what the migrations raise under), the SHAPE (authored prose, not a token and not server text),
 *  and finally `safeDatabaseMessage`'s redaction list. Any one of them failing yields
 *  `DB_REFUSAL_TEXT` — a missing code, a missing message, a token and a leaky sentence all land
 *  there, which is what makes this total. */
export function authoredOrNeutral(err: DriverError | null | undefined): string {
  if (!AUTHORED_DB_CODES.has(String(err?.code ?? ""))) return DB_REFUSAL_TEXT;
  if (!isAuthoredOperatorSentence(err?.message)) return DB_REFUSAL_TEXT;
  return safeDatabaseMessage(err?.message);
}

/** Did the database DECIDE, or did we simply never hear back?
 *
 *  Returns a refusal when a SQLSTATE came back — the transaction rolled back, "nothing was written"
 *  is true, and correcting and retrying is safe. Returns `null` when there is no code, and null is
 *  the important half: it is the caller's instruction to THROW an unmarked lost-answer error so the
 *  screen says amber. A classifier that answers for every input is not a classifier, and on this
 *  path it would be one that invents duplicate service lines and duplicate supplier cost. */
export function classifyServiceLineRpcError(err: DriverError | null | undefined): ServiceLineRefusal | null {
  return String(err?.code ?? "")
    ? deny("WRITE_REFUSED", authoredOrNeutral(err))
    : null;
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

/* ── THE INPUT RULES ──────────────────────────────────────────────────────────────────────────
 * Lifted out of the action's `rpcParams` unchanged — same conditions, same order, same sentences.
 * They moved for one reason: each of them decides whether money is written, and inside
 * `"use server"` a test could only ever match them as a string. Here a test CALLS them.
 * The ORDER they are applied in is the action's business and is asserted there; each rule below
 * answers exactly one question and returns `null` when it has nothing to refuse. */

/** The RPC's `p_supplier_id` is a uuid column: a non-uuid would be rejected as invalid syntax by
 *  Postgres, which is driver text an operator can do nothing with. Refused here by shape instead,
 *  in the words the RPC itself would have used. */
export const isUuid = (s: string): boolean => /^[0-9a-f-]{36}$/i.test(s);

export function checkServiceName(name: unknown): ServiceLineRefusal | null {
  return typeof name === "string" && name.trim()
    ? null
    : deny("INVALID_INPUT", SERVICE_NAME_REQUIRED);
}

/** Basis 'total' means "this IS the price" and forces qty 1; 'pp' multiplies by a quantity that
 *  must be greater than zero. Both quantities are already resolved by the caller. */
export function checkQuantities(sellQty: number, costQty: number): ServiceLineRefusal | null {
  return sellQty <= 0 || costQty <= 0
    ? deny("INVALID_INPUT", PER_PERSON_QTY_POSITIVE)
    : null;
}

/** Absent/empty → 'other'. Anything else must be a known category or it is refused; it is never
 *  quietly downgraded. */
export function resolveServiceCategory(
  raw: string | null | undefined,
): { ok: true; category: string } | ServiceLineRefusal {
  if (raw == null || raw === "") return { ok: true, category: "other" };
  const category = oneOf(raw, SERVICE_LINE_CATEGORIES, "__invalid__" as never) as string;
  return category === "__invalid__"
    ? deny("INVALID_INPUT", UNKNOWN_SERVICE_CATEGORY)
    : { ok: true, category };
}

export function checkSupplierId(supplierId: string | null | undefined): ServiceLineRefusal | null {
  return supplierId && !isUuid(supplierId)
    ? deny("INVALID_INPUT", SUPPLIER_NOT_VISIBLE)
    : null;
}

/** An UPDATE (id !== null) must carry the complete line. A create may omit the cost fields. */
export function checkFullEcho(id: string | null, input: ServiceLineInput): ServiceLineRefusal | null {
  if (id === null) return null;
  return input.sellBasis === undefined || input.costBasis === undefined
      || input.sellUnitPrice === undefined || input.costUnitPrice === undefined
    ? deny("INVALID_INPUT", FULL_ECHO_REQUIRED)
    : null;
}
