// SET-WRITE-01 — what actually happened when an Admin pressed Save on /settings.
//
// THE DEBT. PR #153 fixed how /settings HYDRATES. It left how /settings ANSWERS alone, and the
// answer was the oldest defect in this codebase, in twelve places at once. Every settings action
// returned `Promise<void>` and reported failure by THROWING — `throw new Error(error.message)`,
// where `error` is PostgREST. Every settings handler caught it and printed it:
//   catch (e) { setMsg(e instanceof Error ? e.message : String(e)); }
// So on a good day the Admin read Postgres ("new row violates row-level security policy for
// table \"tenant_settings\""), and on a bad day — a production build — Next replaced the
// sentence with its own generic page text plus a `digest`, which says nothing at all. Two of the
// managers then coloured the box by SNIFFING the sentence (`msg.startsWith("Saved")`), so a
// database sentence went red by accident and a lost answer went red as if the server had
// decided. One manager printed nothing at all on success.
//
// THE SHAPE OF THE CURE, which this repo has now used on every other write screen: an action
// RETURNS what it decided. A returned value is proof of two things at once — the request reached
// the server, and the server chose. A REJECTION is proof of neither, and is therefore never a
// refusal: it is "we do not know", which is amber, and which must send the operator to LOOK
// rather than to press the button again.
//
// The three tones and the neutral database sentence come from lib/ui/saveOutcome — this module
// deliberately adds no fourth vocabulary. What it adds is the settings-shaped part: a total
// union of the five things a settings write can decide, and one SUBJECT per write path carrying
// the sentences only that path can author (what was being saved, who may save it, what changes
// as a result, and whether pressing the button again could create a second row).
//
// PURE: no React, no DB, no server runtime. Tested in settingsWriteOutcome.test.ts.

import { type ScreenMessage, type ScreenTone, DB_REFUSAL_TEXT } from "../ui/saveOutcome";

/** Everything a settings write can DECIDE. Total on purpose: the message mapper switches over
 *  it exhaustively, so a new kind cannot be added without authoring its sentence. */
export type SettingsWriteResult =
  | { kind: "saved" }
  /** the role gate said no — before any write was attempted */
  | { kind: "not_permitted" }
  /** the input itself is wrong, and the sentence says how to fix it */
  | { kind: "invalid"; message: string }
  /** the row is gone, or is not visible/writable to this operator */
  | { kind: "not_found" }
  /** the database answered, and its answer was no. Its text is never shown. */
  | { kind: "not_saved" };

export type SettingsWriteKind = SettingsWriteResult["kind"];

export const SETTINGS_WRITE_KINDS: readonly SettingsWriteKind[] =
  ["saved", "not_permitted", "invalid", "not_found", "not_saved"] as const;

/** One settings write path, in the operator's words.
 *  Kept next to the union rather than inside each manager so that the twelve paths cannot drift
 *  into twelve dialects of the same four sentences — and so a test can iterate ALL of them. */
export interface SettingsWriteSubject {
  /** the thing being changed, as it reads after "change …": "the FX defaults", "this brand" */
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
): SettingsWriteSubject => ({ what, who, saved, duplicates });

const ADMIN = "an Admin or Master";
const BLACKOUT_EDITOR = "an Admin, Master or Supervisor";

/** Every settings write path in the app, keyed by its server action's name.
 *  The keys ARE the inventory: settingsWriteOutcomeSetWrite01.test.ts scans the three settings
 *  action files and fails if an exported write action has no subject here, which is how a
 *  thirteenth path cannot quietly ship with a raw catch. */
export const SETTINGS_WRITE_SUBJECTS = {
  saveSettings: S("the company settings", ADMIN,
    "Saved — documents will use these details."),
  saveFxDefaults: S("the FX defaults", ADMIN,
    "Saved — new quotations will start from these rates (existing quotes keep their frozen FX)."),
  saveQuoteDocumentDefaults: S("the quote and document defaults", ADMIN,
    "Saved — new quotes pre-fill this validity; Sales Itineraries print these texts from now on."),
  saveCommercialDefaults: S("the commercial defaults", ADMIN,
    "Saved — new quotations will start from this ladder (saved quotes and templates are unchanged)."),
  saveNumbering: S("the numbering patterns", ADMIN,
    "Saved — applies to newly issued numbers only; existing numbers never change."),
  createBlackout: S("the blackout calendar", BLACKOUT_EDITOR,
    "Blackout added — tours whose dates overlap it will show the warning.", true),
  updateBlackout: S("this blackout", BLACKOUT_EDITOR,
    "Blackout updated."),
  deleteBlackout: S("this blackout", BLACKOUT_EDITOR,
    "Blackout removed — tours over those dates no longer show it."),
  createBrand: S("the brand list", ADMIN,
    "Brand created — set it as the default, or pick it per partner or per reservation.", true),
  updateBrand: S("this brand", ADMIN,
    "Brand saved — documents that use it will show these details."),
  setDefaultBrand: S("the default brand", ADMIN,
    "Default brand changed — documents with no brand of their own now use it."),
  deleteBrand: S("this brand", ADMIN,
    "Brand deleted — documents that used it fall back to the default brand."),
} as const satisfies Record<string, SettingsWriteSubject>;

export type SettingsWritePath = keyof typeof SETTINGS_WRITE_SUBJECTS;

export const SETTINGS_WRITE_PATHS =
  Object.keys(SETTINGS_WRITE_SUBJECTS) as readonly SettingsWritePath[];

/** The sentence shown when the row is not there — or is there but not this operator's to touch.
 *  The two cases are indistinguishable from the client on purpose (naming which one it is would
 *  leak whose rows exist), so the sentence covers both and says what was NOT done. */
export const SETTINGS_NOT_FOUND_TEXT =
  "KARVEN could not find that entry, or it is not yours to change. Nothing was changed — reload the page and look again.";

/** Tone follows the KIND, never the words. Sniffing the sentence is what painted a database
 *  refusal and a lost answer the same colour before this slice. */
export function settingsWriteTone(result: SettingsWriteResult): ScreenTone {
  return result.kind === "saved" ? "ok" : "err";
}

/** The decided answer, as one value the caller cannot split apart. */
export function settingsWriteMessage(
  result: SettingsWriteResult, subject: SettingsWriteSubject,
): ScreenMessage {
  const tone = settingsWriteTone(result);
  switch (result.kind) {
    case "saved":
      return { text: subject.saved, tone };
    case "not_permitted":
      return { text: `Only ${subject.who} may change ${subject.what}. Nothing was changed.`, tone };
    case "invalid":
      return { text: `${result.message} Nothing was changed.`, tone };
    case "not_found":
      return { text: SETTINGS_NOT_FOUND_TEXT, tone };
    case "not_saved":
      return { text: DB_REFUSAL_TEXT, tone };
  }
}

/** No usable answer came back: a dropped socket, a 503 from the route revalidate, a masked
 *  framework error. It is NOT a refusal — the write may already be on the record — so it is
 *  amber, it says what to look at, and where a second press could create a second row it says
 *  that too. "Try again" on its own is how the duplicate gets made. */
export function settingsUnconfirmedMessage(subject: SettingsWriteSubject): ScreenMessage {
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
export function isSettingsWriteResult(value: unknown): value is SettingsWriteResult {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const kind = (value as { kind?: unknown }).kind;
  if (typeof kind !== "string" || !(SETTINGS_WRITE_KINDS as readonly string[]).includes(kind)) return false;
  if (kind !== "invalid") return true;
  const m = (value as { message?: unknown }).message;
  return typeof m === "string" && m.trim().length > 0;
}

/** What the browser shows for whatever came back. The ONE function every settings handler calls
 *  on the success path, so no handler has to know the union at all. */
export function settingsWriteScreenMessage(
  value: unknown, subject: SettingsWriteSubject,
): ScreenMessage {
  return isSettingsWriteResult(value)
    ? settingsWriteMessage(value, subject)
    : settingsUnconfirmedMessage(subject);
}

// The authored validation sentences. They live here, beside the union, because two different
// action files apply the same logo rule and because a test must be able to prove that every
// `invalid` an action can return is one of these — not a sentence a driver wrote.

export const LOGO_URL_INVALID =
  "A logo URL must start with http:// or https://.";
export const STAMP_URL_INVALID =
  "A stamp URL must start with https:// (or http://), or be a root-relative /path — other kinds of link are not accepted.";
export const BLACKOUT_DATES_REQUIRED =
  "Both the from and the to date are required.";
export const BLACKOUT_DATES_ORDER =
  "The end date cannot be before the start date.";
export const BRAND_DEFAULT_UNDELETABLE =
  "This is the default brand — set another brand as the default before deleting it.";

/** Every sentence a settings action may put in an `invalid` result. */
export const SETTINGS_INVALID_MESSAGES: readonly string[] = [
  LOGO_URL_INVALID, STAMP_URL_INVALID,
  BLACKOUT_DATES_REQUIRED, BLACKOUT_DATES_ORDER,
  BRAND_DEFAULT_UNDELETABLE,
] as const;
