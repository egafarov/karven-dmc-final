// PARTNER-WRITE-01 — what actually happened when somebody pressed Save on /partners/[id].
//
// THE DEBT. PR #159 cleaned /settings and its own review named what it deliberately left behind:
// the partner detail screen still had NO wrapper at all. Eight write handlers, six actions, and
// every one of them ended in the same shape:
//     catch (e) { setMsg(e instanceof Error ? e.message : String(e)); }
// On a good day that printed PostgREST at a travel agent ("new row violates row-level security
// policy for table \"partner\""). On a bad day — any production build — Next replaced the thrown
// sentence with its own generic page text plus a `digest`, so the operator was told nothing at
// all. Two of the cards then chose the COLOUR by sniffing the sentence (`msg.includes("✓")`),
// which is how a database refusal came to render in the green of a save that worked. One handler
// (deactivating a contact) had no catch whatsoever: the write failed in silence and the row just
// stayed on screen.
//
// THE SHAPE OF THE CURE is the one this repo has now used on every other write screen: an action
// RETURNS what it DECIDED. A returned value proves two things at once — the request reached the
// server, and the server chose. A REJECTION proves neither, so it is never a refusal: it is "we
// do not know", it is amber, and it must send the operator to LOOK rather than to press again.
//
// WHY THIS IS NOT `lib/settings/writeOutcome`. The two unions would look alike today and would
// stop looking alike the moment either screen learns a new answer — and the partner screen already
// has one that settings does not: a city request can be DECIDED and still write nothing ("that
// city already exists"). Fusing them would force one screen's vocabulary onto the other's
// decisions. The three TONES are shared (lib/ui/saveOutcome, one vocabulary for the whole app);
// the decisions are not.
//
// PURE: no React, no DB, no server runtime. Tested in partnerWriteOutcomePartnerWrite01.test.tsx.

import {
  type ScreenMessage, type ScreenTone, DB_REFUSAL_TEXT, isDatabaseInternalMessage,
} from "../ui/saveOutcome";
// A-008 PARTNER-01 — "is there a SQLSTATE" is ONE question with ONE answer, and it is already
// answered in convertOutcome. lib/reservation and lib/template both reach across for it rather
// than keep a private copy; a second copy is how two screens come to disagree about what a
// dropped socket means. Nothing else is borrowed from the quote domain.
import { databaseAnswered } from "../quote/convertOutcome";

/** Everything a partner-detail write can DECIDE. Total on purpose: the message mapper switches
 *  over it exhaustively, so a new kind cannot be added without authoring its sentence. */
export type PartnerWriteResult =
  /** the write is on the record. `note` overrides the subject's default sentence when one
   *  handler has more than one thing it can successfully do (the pax-tier card saves a setup
   *  and removes one through the same call). */
  | { kind: "saved"; note?: string }
  /** the server DECIDED, nothing was written, and that is not a failure — the operator simply
   *  has to look somewhere else. "That city is already in the catalogue" is the whole reason
   *  this kind exists: green would claim a write that never happened, red would claim a refusal
   *  the server never made. */
  | { kind: "noted"; message: string }
  /** the role gate said no — before any write was attempted.
   *
   *  A-008 PARTNER-01 — `reason` is the same idea as `saved.note`, and exists for the same
   *  reason: one handler can be refused for more than one distinct cause, and collapsing them
   *  loses the half the operator can act on. The pax-tier save has exactly that shape — the
   *  APPLICATION gate refuses a role that may not touch the catalogue at all, while the 0067
   *  column guard refuses an Admin/Master who may, but not for THIS partner's office tree. The
   *  subject-derived sentence is right for the first and misleading for the second, because a
   *  Master reading "only an Admin or the office-tree Master may…" is being told they qualify.
   *  Omitted, the sentence is exactly what it was before this slice. */
  | { kind: "not_permitted"; reason?: string }
  /** the input itself is wrong, and the sentence says how to fix it */
  | { kind: "invalid"; message: string }
  /** the row is gone, or is not visible/writable to this operator */
  | { kind: "not_found" }
  /** the database answered, and its answer was no. Its text is never shown. */
  | { kind: "not_saved" };

export type PartnerWriteKind = PartnerWriteResult["kind"];

export const PARTNER_WRITE_KINDS: readonly PartnerWriteKind[] =
  ["saved", "noted", "not_permitted", "invalid", "not_found", "not_saved"] as const;

/** One partner-detail write path, in the operator's words. Kept next to the union rather than
 *  inside each card so the eight paths cannot drift into eight dialects of the same four
 *  sentences — and so a test can iterate ALL of them. */
export interface PartnerWriteSubject {
  /** the thing being changed, as it reads after "change …" */
  readonly what: string;
  /** who is allowed to change it, as it reads after "Only …" */
  readonly who: string;
  /** what the operator gains by it having worked — authored here, shown on success */
  readonly saved: string;
  /** true when pressing the button again could put a SECOND row on the record */
  readonly duplicates?: boolean;
}

const S = (
  what: string, who: string, saved: string, duplicates = false,
): PartnerWriteSubject => ({ what, who, saved, duplicates });

/** The catalogue role set (lib/partner/catalogueAccess), said the way an operator says it. */
const CATALOGUE = "an Admin or the office-tree Master";
/** Payment terms and credit limit are gated one step tighter (owner decision 2026-07-22). */
const PAYMENT = "an Admin, Master or Finance";

/** Every write path reachable from the partner detail screen, keyed by its HANDLER.
 *  Two keys share one server action on purpose: `updatePartner` is pressed from the profile card
 *  and from the payment card, and the two say different things to the operator about what
 *  changed and who may change it. The keys ARE the inventory — the guard test scans the partner
 *  action file and fails if a write reachable from this screen has no subject here, which is how
 *  a ninth handler cannot quietly ship with a raw catch. */
export const PARTNER_WRITE_SUBJECTS = {
  saveProfile: S("this partner's profile and commercial terms", CATALOGUE,
    "Saved — the partner's profile and terms are up to date."),
  savePaymentPolicy: S("this partner's payment policy", PAYMENT,
    "Payment policy saved — new reservations start from it; reservations already made keep their own snapshot."),
  saveGeography: S("this partner's country, city and languages", CATALOGUE,
    "Geography saved — country, city and languages are up to date."),
  requestCity: S("the city catalogue", CATALOGUE,
    "City request submitted — it stays pending until an Admin or the office-tree Master approves it."),
  addContact: S("this partner's contacts", CATALOGUE,
    "Contact added.", true),
  deactivateContact: S("this contact", CATALOGUE,
    "Contact deactivated — it stays on the record and is no longer offered."),
  setDefaultBrand: S("this partner's default document brand", CATALOGUE,
    "Default brand changed — this partner's documents use it unless a reservation overrides it."),
  savePaxTiers: S("this partner's default pax tiers", CATALOGUE,
    "Partner default setup saved."),
} as const satisfies Record<string, PartnerWriteSubject>;

export type PartnerWritePath = keyof typeof PARTNER_WRITE_SUBJECTS;

export const PARTNER_WRITE_PATHS =
  Object.keys(PARTNER_WRITE_SUBJECTS) as readonly PartnerWritePath[];

/** The sentence shown when the row is not there — or is there but not this operator's to touch.
 *  The two cases are indistinguishable from the client on purpose (naming which one it is would
 *  leak whose rows exist), so the sentence covers both and says what was NOT done. */
export const PARTNER_NOT_FOUND_TEXT =
  "KARVEN could not find that partner record, or it is not yours to change. Nothing was changed — reload the page and look again.";

/** Tone follows the KIND, never the words. Sniffing the sentence (`msg.includes("✓")`) is what
 *  painted a database refusal green on two of these cards before this slice. */
export function partnerWriteTone(result: PartnerWriteResult): ScreenTone {
  if (result.kind === "saved") return "ok";
  if (result.kind === "noted") return "warn";
  return "err";
}

/** LAST LINE OF DEFENCE. `invalid`, `noted` and a `saved` note carry a sentence chosen by the
 *  caller, and the whole point of this slice is that a driver's sentence must never reach an
 *  operator. The actions are already written not to relay one — but "written not to" is a habit,
 *  and one `message: error.message` in a future action would undo the slice silently. Anything
 *  that reads like Postgres or PostgREST is replaced here, where every path passes. */
function authoredOnly(message: string, fallback: string): string {
  const text = String(message ?? "").trim();
  return !text || isDatabaseInternalMessage(text) ? fallback : text;
}

/** The decided answer, as one value the caller cannot split apart. */
export function partnerWriteMessage(
  result: PartnerWriteResult, subject: PartnerWriteSubject,
): ScreenMessage {
  const tone = partnerWriteTone(result);
  switch (result.kind) {
    case "saved":
      return { text: result.note ? authoredOnly(result.note, subject.saved) : subject.saved, tone };
    case "noted":
      return { text: authoredOnly(result.message, DB_REFUSAL_TEXT), tone };
    case "not_permitted": {
      const bySubject = `Only ${subject.who} may change ${subject.what}. Nothing was changed.`;
      return { text: result.reason ? authoredOnly(result.reason, bySubject) : bySubject, tone };
    }
    case "invalid":
      return { text: `${authoredOnly(result.message, DB_REFUSAL_TEXT)} Nothing was changed.`, tone };
    case "not_found":
      return { text: PARTNER_NOT_FOUND_TEXT, tone };
    case "not_saved":
      return { text: DB_REFUSAL_TEXT, tone };
  }
}

/** A success this screen authored locally rather than reading off a result — the pax-tier card
 *  has two different things it can succeed at through one call. Text and tone still travel as
 *  one value, which is the whole point of the type. */
export function partnerSavedMessage(subject: PartnerWriteSubject, note?: string): ScreenMessage {
  return partnerWriteMessage({ kind: "saved", note }, subject);
}

/** No usable answer came back: a dropped socket, a 503 from the route revalidate, a masked
 *  framework error. It is NOT a refusal — the write may already be on the record — so it is
 *  amber, it says what to look at, and where a second press could create a second row it says
 *  that too. "Try again" on its own is how the duplicate gets made. */
export function partnerUnconfirmedMessage(subject: PartnerWriteSubject): ScreenMessage {
  const tail = subject.duplicates
    ? " before you press it again, because pressing it twice can create a second entry."
    : " before you press it again.";
  return {
    text: `KARVEN could not confirm whether ${subject.what} changed. Reload this page and check${tail}`,
    tone: "warn",
  };
}

/** Total guard for what a server action actually returned. An action that stops answering — a
 *  refactor that drops the return, a framework that hands back something else — must not be read
 *  as success; anything unrecognised is the same "we do not know" as a rejection. */
export function isPartnerWriteResult(value: unknown): value is PartnerWriteResult {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const kind = (value as { kind?: unknown }).kind;
  if (typeof kind !== "string" || !(PARTNER_WRITE_KINDS as readonly string[]).includes(kind)) return false;
  if (kind === "invalid" || kind === "noted") {
    const m = (value as { message?: unknown }).message;
    return typeof m === "string" && m.trim().length > 0;
  }
  if (kind === "saved") {
    const n = (value as { note?: unknown }).note;
    return n === undefined || (typeof n === "string" && n.trim().length > 0);
  }
  // A-008 PARTNER-01 — an optional field is held to the same standard as `saved.note`: absent is
  // fine, present-and-blank is not. A refusal carrying an empty reason would fall through to the
  // subject sentence anyway, but it is a shape nothing in this app produces, and a guard that
  // waves through shapes nobody produces is how a malformed answer gets read as a decision.
  if (kind === "not_permitted") {
    const r = (value as { reason?: unknown }).reason;
    return r === undefined || (typeof r === "string" && r.trim().length > 0);
  }
  return true;
}

/** What the browser shows for whatever came back. The ONE function every partner handler calls
 *  on the resolved path, so no card has to know the union at all. */
export function partnerWriteScreenMessage(
  value: unknown, subject: PartnerWriteSubject,
): ScreenMessage {
  return isPartnerWriteResult(value)
    ? partnerWriteMessage(value, subject)
    : partnerUnconfirmedMessage(subject);
}

// The authored sentences the partner actions may put in an `invalid` or `noted` result. They live
// here, beside the union, because a test must be able to prove that every one of them was
// AUTHORED for an operator — not a sentence a driver wrote.

export const PARTNER_COUNTRY_REQUIRED =
  "Country is required and cannot be cleared.";
export const PARTNER_COUNTRY_UNKNOWN =
  "Unknown country — pick one from the list.";
export const PARTNER_CITY_UNKNOWN =
  "That city is not in the approved catalogue.";
export const PARTNER_CITY_COUNTRY_MISMATCH =
  "The selected city belongs to another country — changing the country clears the city (confirm in the form).";
export const PARTNER_CITY_NEEDS_COUNTRY =
  "Pick a country before picking a city.";
export const PARTNER_PAYMENT_ONE_UNIT =
  "Payment policy is saved as one unit — send term, method and day fields together.";
export const PARTNER_CONTACT_NAME_REQUIRED =
  "A contact name is required.";
export const PARTNER_LANGUAGE_UNKNOWN =
  "One or more language codes are not on the approved list — pick languages from the list.";
export const CITY_REQUEST_COUNTRY_FIRST =
  "Save the Partner Country first, then request a missing City.";
export const CITY_REQUEST_COUNTRY_MISMATCH =
  "The requested country must match the partner's saved country.";
export const CITY_REQUEST_NAME_INVALID =
  "A city name is required (at most 120 characters).";
/** Decided, and nothing was written — `noted`, not a refusal and not a save. */
export const CITY_REQUEST_EXISTS =
  "That city is already in the approved catalogue — nothing was requested. Pick it from the City list above.";
export const CITY_REQUEST_ALREADY_PENDING =
  "That city has already been requested and is still pending approval — nothing new was submitted.";

/* ── A-008 PARTNER-01 — the two sentences the pax-tier save authors ─────────────────────────── */

/** The 0067 column guard refused: the operator IS an Admin or a Master, but this partner's office
 *  is outside their tree. Carried as `not_permitted.reason` rather than left to the subject
 *  sentence, which would tell a Master that only a Master may do what they were just refused.
 *
 *  It names no table, no trigger, no SQLSTATE and no policy. The database's own text on this path
 *  is the bare token `PARTNER_PAX_TIERS_FORBIDDEN`, which is not a sentence and is never shown. */
export const PARTNER_PAX_TIERS_OTHER_OFFICE =
  "You may only manage default tiers for partners inside your office tree. Nothing was changed.";

/** Fallback when the shared row validator refuses a setup but its own sentence cannot be relayed
 *  (blank, or something that reads like driver text). The validator normally authors a sharper
 *  one naming the row — this is the floor, not the usual answer. Mirrors exactly what
 *  PARTNER_PAYMENT_ONE_UNIT does for `validatePaymentPolicy` a few actions above. */
export const PARTNER_PAX_TIERS_INVALID =
  "One or more tier rows are not valid — check pax, vehicle and the two markup values.";

/** Every sentence a partner detail action may author into an `invalid` result. */
export const PARTNER_INVALID_MESSAGES: readonly string[] = [
  PARTNER_COUNTRY_REQUIRED, PARTNER_COUNTRY_UNKNOWN, PARTNER_CITY_UNKNOWN,
  PARTNER_CITY_COUNTRY_MISMATCH, PARTNER_CITY_NEEDS_COUNTRY, PARTNER_PAYMENT_ONE_UNIT,
  PARTNER_CONTACT_NAME_REQUIRED, PARTNER_LANGUAGE_UNKNOWN,
  CITY_REQUEST_COUNTRY_FIRST, CITY_REQUEST_COUNTRY_MISMATCH, CITY_REQUEST_NAME_INVALID,
  PARTNER_PAX_TIERS_INVALID,
] as const;

/** Every sentence a partner detail action may author into a `not_permitted` REASON. One today.
 *  It is its own list rather than a member of the `invalid` one because the two answer different
 *  questions — "you may not" against "that value is wrong" — and a test that iterates them must
 *  not be able to prove a sentence clean in the wrong category. */
export const PARTNER_NOT_PERMITTED_REASONS: readonly string[] = [
  PARTNER_PAX_TIERS_OTHER_OFFICE,
] as const;

/** Every sentence a partner detail action may author into a `noted` result. */
export const PARTNER_NOTED_MESSAGES: readonly string[] = [
  CITY_REQUEST_EXISTS, CITY_REQUEST_ALREADY_PENDING,
] as const;

/* ── A-008 PARTNER-01 — the pax-tier UPDATE's error, classified ─────────────────────────────────
 *
 * THE ALLOW-LIST, RE-DERIVED FOR THIS EXACT PATH — not copied from PR #166 or #167.
 *
 * The statement is `update partner set default_pax_tiers, updated_at where id = ?`. Read against
 * the 82 migrations, exactly one trigger fires on that SET list: `partner_pax_tiers_guard` (0067,
 * `before insert or update of default_pax_tiers`). Three other triggers exist on `public.partner`
 * and none of them can fire here — `partner_geography_guard` watches country_code/city_id (0069),
 * `partner_payment_policy_guard` watches the four payment columns (0070), and `audit_partner_s1`
 * watches those six (0070). `audit_partner` (0069) does fire, but it is AFTER and it only inserts
 * an audit row.
 *
 * So the reachable errors are: the 0067 guard, the `partner_write` RLS policy (0010/0053/0066),
 * the `partner_default_pax_tiers_shape` CHECK (0067), and a failure inside the audit insert.
 *
 * AND THE SQLSTATE DECIDES NOTHING. 0067 raises with `errcode = 'insufficient_privilege'` — 42501,
 * which is the SAME code PostgreSQL uses for a plain RLS denial. A bare `{42501}` allow-list would
 * therefore admit the driver's own "new row violates row-level security policy…" as though KARVEN
 * had authored it. PR #166's `{P0001, 23514}` would have admitted nothing at all here, and PR
 * #167's shape gate would have had nothing to gate: what 0067 raises is the bare SCREAMING_SNAKE
 * token `PARTNER_PAX_TIERS_FORBIDDEN`, which is not a sentence and must never be shown.
 *
 * CONCLUSION: no database prose is admitted on this path, at all. The token is a NAMED CONDITION —
 * it is matched, and KARVEN's own sentence is returned in its place. Everything else with a code
 * is a decision reported neutrally; everything without one is a lost answer and is not this
 * function's to decide.
 */

/** The two fields of a driver error this classifier reads. Declared locally so the module stays
 *  free of the client library's types — it is pure, and it is tested without a database. */
export interface PartnerDriverError {
  readonly message?: string | null;
  readonly code?: string | null;
}

/** The one condition 0067 raises by name. Matched as a TOKEN, never rendered. */
export const PARTNER_PAX_TIERS_FORBIDDEN_TOKEN = "PARTNER_PAX_TIERS_FORBIDDEN";

/**
 * What the database said about a pax-tier write — or `null` when it said nothing usable.
 *
 * `null` is the important return. It means the answer was LOST: no SQLSTATE came back, so the
 * update may or may not have landed, and the caller must say so rather than pick a side.
 * A classifier that answers for every input is not a classifier.
 */
export function classifyPaxTiersWriteError(err?: PartnerDriverError | null): PartnerWriteResult | null {
  if (String(err?.message ?? "").includes(PARTNER_PAX_TIERS_FORBIDDEN_TOKEN))
    return { kind: "not_permitted", reason: PARTNER_PAX_TIERS_OTHER_OFFICE };
  return databaseAnswered(err?.code) ? { kind: "not_saved" } : null;
}
