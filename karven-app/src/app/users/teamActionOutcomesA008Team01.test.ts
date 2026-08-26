// A-008 TEAM-01 — the LAST marked throws in the app.
//
// THE DEFECT. `refuse()` writes `KARVEN_REFUSED:` into a thrown message so the browser can tell
// "the server decided no" apart from "the answer was lost". In a PRODUCTION build Next replaces a
// THROWN server-action message with generic page text plus a digest — the marker goes with the
// words. `classifySaveError` therefore found no marker, every refusal classified `unconfirmed`,
// and the Team screen painted AMBER: "KARVEN could not confirm whether this person's role and
// office changed. Reload this page and check before you press it again."
//
// Said over the Admin/Master gate — which runs before any read — that is false. It is also the
// sentence an administrator is taught to trust when a write really might have landed, so spending
// it on a refusal is how the honest amber stops being believed.
//
// SIX marked throws remained repo-wide when this slice began, all in app/users/actions.ts:
//   requireAdmin's gate · "User not found in your tenant." · the deactivation guard relay
//   "Invalid role." · "You cannot remove your own admin access." · "Selected office is not in
//   your tenant."
// All six return now. §1 proves the count is zero and that it is zero everywhere, not just here.
//
// WHAT THIS FILE PROVES:
//   §1 the repo-wide inventory, before and after, with the one documented exception
//   §2 both actions' boundaries — every exit, and which are deliberately still throws
//   §3 the consumer — one screen, three call sites, and no success on a refusal
//   §4 permissions unmoved: one wide gate, one narrow gate, same roles
//   §5 nothing technical, and no password, can reach the screen
//   §6 PR #162–#165 behaviours, re-asserted from this slice's side
//
// Client components use hooks, so the screen is pinned as SOURCE and the pure module is EXECUTED.
// Imports are relative: `@/` does not resolve under vitest.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  type TeamWriteResult,
  TEAM_WRITE_KINDS, TEAM_WRITE_SUBJECTS, TEAM_WRITE_PATHS, TEAM_NOT_FOUND_TEXT,
  TEAM_INVALID_MESSAGES, ROLE_INVALID, OFFICE_NOT_IN_TENANT, SELF_ADMIN_LOCK,
  DEACTIVATION_REFUSED, EMAIL_ALREADY_EXISTS, EMAIL_REQUIRED,
  PASSWORD_REQUIRED, PASSWORD_MISMATCH, PASSWORD_TOO_SHORT, PASSWORD_MIN_LEN,
  teamWriteMessage, teamWriteScreenMessage, teamUnconfirmedMessage, isTeamWriteResult,
  classifyTeamProfileWriteError, classifyCreateUserAuthError, canMaintainUser, checkNewPassword,
} from "../../lib/users/teamWriteOutcome";
import { deactivationError } from "../../lib/users/status";
import { DB_REFUSAL_TEXT, isDatabaseInternalMessage } from "../../lib/ui/saveOutcome";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
const raw = (...p: string[]): string => readFileSync(join(SRC, ...p), "utf8").replace(/\r\n/g, "\n");
/** Comment-stripped: a claim about shipped code must never be satisfied by prose about it. */
const strip = (s: string): string =>
  s.replace(/(^|[\s;{(=,])\/\/[^\n]*|\/\*[\s\S]*?\*\/|\{\/\*[\s\S]*?\*\/\}/gm, (m, lead) => (lead ?? ""));
const code = (...p: string[]): string => strip(raw(...p));
const count = (h: string, n: string): number => h.split(n).length - 1;

const ACTIONS = ["app", "users", "actions.ts"] as const;
const CLIENT = ["app", "users", "UsersClient.tsx"] as const;
const OUTCOME = ["lib", "users", "teamWriteOutcome.ts"] as const;

/** Every non-test source file under src/, so an inventory claim is about the REPO. */
const sourceFiles = (): string[] => {
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
      d.isDirectory() ? walk(join(dir, d.name))
        : /\.tsx?$/.test(d.name) && !/\.test\.tsx?$/.test(d.name) ? [join(dir, d.name)] : []);
  return walk(SRC);
};
const rel = (f: string): string => f.slice(SRC.length + 1).replace(/\\/g, "/");

/** The body of one exported action, brace-balanced from its declaration. */
const actionBody = (src: string, name: string): string => {
  const at = src.indexOf(`export async function ${name}(`);
  if (at < 0) return "";
  const open = src.indexOf("{", src.indexOf(")", at));
  let depth = 0;
  let quote = "";
  for (let i = open; i < src.length; i++) {
    const ch = src[i];
    if (quote) { if (ch === "\\") i++; else if (ch === quote) quote = ""; continue; }
    if (ch === '"' || ch === "'" || ch === "`") { quote = ch; continue; }
    if (ch === "{") depth++;
    else if (ch === "}" && --depth === 0) return src.slice(open, i + 1);
  }
  return "";
};

/** Every fragment that must never reach an administrator, from the brief's own list. */
const BANNED: readonly string[] = [
  "KARVEN_REFUSED", "digest", "Application error", "PGRST", "42501", "permission denied",
  "row-level", "constraint", "foreign key", "TypeError", "Failed to fetch",
  "AuthApiError", "GoTrue", "supabase", "server-side exception",
];
const assertClean = (text: string, label: string): void => {
  for (const b of BANNED)
    expect(`${label} leaks "${b}": ${text.toLowerCase().includes(b.toLowerCase())}`)
      .toBe(`${label} leaks "${b}": false`);
  expect(isDatabaseInternalMessage(text), `${label} reads like a driver`).toBe(false);
};

/** Values a careless test would let through as "a password". */
const PASSWORDS: readonly string[] = [
  "hunter2", "correct horse battery staple", "P@ssw0rd!2026", "8", "        ",
];

const ALL_SUBJECTS = TEAM_WRITE_PATHS.map((p) => TEAM_WRITE_SUBJECTS[p]);
const SAMPLE: Record<string, TeamWriteResult> = {
  saved: { kind: "saved" },
  not_permitted: { kind: "not_permitted" },
  invalid: { kind: "invalid", message: ROLE_INVALID },
  not_found: { kind: "not_found" },
  not_saved: { kind: "not_saved" },
};

/* ─────────── §1 THE REPO-WIDE INVENTORY ─────────── */

describe("§1 — no marked throw survives anywhere in non-test source", () => {
  it("EXHAUSTIVE: `throw new Error(refuse(` appears in ZERO files", () => {
    // The mission, as one assertion over the whole tree. It was 6 before this slice, all in
    // app/users/actions.ts — the Revisor's measurement, confirmed at preflight.
    const offenders = sourceFiles()
      .filter((f) => strip(readFileSync(f, "utf8").replace(/\r\n/g, "\n")).includes("throw new Error(refuse("))
      .map(rel).sort();
    expect(offenders).toEqual([]);
  });

  it("A-008 COST-01 RESTATED — ZERO server-side `throw asRefusal(`, with no allow-list at all", () => {
    // `asRefusal` is the same defect wearing a different name — it wraps a sentence in the marker
    // and throws it. It is CORRECT in a client component, where the throw is caught in the same
    // browser and crosses no boundary; that is the idiom PR #167/#168 established. It is the
    // A-008 defect in a `"use server"` file.
    //
    // This slice's report named ONE remaining location, `costActions.saveContext`, feeding
    // `createDefaultCostLines` — out of scope here, and reported rather than left to be
    // rediscovered. COST-01 converted that action, `saveContext` had no other caller, and the
    // allow-list is empty. Kept as an assertion rather than deleted, because zero is the claim
    // worth guarding.
    const server = sourceFiles()
      .filter((f) => {
        const s = readFileSync(f, "utf8").replace(/\r\n/g, "\n");
        return s.trimStart().startsWith('"use server"') && strip(s).includes("throw asRefusal(");
      })
      .map(rel).sort();
    expect(server).toEqual([]);
  });

  it("the Team actions import no marker builder at all", () => {
    const a = code(...ACTIONS);
    expect(count(a, "refuse("), "not called").toBe(0);
    expect(a, "not written by hand").not.toContain("KARVEN_REFUSED");
    expect(a, "not imported").not.toContain('from "@/lib/ui/saveOutcome"');
    expect(a, "and the guard it was imported for is gone").not.toContain("async function requireAdmin()");
  });
});

/* ─────────── §2 THE TWO CONVERTED BOUNDARIES ─────────── */

describe("§2 — setUserRoleOffice answers, and every exit is accounted for", () => {
  it("the signature returns the Team union", () => {
    expect(code(...ACTIONS)).toContain(
      "export async function setUserRoleOffice(userId: string, role: string, officeId: string): Promise<TeamWriteResult> {",
    );
  });

  it("its four decisions RETURN, in the order they were always evaluated in", () => {
    const b = actionBody(code(...ACTIONS), "setUserRoleOffice");
    const at = (n: string): number => {
      const i = b.indexOf(n);
      expect(i, `non-vacuity: ${n}`).toBeGreaterThan(-1);
      return i;
    };
    const gate = at('if (!gate.ok) return { kind: "not_permitted" };');
    const role = at('if (!ROLES.includes(role)) return { kind: "invalid", message: ROLE_INVALID };');
    const self = at('return { kind: "invalid", message: SELF_ADMIN_LOCK };');
    const office = at('if (!off) return { kind: "invalid", message: OFFICE_NOT_IN_TENANT };');
    const write = at(".update({ role, office_id: officeId })");
    expect(gate).toBeLessThan(role);
    expect(role).toBeLessThan(self);
    expect(self).toBeLessThan(office);
    expect(office, "every rule is in front of the one UPDATE").toBeLessThan(write);
    expect(b).toContain('return { kind: "saved" };');
  });

  it("the driver's answer is classified, and a lost one is not called a decision", () => {
    const b = actionBody(code(...ACTIONS), "setUserRoleOffice");
    expect(b).toContain("const decided = classifyTeamProfileWriteError(error);");
    expect(b).toContain("if (decided) return decided;");
    expect(b).toContain("throw new Error(SET_ROLE_OFFICE_LOST_ANSWER);");
    expect(count(b, "throw new Error("), "exactly one throw, and it is the lost answer").toBe(1);
    expect(b, "the driver's own sentence never travels").not.toContain("error.message");
  });
});

describe("§2b — setUserActive answers, and its two owner rules are untouched", () => {
  it("the signature returns the Team union, and the gate is the first statement", () => {
    const a = code(...ACTIONS);
    expect(a).toContain("export async function setUserActive(userId: string, active: boolean): Promise<TeamWriteResult> {");
    // `actionBody` starts at the opening brace, so the first statement is the first thing in it.
    const b = actionBody(a, "setUserActive");
    expect(b.slice(1).trim().startsWith("const gate = await teamContext();"),
      "nothing is read before the gate").toBe(true);
    expect(b).toContain('if (!gate.ok) return { kind: "not_permitted" };');
  });

  it("the tenant check answers `not_found`, which says LESS than the sentence it replaced", () => {
    const b = actionBody(code(...ACTIONS), "setUserActive");
    expect(b).toContain('if (!target || target.tenant_id !== ctx.tenantId) return { kind: "not_found" };');
    expect(b, "the old sentence named the tenant").not.toContain("User not found in your tenant.");
    // Naming the tenant told a caller that an id they probed exists SOMEWHERE. The union's own
    // sentence deliberately covers both cases without saying which.
    expect(TEAM_NOT_FOUND_TEXT).not.toContain("tenant");
    expect(TEAM_NOT_FOUND_TEXT).toContain("Nothing was changed");
    assertClean(TEAM_NOT_FOUND_TEXT, "not_found");
  });

  it("D3 and D4 keep their own words, and still run before the ban call", () => {
    const b = actionBody(code(...ACTIONS), "setUserActive");
    expect(b).toContain("const err = deactivationError(ctx.userId, userId, users);");
    expect(b).toContain('if (err) return { kind: "invalid", message: err };');
    expect(b.indexOf("const err = deactivationError")).toBeLessThan(b.indexOf("ban_duration:"));
    expect(b).toContain("ban_duration: active ? UNBAN_DURATION : BAN_DURATION");
    expect(b).toContain("throw new Error(SET_ACTIVE_LOST_ANSWER);");
    expect(count(b, "throw new Error("), "one throw, and it is the lost answer").toBe(1);
    expect(b, "GoTrue's own sentence never travels").not.toContain("error.message");
  });

  it("EXECUTED: both owner rules still produce their own sentence, and both render red", () => {
    const users = [
      { id: "me", role: "admin", active: true },
      { id: "them", role: "regular", active: true },
    ];
    // D3 — self-deactivation.
    const d3 = deactivationError("me", "me", users);
    expect(d3).toBe("You cannot deactivate your own account.");
    // D4 — the last active manager.
    const d4 = deactivationError("them", "me", users);
    expect(d4).toContain("last active Admin/Master");
    for (const sentence of [d3, d4] as string[]) {
      const shown = teamWriteMessage({ kind: "invalid", message: sentence }, TEAM_WRITE_SUBJECTS.setActive);
      expect(shown.tone, "a decision, taken before the ban call").toBe("err");
      expect(shown.text).toContain(sentence);
      expect(shown.text, "…and it says nothing happened").toContain("Nothing was changed.");
      assertClean(shown.text, "deactivation guard");
    }
    // …and an allowed deactivation still says nothing at all.
    expect(deactivationError("me", "them", users)).toBeNull();
  });
});

/* ─────────── §3 THE CONSUMER ─────────── */

describe("§3 — one screen, three call sites, and no success on a refusal", () => {
  it("EXHAUSTIVE: only UsersClient calls either converted action", () => {
    const callers = sourceFiles()
      .filter((f) => {
        const s = readFileSync(f, "utf8");
        return s.includes("setUserActive(") || s.includes("setUserRoleOffice(");
      })
      .map(rel).sort();
    expect(callers).toEqual(["app/users/UsersClient.tsx", "app/users/actions.ts"]);
  });

  it("EXHAUSTIVE: and inside that screen, every CALL SITE is one of three, each handled by `run`", () => {
    // The file list alone is not enough, and the mutation gate proved it: a fourth call added to
    // a file already on the list — `for (const u of users) void setUserActive(u.id, true)` —
    // discards the answer entirely, and every file-level claim still passed. The call sites are
    // enumerated, so a new one has to be added here on purpose.
    const c = code(...CLIENT);
    const calls = [...c.matchAll(/(?:setUserActive|setUserRoleOffice)\([^)]*\)/g)].map((m) => m[0]).sort();
    expect(calls).toEqual([
      "setUserActive(u.id, !u.active)",
      'setUserRoleOffice(u.id, role, u.office_id ?? offices[0]?.id ?? "")',
      'setUserRoleOffice(u.id, u.role ?? "regular", office)',
    ]);
    // …and each is the CALL argument of `run`, which is what makes the answer impossible to drop.
    expect(count(c, "void run(TEAM_WRITE_SUBJECTS.setRoleOffice, () => setUserRoleOffice("), "the two selects").toBe(2);
    expect(count(c, "void run(TEAM_WRITE_SUBJECTS.setActive, () => setUserActive("), "the toggle").toBe(1);
    // Nothing calls either one bare, outside a `run`.
    expect(c, "a bare call discards the decision").not.toMatch(/(?<!\(\) => )\bsetUserActive\(u\.id/);
    expect(c).not.toMatch(/(?<!\(\) => )\bsetUserRoleOffice\(u\.id/);
  });

  it("there is ONE helper now, and it decides by TONE — never by a thrown marker", () => {
    const c = code(...CLIENT);
    expect(c, "the throwing wrapper is gone").not.toContain("async function wrap(");
    expect(c).toContain("teamWriteScreenMessage(await call(), subject)");
    expect(c).toContain('if (shown.tone === "ok") { after?.(); router.refresh(); }');
    expect(count(c, "async function run("), "one helper, for all five writes").toBe(1);
    expect(count(c, "catch (e)"), "nothing binds an error any more").toBe(0);
    for (const gone of ["classifySaveError", "refusalMessage", "KARVEN_REFUSED"])
      expect(`the screen uses ${gone}: ${c.includes(gone)}`).toBe(`the screen uses ${gone}: false`);
  });

  it("SUCCESS-ONLY work is behind the tone check — a refusal refreshes nothing and clears nothing", () => {
    const c = code(...CLIENT);
    const body = c.slice(c.indexOf("async function run("), c.indexOf("const [pick,"));
    expect(body, "non-vacuity: the helper was located").toContain("teamWriteScreenMessage");
    const guard = body.indexOf('if (shown.tone === "ok")');
    expect(guard, "the tone is checked").toBeGreaterThan(-1);
    for (const successOnly of ["after?.()", "router.refresh()"])
      expect(body.indexOf(successOnly), `${successOnly} is behind the tone check`).toBeGreaterThan(guard);
    expect(count(body, "router.refresh()"), "refreshed once, on success only").toBe(1);
    expect(count(body, "after?.()"), "cleared once, on success only").toBe(1);
    // The catch clears nothing and refreshes nothing.
    const tail = body.slice(body.indexOf("} catch {"));
    for (const successOnly of ["after?.()", "router.refresh()"])
      expect(`the catch does ${successOnly}: ${tail.includes(successOnly)}`).toBe(`the catch does ${successOnly}: false`);
  });
});

describe("§3b — a refused pick does not stay on screen claiming to be saved", () => {
  it("both selects are CONTROLLED, and roll back on anything that is not a confirmed save", () => {
    const c = code(...CLIENT);
    for (const uncontrolled of ['defaultValue={u.role ?? "regular"}', 'defaultValue={u.office_id ?? ""}'])
      expect(`the screen still has ${uncontrolled}: ${c.includes(uncontrolled)}`)
        .toBe(`the screen still has ${uncontrolled}: false`);
    expect(c).toContain('value={pick[u.id]?.role ?? u.role ?? "regular"}');
    expect(c).toContain('value={pick[u.id]?.office ?? u.office_id ?? ""}');
    expect(c).toContain('.then((tone) => { if (tone !== "ok") revert(u.id, "role"); });');
    expect(c).toContain('.then((tone) => { if (tone !== "ok") revert(u.id, "office"); });');
    // The rollback covers BOTH non-ok tones. `err` is a refusal, `warn` is a lost answer, and a
    // box that keeps a pick through either one is making a claim the server never confirmed.
    expect(c, "the check is not narrowed to refusals alone").not.toContain('tone === "err"');
  });

  it("the ACTIVE toggle needs no rollback — its label is read from the server row", () => {
    const c = code(...CLIENT);
    expect(c).toContain('{u.active ? "Deactivate" : "Reactivate"}');
    expect(c).toContain('{u.active ? "Active" : "Inactive"}');
    // Nothing local shadows it, so a refusal cannot leave the button lying.
    expect(c, "no optimistic active state exists to go stale").not.toContain("setActiveDraft");
    expect(c).toContain("void run(TEAM_WRITE_SUBJECTS.setActive, () => setUserActive(u.id, !u.active));");
  });

  it("`run` returns the tone, which is what makes the rollback possible at all", () => {
    const c = code(...CLIENT);
    expect(c).toContain("): Promise<ScreenTone> {");
    expect(c).toContain("return shown.tone;");
    expect(c).toContain('return "warn";');
  });
});

/* ─────────── §4 PERMISSIONS — MOVED ANSWERS, NOT AUTHORITY ─────────── */

describe("§4 — one wide gate, one narrow gate, and the same roles as before", () => {
  it("the wide authority is written ONCE and asked by exactly three actions", () => {
    const a = code(...ACTIONS);
    expect(count(a, '["admin", "master"].includes(ctx.role)'), "one spelling").toBe(1);
    expect(count(a, "const gate = await teamContext();"), "createUser, setUserActive, setUserRoleOffice").toBe(3);
    expect(count(a, "const gate = await maintenanceContext();"), "the two Admin-only writes").toBe(2);
    expect(a, "no gate compares a role STRING outside those two helpers")
      .not.toMatch(/ctx\.role\s*[!=]==?\s*["']/);
  });

  it("EXECUTED: the narrow gate still admits Admin and nobody else", () => {
    expect(canMaintainUser("admin")).toBe(true);
    for (const r of ["master", "supervisor", "regular", "finance", "Admin", "", " admin", null, undefined, 7])
      expect(canMaintainUser(r as unknown), String(r)).toBe(false);
  });

  it("EXECUTED: the two refusal sentences still name the two different authorities", () => {
    for (const p of ["createUser", "setRoleOffice", "setActive"] as const) {
      const m = teamWriteMessage({ kind: "not_permitted" }, TEAM_WRITE_SUBJECTS[p]);
      expect(m.text, p).toContain("Only an Admin or Master may change");
      expect(m.tone, "a decision, not a lost answer").toBe("err");
      assertClean(m.text, `${p} refused`);
    }
    for (const p of ["saveName", "setPassword"] as const) {
      const m = teamWriteMessage({ kind: "not_permitted" }, TEAM_WRITE_SUBJECTS[p]);
      expect(m.text, p).toContain("Only an Admin may change");
      expect(m.text, "a Master must not be told they qualify").not.toContain("Master");
    }
  });

  it("no migration was added or changed by this slice", () => {
    const migrations = readdirSync(resolve(SRC, "..", "supabase", "migrations"))
      .filter((f) => f.endsWith(".sql")).sort();
    // HOTEL-RLS-01 took 0083, so the count and the fixed head become a REGISTER: every file above
    // 0082 is named with its owning slice, and one from THIS slice would still be unnamed.
    expect(migrations.length, "the migrations directory was really read").toBeGreaterThan(50);
    expect(migrations.filter((f) => Number(f.slice(0, 4)) > 82), "this slice adds no migration").toEqual([
      "0083_hotel_catalogue_role_write.sql", // HOTEL-RLS-01 — hotel catalogue write RLS. NOT this slice.
      "0084_hotel_catalogue_audit.sql", // HOTEL-AUDIT-01 — hotel catalogue audit trail. NOT this slice.
    ]);
  });
});

/* ─────────── §5 NOTHING TECHNICAL, AND NO PASSWORD, REACHES THE SCREEN ─────────── */

describe("§5 — every kind × every subject renders something an administrator can act on", () => {
  it("EXECUTED: the whole matrix is clean, and only `saved` is green", () => {
    let checked = 0;
    for (const subject of ALL_SUBJECTS) {
      for (const kind of TEAM_WRITE_KINDS) {
        const m = teamWriteMessage(SAMPLE[kind], subject);
        assertClean(m.text, `${subject.what} / ${kind}`);
        expect(m.tone, kind).toBe(kind === "saved" ? "ok" : "err");
        expect(m.text.length, `${subject.what} / ${kind}`).toBeGreaterThan(12);
        checked++;
      }
      assertClean(teamUnconfirmedMessage(subject).text, `${subject.what} / unconfirmed`);
      expect(teamUnconfirmedMessage(subject).tone).toBe("warn");
    }
    expect(checked, "five subjects × five kinds").toBe(25);
  });

  it("EXECUTED: the two NEW sentences are clean and are in the catalogue", () => {
    for (const [label, s] of [["self-admin lock", SELF_ADMIN_LOCK], ["deactivation floor", DEACTIVATION_REFUSED]] as const) {
      assertClean(s, label);
      expect(s.endsWith("."), `${label} is a sentence`).toBe(true);
      expect(TEAM_INVALID_MESSAGES).toContain(s);
    }
    expect(SELF_ADMIN_LOCK, "the rule it replaced said exactly this").toBe("You cannot remove your own admin access.");
  });

  it("EXECUTED: a driver's sentence smuggled into an `invalid` is REPLACED, not printed", () => {
    // The floor `authoredOnly` adds. `deactivationError` is authored in a THIRD module, so the
    // relay in setUserActive is the one place a future edit could let something else through.
    for (const poison of [
      'new row violates row-level security policy for table "profile"',
      "AuthApiError: unexpected_failure (status 500)",
      'permission denied for table "profile"',
      "", "   ",
    ]) {
      const m = teamWriteMessage({ kind: "invalid", message: poison }, TEAM_WRITE_SUBJECTS.setActive);
      expect(m.text, poison.slice(0, 24)).toBe(`${DB_REFUSAL_TEXT} Nothing was changed.`);
      assertClean(m.text, "poisoned invalid");
    }
    // …and every sentence KARVEN actually authors passes through untouched.
    for (const authored of TEAM_INVALID_MESSAGES)
      expect(teamWriteMessage({ kind: "invalid", message: authored }, TEAM_WRITE_SUBJECTS.setActive).text)
        .toBe(`${authored} Nothing was changed.`);
  });
});

describe("§5b — no password can travel through anything this slice touched", () => {
  it("EXECUTED: no sentence this screen can render carries a value that was typed", () => {
    for (const pw of PASSWORDS) {
      // The shared rule describes the RULE and never the value — not even its length.
      const checked = checkNewPassword(pw, "");
      expect(checked.ok, pw).toBe(false);
      if (!checked.ok) {
        expect(checked.message.includes(pw), `the rule echoed ${pw}`).toBe(false);
        expect([PASSWORD_REQUIRED, PASSWORD_MISMATCH, PASSWORD_TOO_SHORT]).toContain(checked.message);
      }
      // …and every sentence the union can produce, for every subject.
      for (const subject of ALL_SUBJECTS)
        for (const kind of TEAM_WRITE_KINDS)
          expect(teamWriteMessage(SAMPLE[kind], subject).text.includes(pw),
            `${subject.what}/${kind} leaked ${pw}`).toBe(false);
      expect(teamUnconfirmedMessage(TEAM_WRITE_SUBJECTS.setPassword).text.includes(pw)).toBe(false);
    }
    // The floor the rule enforces is stated as a number, never as a measurement of the input.
    expect(PASSWORD_MIN_LEN).toBe(8);
    expect(PASSWORD_TOO_SHORT).toContain("at least 8 characters");
  });

  it("the union still has no field that could carry one, and the file still never logs", () => {
    const o = code(...OUTCOME);
    // The RESULT UNION and the SUBJECT shape are what a caller could put a value into. Scoped to
    // those two declarations, because `checkNewPassword(password: unknown, …)` legitimately names
    // one as a parameter — that is the rule reading the value, not the vocabulary carrying it.
    const union = o.slice(o.indexOf("export type TeamWriteResult ="), o.indexOf("export type TeamWriteKind"));
    const subject = o.slice(o.indexOf("export interface TeamWriteSubject {"), o.indexOf("const S = ("));
    expect(union.length + subject.length, "non-vacuity: both declarations were located").toBeGreaterThan(200);
    for (const [label, decl] of [["the result union", union], ["the subject", subject]] as const)
      expect(`${label} names a password: ${/password/i.test(decl)}`).toBe(`${label} names a password: false`);
    for (const sink of ["console.", "logger", "Sentry", "captureException", "process.stdout"])
      expect(`teamWriteOutcome uses ${sink}: ${o.includes(sink)}`).toBe(`teamWriteOutcome uses ${sink}: false`);
    const a = code(...ACTIONS);
    for (const sink of ["console.", "logger", "Sentry", "captureException"])
      expect(`the Team actions use ${sink}: ${a.includes(sink)}`).toBe(`the Team actions use ${sink}: false`);
    // The two converted actions never see a password at all.
    for (const name of ["setUserActive", "setUserRoleOffice"] as const)
      expect(actionBody(a, name).includes("password"), `${name} touches a password`).toBe(false);
  });
});

/* ─────────── §5c THE TOTAL GUARD ─────────── */

describe("§5c — a malformed answer degrades to amber, and never to success", () => {
  it("EXECUTED: nothing unrecognised is read as a decision", () => {
    const amber = teamUnconfirmedMessage(TEAM_WRITE_SUBJECTS.setRoleOffice);
    for (const junk of [
      undefined, null, "", "saved", 0, 1, true, [], {}, { ok: true }, { kind: "" },
      { kind: "nope" }, { kind: "invalid" }, { kind: "invalid", message: "   " },
      [{ kind: "saved" }], Promise.resolve({ kind: "saved" }),
    ]) {
      expect(isTeamWriteResult(junk), String(junk)).toBe(false);
      expect(teamWriteScreenMessage(junk, TEAM_WRITE_SUBJECTS.setRoleOffice), String(junk)).toEqual(amber);
    }
    expect(amber.tone, "we do not know is warn, never ok and never err").toBe("warn");
    assertClean(amber.text, "malformed answer");
    // Non-vacuity: the real shapes ARE recognised.
    for (const kind of TEAM_WRITE_KINDS) expect(isTeamWriteResult(SAMPLE[kind]), kind).toBe(true);
  });

  it("EXECUTED: `{ ok: true }` — what a careless refactor to SaveResult would produce — is not success", () => {
    const shown = teamWriteScreenMessage({ ok: true }, TEAM_WRITE_SUBJECTS.setActive);
    expect(shown.tone).toBe("warn");
    expect(shown.text, "…and it does not claim access changed").not.toContain("Access updated");
  });
});

describe("§5d — EXECUTED: the profile classifier answers only when the database did", () => {
  it("a SQLSTATE means it decided, and nothing was written", () => {
    for (const code of ["23503", "23514", "42501", "P0001", "PGRST116", "23505"])
      expect(classifyTeamProfileWriteError({ code, message: "anything at all" }), code)
        .toEqual({ kind: "not_saved" });
    // …and its sentence names no table, column, policy or constraint.
    expect(teamWriteMessage({ kind: "not_saved" }, TEAM_WRITE_SUBJECTS.setRoleOffice).text).toBe(DB_REFUSAL_TEXT);
    assertClean(DB_REFUSAL_TEXT, "not_saved");
  });

  it("no SQLSTATE means no verdict — null, every time", () => {
    // CC-26: postgrest-js RETURNS a dropped socket, an aborted request and a non-JSON 5xx in the
    // SAME `error` field a constraint violation arrives in, and never retries the write.
    for (const lost of [
      undefined, null, {}, { message: "TypeError: Failed to fetch" },
      { message: "fetch failed", code: null }, { message: "socket hang up", code: undefined },
      { message: "<html>502 Bad Gateway</html>", code: "" }, { message: "aborted", code: "   " },
    ]) expect(classifyTeamProfileWriteError(lost), JSON.stringify(lost) ?? "nullish").toBeNull();
    // A classifier that answered for every input would not be a classifier.
    expect(classifyTeamProfileWriteError({ code: "23503" })).not.toBeNull();
  });
});

/* ─────────── §6 PR #162–#165 BEHAVIOURS, RE-ASSERTED FROM THIS SLICE'S SIDE ─────────── */

describe("§6 — the four earlier Team slices still hold", () => {
  it("#165 — a duplicate email is still a RED decision, by code and never by prose", () => {
    for (const c of ["email_exists", "user_already_exists"])
      expect(classifyCreateUserAuthError({ code: c, message: "whatever GoTrue said" }))
        .toEqual({ kind: "invalid", message: EMAIL_ALREADY_EXISTS });
    // Prose alone is never enough — a reworded server sentence must not start claiming this.
    expect(classifyCreateUserAuthError({ message: "A user with this email has already been registered" })).toBeNull();
    for (const c of ["unexpected_failure", "weak_password", "", null, undefined, 7])
      expect(classifyCreateUserAuthError({ code: c }), String(c)).toBeNull();
    const shown = teamWriteMessage({ kind: "invalid", message: EMAIL_ALREADY_EXISTS }, TEAM_WRITE_SUBJECTS.createUser);
    expect(shown.tone).toBe("err");
    expect(shown.text).toContain("Nothing was created.");
    assertClean(shown.text, "duplicate email");
  });

  it("#165 — createUser's other authored decisions are unchanged and still returned", () => {
    const b = actionBody(code(...ACTIONS), "createUser");
    expect(b).toContain('if (!input.email?.trim()) return { kind: "invalid", message: EMAIL_REQUIRED };');
    expect(b).toContain('if (!ROLES.includes(input.role)) return { kind: "invalid", message: ROLE_INVALID };');
    expect(b).toContain('if (!off) return { kind: "invalid", message: OFFICE_NOT_IN_TENANT };');
    for (const m of [EMAIL_REQUIRED, ROLE_INVALID, OFFICE_NOT_IN_TENANT]) {
      expect(TEAM_INVALID_MESSAGES).toContain(m);
      assertClean(m, m);
    }
  });

  it("#163/#164 — the create form's masking and its repeat rule are untouched", () => {
    const c = code(...CLIENT);
    expect(count(c, 'type="password"'), "the reset pair plus the create pair").toBe(4);
    expect(count(c, 'autoComplete="new-password"'), "none of them offers to remember it").toBe(4);
    expect(c, "the pair is judged locally before any call goes out")
      .toContain("const checked = checkNewPassword(f.password, f.confirm);");
    expect(c, "…and an early return clears nothing").toContain('if (!checked.ok) { setMsg({ text: checked.message, tone: "err" }); return; }');
    // EXECUTED: the order of the three rules is what tells an administrator to fill both boxes
    // rather than that two empty ones "do not match".
    expect(checkNewPassword("", "")).toEqual({ ok: false, message: PASSWORD_REQUIRED });
    expect(checkNewPassword("abcdefgh", "")).toEqual({ ok: false, message: PASSWORD_REQUIRED });
    expect(checkNewPassword("abcdefgh", "abcdefgi")).toEqual({ ok: false, message: PASSWORD_MISMATCH });
    expect(checkNewPassword("short", "short")).toEqual({ ok: false, message: PASSWORD_TOO_SHORT });
    expect(checkNewPassword("abcdefgh", "abcdefgh")).toEqual({ ok: true });
  });

  it("#162 — the display-name and reset panels still answer, and clear only on a save", () => {
    const a = code(...ACTIONS), c = code(...CLIENT);
    for (const name of ["setUserFullName", "setUserPassword"] as const) {
      expect(a, `${name} answers`).toMatch(
        new RegExp(`export async function ${name}\\([^)]*\\): Promise<TeamWriteResult> \\{`),
      );
      expect(actionBody(a, name), `${name} keeps the Admin-only gate`)
        .toContain("const gate = await maintenanceContext();");
    }
    expect(c).toContain("run(TEAM_WRITE_SUBJECTS.setPassword, () => setUserPassword(u.id, pw.a, pw.b), () => setPw({ a: \"\", b: \"\" }))");
    expect(c).toContain("const canMaintain = result.canMaintain;");
    expect(TEAM_WRITE_SUBJECTS.setPassword.saved).toContain("outside KARVEN");
  });
});
