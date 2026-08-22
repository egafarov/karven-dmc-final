// TEAM-UX-01 — what actually happened when an administrator pressed a button on /users.
//
// THE FRICTION THIS SLICE REMOVES. The Team screen could change a role, change an office and
// deactivate a login, but it could not do the two most ordinary pieces of team maintenance:
// correct somebody's display name, and give somebody a new password. Both were done by hand,
// outside KARVEN, which is exactly the sort of technical workaround an operator should never
// need for routine administration.
//
// THE OUTCOME VOCABULARY. The same one every other write screen in this repo now uses: a write
// RETURNS what it decided, and the three TONES come from lib/ui/saveOutcome so the app has one
// vocabulary rather than five. A returned value proves the request reached the server AND that
// the server chose; a REJECTION proves neither, so it is never a refusal — it is "we do not
// know", it is amber, and it sends the administrator to look rather than to press again.
//
// WHY A THIRD `writeOutcome` MODULE. Settings and Partner Detail each have one, and the reasons
// they were not fused apply here twice over: this screen's decisions are about PEOPLE and
// CREDENTIALS, and its sentences must be written so that they never carry the one value that
// must not travel — see PASSWORD SAFETY below.
//
// PASSWORD SAFETY, STATED AS A PROPERTY OF THIS FILE. There is no `password` field anywhere in
// this module: not in the result union, not in a subject, not in an authored sentence. A caller
// therefore cannot put a password into a screen message even by accident, because there is no
// shape here that would carry one. The action that sets a password returns `{ kind: "saved" }`
// and nothing else. Tested in teamUserMaintenanceTeamUx01.test.tsx.
//
// PURE: no React, no DB, no server runtime, no logging.

import {
  type ScreenMessage, type ScreenTone, DB_REFUSAL_TEXT, isDatabaseInternalMessage,
} from "../ui/saveOutcome";
// A-008 TEAM-01 — "is there a SQLSTATE" is ONE question with ONE answer, and convertOutcome
// already answers it. lib/reservation, lib/template and lib/partner all reach across for it
// rather than keep a private copy; a second copy is how two screens come to disagree about what
// a dropped socket means. Nothing else is borrowed from the quote domain.
import { databaseAnswered } from "../quote/convertOutcome";

/** Everything a Team write can DECIDE. Total on purpose: the message mapper switches over it
 *  exhaustively, so a new kind cannot be added without authoring its sentence. */
export type TeamWriteResult =
  | { kind: "saved" }
  /** the role gate said no — before anything was read or written */
  | { kind: "not_permitted" }
  /** the input itself is wrong, and the sentence says how to fix it */
  | { kind: "invalid"; message: string }
  /** the person is gone, or is not in this administrator's tenant */
  | { kind: "not_found" }
  /** the server answered, and its answer was no. Its text is never shown. */
  | { kind: "not_saved" };

export type TeamWriteKind = TeamWriteResult["kind"];

export const TEAM_WRITE_KINDS: readonly TeamWriteKind[] =
  ["saved", "not_permitted", "invalid", "not_found", "not_saved"] as const;

/** One Team write path, in the administrator's words. */
export interface TeamWriteSubject {
  /** the thing being changed, as it reads after "change …" */
  readonly what: string;
  /** who is allowed to change it, as it reads after "Only …" */
  readonly who: string;
  /** what the administrator gains by it having worked */
  readonly saved: string;
  /** true when pressing the button again could put a SECOND row on the record */
  readonly duplicates?: boolean;
}

const S = (
  what: string, who: string, saved: string, duplicates = false,
): TeamWriteSubject => ({ what, who, saved, duplicates });

/** The Team screen's administrative authority for the OLDER controls — create a user, change a
 *  role, change an office, block or restore a login. It is the set `requireAdmin()` has always
 *  enforced, and neither this slice nor its addendum touched it. */
const TEAM_ADMIN = "an Admin or Master";

/* ── WHO MAY MAINTAIN A PERSON ────────────────────────────────────────────────────────────────
 * TEAM-UX-01 ADDENDUM — owner decision: correcting somebody's DISPLAY NAME and setting somebody's
 * PASSWORD are ADMIN ONLY. A Master keeps every older Team control unchanged; what a Master no
 * longer has is the ability to rename a colleague and to take over their login.
 *
 * The rule lives HERE, in the pure module, because two places must agree about it: the server
 * actions, which DECIDE, and the Team screen, which decides what to OFFER. A screen that hides a
 * button the server would still honour is not a permission, and a server that refuses a button
 * the screen still shows is not a product — so both import this one function and neither
 * restates the rule in its own words. */
export const USER_MAINTENANCE_ROLES: readonly string[] = ["admin"] as const;

/** True only for a role allowed to rename a person or set their password. Total by construction:
 *  anything that is not one of those exact strings — `undefined`, `null`, `"Admin"`, `"master"`,
 *  an object — is false, so a missing or malformed role can never read as permission. */
export function canMaintainUser(role: unknown): boolean {
  return typeof role === "string" && USER_MAINTENANCE_ROLES.includes(role);
}

/** How that narrower authority reads to an operator. Deliberately a DIFFERENT sentence from
 *  TEAM_ADMIN: a Master refused here must be told "an Admin", because being told "an Admin or
 *  Master" while holding Master reads as a malfunction rather than as a rule. */
const TEAM_ADMIN_ONLY = "an Admin";

/** Every write reachable from the Team screen, keyed by its handler. The two new ones answer
 *  with this union; the three older ones still throw, and the screen classifies their rejection
 *  through the same vocabulary so that no driver sentence can reach an administrator. */
export const TEAM_WRITE_SUBJECTS = {
  // ADDENDUM — these two are the Admin-only pair. Their `who` is TEAM_ADMIN_ONLY, which is what
  // makes the refusal a Master reads say "Only an Admin may change this person's display name."
  saveName: S("this person's display name", TEAM_ADMIN_ONLY,
    "Name saved — it is what the team list, the dashboard greeting and the partner screens will show."),
  setPassword: S("this person's password", TEAM_ADMIN_ONLY,
    "Password set. Give it to them outside KARVEN — it is never shown again anywhere."),
  createUser: S("the team list", TEAM_ADMIN,
    "User created.", true),
  setRoleOffice: S("this person's role and office", TEAM_ADMIN,
    "Updated — the new role and office apply the next time they load a page."),
  setActive: S("this person's access", TEAM_ADMIN,
    "Access updated. Nothing was deleted; their history and attribution are untouched."),
} as const satisfies Record<string, TeamWriteSubject>;

export type TeamWritePath = keyof typeof TEAM_WRITE_SUBJECTS;

export const TEAM_WRITE_PATHS =
  Object.keys(TEAM_WRITE_SUBJECTS) as readonly TeamWritePath[];

/** The sentence shown when the person is not there — or is there but not in this tenant. The two
 *  cases are indistinguishable from the browser on purpose: naming which one it is would leak
 *  whether an account exists in another tenant. */
export const TEAM_NOT_FOUND_TEXT =
  "KARVEN could not find that person in your team. Nothing was changed — reload the page and look again.";

/** Tone follows the KIND, never the words. */
export function teamWriteTone(result: TeamWriteResult): ScreenTone {
  return result.kind === "saved" ? "ok" : "err";
}

/** A-008 TEAM-01 — LAST LINE OF DEFENCE, added when the two older Team actions started returning
 *  their decisions. `invalid` carries a sentence chosen by the caller, and one of those callers
 *  now relays a sentence authored in a THIRD module (`deactivationError` in lib/users/status).
 *  Those are ours today. "Written not to relay a driver" is a habit, and one `message:
 *  error.message` in a future action would undo the slice silently — so anything that reads like
 *  Postgres, PostgREST or GoTrue is replaced here, where every path passes.
 *
 *  The same guard the Settings and Partner screens already have. It changes no existing sentence:
 *  every authored one in this module passes it unaltered. */
function authoredOnly(message: string, fallback: string): string {
  const text = String(message ?? "").trim();
  return !text || isDatabaseInternalMessage(text) || isAuthInternalMessage(text) ? fallback : text;
}

/** Fragments only GoTrue / auth-js writes. `isDatabaseInternalMessage` is a Postgres and PostgREST
 *  deny-list and knows none of these — a gap this slice found by testing the floor rather than
 *  assuming it, because THIS screen is the one that talks to the auth service. None of them can
 *  appear in a sentence written for an administrator. */
const AUTH_INTERNAL_SIGNS = [
  "autherror", "authapierror", "authretryable", "authweakpassword", "authsession",
  "gotrue", "unexpected_failure", "(status ",
];

export function isAuthInternalMessage(message: unknown): boolean {
  const low = String(message ?? "").toLowerCase();
  return AUTH_INTERNAL_SIGNS.some((s) => low.includes(s));
}

/** The decided answer, as one value the caller cannot split apart. */
export function teamWriteMessage(
  result: TeamWriteResult, subject: TeamWriteSubject,
): ScreenMessage {
  const tone = teamWriteTone(result);
  switch (result.kind) {
    case "saved":
      return { text: subject.saved, tone };
    case "not_permitted":
      return { text: `Only ${subject.who} may change ${subject.what}. Nothing was changed.`, tone };
    case "invalid":
      return { text: `${authoredOnly(result.message, DB_REFUSAL_TEXT)} Nothing was changed.`, tone };
    case "not_found":
      return { text: TEAM_NOT_FOUND_TEXT, tone };
    case "not_saved":
      return { text: DB_REFUSAL_TEXT, tone };
  }
}

/** No usable answer came back. NOT a refusal — it may already be done — so it is amber and it
 *  says what to check. For a PASSWORD this matters more than anywhere else on this screen: an
 *  administrator told "failed" when the password DID change will hand out the old one. */
export function teamUnconfirmedMessage(subject: TeamWriteSubject): ScreenMessage {
  const tail = subject.duplicates
    ? " before you press it again, because pressing it twice can create a second entry."
    : " before you press it again.";
  return {
    text: `KARVEN could not confirm whether ${subject.what} changed. Reload this page and check${tail}`,
    tone: "warn",
  };
}

/** Total guard for what a server action actually returned. An action that stops answering must
 *  not be read as success; anything unrecognised is the same "we do not know" as a rejection. */
export function isTeamWriteResult(value: unknown): value is TeamWriteResult {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const kind = (value as { kind?: unknown }).kind;
  if (typeof kind !== "string" || !(TEAM_WRITE_KINDS as readonly string[]).includes(kind)) return false;
  if (kind !== "invalid") return true;
  const m = (value as { message?: unknown }).message;
  return typeof m === "string" && m.trim().length > 0;
}

/** What the browser shows for whatever came back. */
export function teamWriteScreenMessage(
  value: unknown, subject: TeamWriteSubject,
): ScreenMessage {
  return isTeamWriteResult(value)
    ? teamWriteMessage(value, subject)
    : teamUnconfirmedMessage(subject);
}

/* ── THE AUTHORED VALIDATION SENTENCES ────────────────────────────────────────────────────────
 * Every one of them describes the RULE and never the value: none interpolates anything the
 * administrator typed, which is what makes it structurally impossible for a password — or a
 * fragment of one, such as its actual length — to be echoed back onto the screen. */

export const NAME_REQUIRED =
  "A display name is required.";
/** A UI cap, stated as one: `profile.full_name` is unbounded text, so this mirrors no database
 *  constraint and must not pretend to. */
export const NAME_MAX_LEN = 120;
export const NAME_TOO_LONG =
  "A display name may be at most 120 characters.";

export const PASSWORD_REQUIRED =
  "Type the new password in both fields.";
export const PASSWORD_MISMATCH =
  "The two passwords do not match. Type the same password in both fields.";
/** TEAM-PASS-02 — the ONE floor, for both credential paths on this screen. A password an
 *  administrator sets FOR somebody else is handed over out of band and tends to be reused, so it
 *  gets the higher bar whether the account is new or existing. */
export const PASSWORD_MIN_LEN = 8;
export const PASSWORD_TOO_SHORT =
  "The new password must be at least 8 characters.";

/* ── TEAM-WRITE-02: THE CREATE-USER SENTENCES ─────────────────────────────────────────────── */

export const EMAIL_REQUIRED =
  "An email address is required.";
export const ROLE_INVALID =
  "That is not a role KARVEN recognises.";
export const OFFICE_NOT_IN_TENANT =
  "That office is not one of yours.";
/** OBS-1. A duplicate email is a DEFINITE outcome, not a lost one: GoTrue refused, no account was
 *  created, and pressing Create again will refuse identically. Saying "we could not confirm" sent
 *  an administrator to reload and hunt for a row that does not exist. */
export const EMAIL_ALREADY_EXISTS =
  "A user with this email already exists. Nothing was created.";

/* ── A-008 TEAM-01: THE TWO SENTENCES THE OLDER CONTROLS NEEDED ───────────────────────────────
 * Four of the six marked throws this slice removed already had a home here — ROLE_INVALID and
 * OFFICE_NOT_IN_TENANT are reused verbatim, the tenant-scope refusal became the `not_found` kind
 * whose sentence deliberately does not say which of "gone" or "not yours" it is, and the gate
 * became `not_permitted`, whose sentence is derived from the subject. These two are new. */

/** You cannot demote yourself out of user management. Same rule, same words as the sentence that
 *  used to be thrown — it is a DECISION taken before any write, so it is red and it says so. */
export const SELF_ADMIN_LOCK =
  "You cannot remove your own admin access.";

/** Floor for the deactivation guard's own sentences (`deactivationError`, lib/users/status).
 *  Those are authored and are relayed unchanged; this is what shows if one ever cannot be. */
export const DEACTIVATION_REFUSED =
  "That account cannot be deactivated.";

/** Every sentence a Team action may author into an `invalid` result. */
export const TEAM_INVALID_MESSAGES: readonly string[] = [
  NAME_REQUIRED, NAME_TOO_LONG,
  PASSWORD_REQUIRED, PASSWORD_MISMATCH, PASSWORD_TOO_SHORT,
  EMAIL_REQUIRED, ROLE_INVALID, OFFICE_NOT_IN_TENANT, EMAIL_ALREADY_EXISTS,
  SELF_ADMIN_LOCK, DEACTIVATION_REFUSED,
] as const;

/* ── THE PURE RULES, EXTRACTED SO THEY CAN BE EXECUTED ────────────────────────────────────────
 * The server actions call these; the tests call the SAME functions. A rule that lives only
 * inside a `"use server"` file cannot be executed under vitest, and a transcript of it in a test
 * is not the rule. */

/** The name to store, or the sentence saying why there is none. */
export function parseDisplayName(raw: unknown): { ok: true; name: string } | { ok: false; message: string } {
  const name = typeof raw === "string" ? raw.trim() : "";
  if (!name) return { ok: false, message: NAME_REQUIRED };
  if (name.length > NAME_MAX_LEN) return { ok: false, message: NAME_TOO_LONG };
  return { ok: true, name };
}

/** Is this pair of typed passwords acceptable? Returns ONLY a verdict and an authored sentence —
 *  never the password, never its length, never a hint about it. The order is fixed and pinned:
 *  missing before mismatch before too-short, so an administrator who filled one field is told to
 *  fill both rather than that the two "do not match". */
export function checkNewPassword(password: unknown, confirm: unknown): { ok: true } | { ok: false; message: string } {
  const a = typeof password === "string" ? password : "";
  const b = typeof confirm === "string" ? confirm : "";
  if (!a || !b) return { ok: false, message: PASSWORD_REQUIRED };
  if (a !== b) return { ok: false, message: PASSWORD_MISMATCH };
  if (a.length < PASSWORD_MIN_LEN) return { ok: false, message: PASSWORD_TOO_SHORT };
  return { ok: true };
}

/* ── TEAM-WRITE-02: CLASSIFYING WHAT THE AUTH DRIVER REFUSED ──────────────────────────────────
 * OBS-1 from the production smoke: creating a user with an email that already exists showed the
 * amber "KARVEN could not confirm whether the team list changed". That was false. GoTrue knew
 * exactly what happened, no account was created, and pressing Create again would refuse the same
 * way — so the honest answer is a red refusal naming the reason, not a shrug.
 *
 * HOW IT IS CLASSIFIED, AND WHY THIS IS NOT A FRAGILE STRING MATCH.
 * `@supabase/auth-js` (2.108.x here) puts a machine-readable `code` on every `AuthApiError`, from
 * a closed `ErrorCode` union that includes `email_exists` and `user_already_exists`. That is a
 * contract, not prose: it does not change with the server's locale, its wording, or a copy edit.
 * So the classifier reads ONLY the code.
 *
 * It deliberately does NOT sniff `error.message`. An English substring match would be a lie
 * dressed as a feature: it would break silently the day the sentence is reworded, and — far
 * worse — a loose pattern would start claiming "this email already exists" about failures that
 * are nothing of the kind. A wrong red is more damaging than an honest amber.
 *
 * Anything without a recognised code is therefore NOT classified here. The caller keeps throwing
 * it unmarked, and the screen says "we could not confirm" — which is exactly what it is. */

/** The GoTrue codes that mean "that email is already taken". Both are in the shipped
 *  `ErrorCode` union; `email_exists` is what admin-create returns, `user_already_exists` is the
 *  neighbouring identity-level refusal, and both mean the same thing to an administrator. */
export const EMAIL_TAKEN_CODES: readonly string[] = ["email_exists", "user_already_exists"] as const;

/** Total: any shape, any missing field, any non-string code is simply `false`. */
export function isEmailTakenCode(code: unknown): boolean {
  return typeof code === "string" && EMAIL_TAKEN_CODES.includes(code);
}

/** What a failed `auth.admin.createUser` MEANS, when it means something we can name.
 *
 *  Returns `null` for everything else, and `null` is the important half of this function: it is
 *  the caller's instruction to keep the failure unclassified so the screen stays amber. A
 *  classifier that answers for every input is not a classifier, it is a guess. */
export function classifyCreateUserAuthError(error: unknown): TeamWriteResult | null {
  if (!error || typeof error !== "object") return null;
  const code = (error as { code?: unknown }).code;
  return isEmailTakenCode(code)
    ? { kind: "invalid", message: EMAIL_ALREADY_EXISTS }
    : null;
}

/* ── A-008 TEAM-01: CLASSIFYING WHAT THE PROFILE WRITE REFUSED ────────────────────────────────
 *
 * `setUserRoleOffice` writes ONE statement: `update profile set role, office_id where id = ? and
 * tenant_id = ?`, over the service-role client. That goes through postgrest-js, which — unlike a
 * thrown exception — RETURNS a dropped socket, an aborted request and a non-JSON 5xx in the SAME
 * `error` field a constraint violation arrives in, and never retries the write. So the only
 * honest discriminator is whether a SQLSTATE came back at all.
 *
 * NO DATABASE PROSE IS ADMITTED. This path can raise a foreign-key violation on `office_id`, a
 * check or enum violation on `role`, and an RLS denial — all of them PostgreSQL's own text naming
 * internal objects, none of them written for an operator. A decision is therefore reported with
 * the neutral authored sentence, and the driver's words are never shown.
 *
 * This is deliberately NOT the same shape as `classifyCreateUserAuthError` above. That one reads
 * a GoTrue `code` from a closed union and can NAME one condition; this one has nothing to name,
 * and pretending otherwise by matching prose is the mistake that classifier exists to avoid. */

/** The two fields of a driver error this classifier reads. Declared locally so the module stays
 *  free of the client library's types — it is pure, and it is tested without a database. */
export interface TeamDriverError {
  readonly message?: string | null;
  readonly code?: string | null;
}

/**
 * What the database said about a Team profile write — or `null` when it said nothing usable.
 *
 * `null` is the important return. It means the answer was LOST: no SQLSTATE came back, so the
 * update may or may not have landed, and the caller must say so rather than pick a side.
 * A classifier that answers for every input is not a classifier.
 */
export function classifyTeamProfileWriteError(err?: TeamDriverError | null): TeamWriteResult | null {
  return databaseAnswered(err?.code) ? { kind: "not_saved" } : null;
}
