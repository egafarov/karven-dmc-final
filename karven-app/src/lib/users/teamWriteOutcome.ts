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

import { type ScreenMessage, type ScreenTone, DB_REFUSAL_TEXT } from "../ui/saveOutcome";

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
      return { text: `${result.message} Nothing was changed.`, tone };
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
/** Deliberately stricter than `createUser`'s existing six-character floor, which this slice does
 *  NOT touch: a password an administrator sets FOR somebody else is handed over out of band and
 *  tends to be reused, so it gets the higher bar. */
export const PASSWORD_MIN_LEN = 8;
export const PASSWORD_TOO_SHORT =
  "The new password must be at least 8 characters.";

/** Every sentence a Team action may author into an `invalid` result. */
export const TEAM_INVALID_MESSAGES: readonly string[] = [
  NAME_REQUIRED, NAME_TOO_LONG,
  PASSWORD_REQUIRED, PASSWORD_MISMATCH, PASSWORD_TOO_SHORT,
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
