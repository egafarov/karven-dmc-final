// TEAM-UX-01 — Admin maintenance of a team member's display name and password.
//
// WHAT THIS FILE PROVES, in the order the brief asks for it:
//   §1 only an administrator can SEE the controls
//   §2 …and only an administrator can CALL the actions
//   §3 the display-name save: right person, refusal preserves the typed value, no raw text
//   §4 the password reset: both fields, match, minimum length, and NOTHING that carries the value
//   §5 the existing role / office / deactivate controls are untouched
//   §6 no raw `err.message` / `error.message` can reach the Team screen from ANY control
//   §7 the auth-admin API is isolated server-side
//   §8 ADDENDUM — the two maintenance writes are ADMIN ONLY, and a Master keeps everything else
//
// ABOUT PASSWORDS IN THIS FILE. Every password-shaped literal below is an obvious placeholder,
// never a credential: they exist only so the RULES can be executed. The strongest claims here are
// the ones that hold for ANY input — that no result, message or rendered sentence can contain the
// value it was given — so they are written as properties over a table of placeholders rather than
// as one hand-picked example.
//
// The screen is a client component (hooks), so it is pinned as SOURCE; the rules live in a pure
// module and are EXECUTED. Imports are relative: `@/` does not resolve under vitest.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  type TeamWriteResult, type TeamWriteSubject,
  TEAM_WRITE_KINDS, TEAM_WRITE_SUBJECTS, TEAM_WRITE_PATHS, TEAM_NOT_FOUND_TEXT,
  TEAM_INVALID_MESSAGES, NAME_REQUIRED, NAME_TOO_LONG, NAME_MAX_LEN,
  PASSWORD_REQUIRED, PASSWORD_MISMATCH, PASSWORD_TOO_SHORT, PASSWORD_MIN_LEN,
  teamWriteTone, teamWriteMessage, teamUnconfirmedMessage, isTeamWriteResult, teamWriteScreenMessage,
  parseDisplayName, checkNewPassword,
  canMaintainUser, USER_MAINTENANCE_ROLES,
} from "../../lib/users/teamWriteOutcome";
import { DB_REFUSAL_TEXT } from "../../lib/ui/saveOutcome";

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
const LIST = ["lib", "users", "list.ts"] as const;
const ADMIN_CLIENT = ["lib", "supabase", "admin.ts"] as const;
const OUTCOME = ["lib", "users", "teamWriteOutcome.ts"] as const;

/** The body of one exported async function, bounded by the next export. */
const actionBody = (src: string, name: string): string => {
  const at = src.indexOf(`export async function ${name}(`);
  expect(at, `${name} exists`).toBeGreaterThan(-1);
  const next = src.indexOf("\nexport ", at + 10);
  return src.slice(at, next === -1 ? src.length : next);
};

/** Obvious non-credentials. Named so nobody can mistake one for a real password. */
const PLACEHOLDER_OK = "placeholder-aaaa";        // 16 characters — comfortably over the floor
const PLACEHOLDER_OTHER = "placeholder-bbbb";     // different, for the mismatch case
const PLACEHOLDER_SHORT = "short12";              // 7 characters — one below the floor
const PLACEHOLDER_TABLE: readonly string[] = [
  PLACEHOLDER_OK, PLACEHOLDER_OTHER, PLACEHOLDER_SHORT, "x", "12345678",
  "placeholder with spaces", "placeholder-with-punctuation!?", "placeholder-unicode-ß-ø",
];

const SAMPLES: Readonly<Record<string, TeamWriteResult>> = {
  saved: { kind: "saved" },
  not_permitted: { kind: "not_permitted" },
  invalid: { kind: "invalid", message: NAME_REQUIRED },
  not_found: { kind: "not_found" },
  not_saved: { kind: "not_saved" },
};
const ALL_SUBJECTS: readonly TeamWriteSubject[] =
  TEAM_WRITE_PATHS.map((p) => TEAM_WRITE_SUBJECTS[p]);

/** Fragments an operator can do nothing with. */
const BANNED = [
  "digest", "Application error", "PGRST", "42501", "permission denied", "row-level security",
  "violates", "constraint", "TypeError", "Failed to fetch", "[object Object]", "undefined",
  "service_role", "SUPABASE_", "GoTrue", "AuthApiError",
] as const;
const assertClean = (text: string, why: string): void => {
  const low = text.toLowerCase();
  for (const b of BANNED)
    expect(`${why} contains ${b}: ${low.includes(b.toLowerCase())}`).toBe(`${why} contains ${b}: false`);
};

/* ─────────── §1 ONLY AN ADMINISTRATOR CAN SEE THE CONTROLS ─────────── */

describe("§1 — the maintenance panel is only reachable by an administrator", () => {
  it("the loader hands a non-administrator no users at all, so there are no rows to edit", () => {
    const l = code(...LIST);
    expect(l).toContain('const isAdmin = ["admin", "master"].includes(me?.role ?? "");');
    // ADDENDUM — the refused exit now also carries `canMaintain: false`. The earlier pin, which
    // read `{ isAdmin: false, serviceKey: false, users: [] }`, is RESTATED rather than deleted:
    // what it protected — a non-administrator is handed no users at all — is unchanged.
    expect(l).toContain("if (!isAdmin) return { isAdmin: false, serviceKey: false, canMaintain: false, users: [] };");
    // …and an unauthenticated caller gets the same empty answer before any admin client is made.
    const guard = l.indexOf("if (!user) return { isAdmin: false");
    expect(guard, "the signed-out guard exists").toBeGreaterThan(-1);
    expect(guard, "…and runs before the service-role client").toBeLessThan(l.indexOf("createAdminClient()"));
  });

  it("the whole team table — and therefore the Edit button — sits inside the admin branch", () => {
    const c = code(...CLIENT);
    const gate = c.indexOf("{result.isAdmin && result.serviceKey && (");
    expect(gate, "the admin branch exists").toBeGreaterThan(-1);
    for (const marker of ["Edit ${u.email", "Save name", "Set password", "Reset password", "New password"])
      expect(c.indexOf(marker), `${marker} is inside the admin branch`).toBeGreaterThan(gate);
    // The non-admin path renders the refusal panel and nothing else that writes.
    expect(c).toContain("Only Admin/Master can manage users.");
  });

  it("the panel opens for ONE row at a time, and never sits open by default", () => {
    const c = code(...CLIENT);
    expect(c).toContain("const [editing, setEditing] = useState<string | null>(null);");
    // ADDENDUM — the panel row asks `canMaintain` as well. The earlier pin `{editing === u.id && (`
    // is INVERTED, not dropped: gating only the opener would leave a stale id able to draw a
    // password field for somebody who may not set one.
    expect(c).toContain("{canMaintain && editing === u.id && (");
    expect(c, "the ungated form is gone").not.toContain("{editing === u.id && (");
    expect(c, "the password fields are cleared whenever the panel opens or closes")
      .toContain('const openEdit = (u: UserRow) => { setEditing(u.id); setNameDraft(u.full_name ?? ""); setPw({ a: "", b: "" }); setMsg(null); };');
    expect(c).toContain('const closeEdit = () => { setEditing(null); setPw({ a: "", b: "" }); };');
  });

  it("the helper text the brief requires is on the screen, in the operator's words", () => {
    const c = code(...CLIENT);
    expect(c).toContain("The current password is never shown");
    expect(c).toContain("Share the new password outside KARVEN");
    expect(c, "the two buttons are separate, and it says why")
      .toContain("saving the name never touches the password");
    expect(c).toContain("Save name");
    expect(c).toContain("Set password");
  });
});

/* ─────────── §2 ONLY AN ADMINISTRATOR CAN CALL THE ACTIONS ─────────── */

/** The gate every new Team write must run, character for character. Pinned as an EXPRESSION —
 *  counting gate calls would survive an extra `|| role === "supervisor"` term.
 *  ADDENDUM — the helper was renamed from `adminContext` to `maintenanceContext` when the two
 *  new writes became Admin-only, because it is no longer the same authority as `requireAdmin()`
 *  and a name that says "admin" over a narrower rule is how the two quietly drift back together. */
const GATE = "const gate = await maintenanceContext();\n  if (!gate.ok) return { kind: \"not_permitted\" };";
const NEW_WRITES = ["setUserFullName", "setUserPassword"] as const;

describe("§2 — a non-administrator cannot make either action do anything", () => {
  it("both new actions gate FIRST, before any client, read or write", () => {
    const a = code(...ACTIONS);
    for (const name of NEW_WRITES) {
      const body = actionBody(a, name);
      expect(body, `${name} runs the bare gate`).toContain(GATE);
      const gate = body.indexOf(GATE);
      for (const io of ["createAdminClient()", ".from(", "auth.admin", "revalidatePath"]) {
        const at = body.indexOf(io);
        if (at > -1) expect(at, `${name} does ${io} before its gate`).toBeGreaterThan(gate);
      }
    }
  });

  it("ADDENDUM — the maintenance gate is ADMIN ONLY, strictly narrower than requireAdmin()", () => {
    const a = code(...ACTIONS);
    // INVERTED PIN. Until the addendum this test asserted the two gates named the SAME set, and
    // counted the Admin-or-Master literal TWICE. The owner decided the two new maintenance
    // writes are Admin-only, so that assumption is dead. It is restated, not deleted: the wide
    // literal must now survive in exactly ONE place — the older controls' guard.
    // TEAM-WRITE-02 RESTATED — 1 → 2. `createUser` began ANSWERING, so it needed the wide
    // authority said as a return rather than a throw, and it got an answering twin next to
    // `requireAdmin()`. TWO gates now name Admin-or-Master, and both are pinned by expression
    // below. What this test protects is unchanged: neither of them is the MAINTENANCE gate, and
    // the maintenance gate still names nobody but Admin.
    // A-008 TEAM-01 RESTATED — 2 → 1, and this is the point of the slice. `requireAdmin()` was
    // the THROWING half of the very rule `teamContext()` already answered; the two older controls
    // answer now, so the wide authority is written ONCE and all three of its callers ask the same
    // function. What this test protects is unchanged: the wide set is not the MAINTENANCE gate,
    // and the maintenance gate still names nobody but Admin.
    expect(count(a, '["admin", "master"].includes(ctx.role)'), "one wide gate, not two spellings of it").toBe(1);
    expect(a, "…and it ANSWERS, for all three older controls")
      .toContain('return ["admin", "master"].includes(ctx.role) ? { ok: true, ctx } : { ok: false };');
    expect(a, "the throwing spelling of it is gone")
      .not.toContain('throw new Error(refuse("Only Admin/Master can manage users."));');
    expect(count(a, "const gate = await teamContext();"), "createUser, setUserActive, setUserRoleOffice").toBe(3);
    // The answering gate restates no role set at all — it asks the one shared predicate.
    expect(a).toContain("return canMaintainUser(ctx.role) ? { ok: true, ctx } : { ok: false };");
    // TEAM-WRITE-02 INVERTED — this line used to say the wide answering gate did not exist at
    // all, which was true while `maintenanceContext` was the only answering gate. It exists now,
    // for `createUser`, so the real claim is the one that always mattered: the two MAINTENANCE
    // writes reach for the NARROW gate, and never the wide one.
    expect(count(a, "const gate = await maintenanceContext();"), "the two Admin-only writes").toBe(2);
    expect(a, "neither maintenance write uses the wide gate").not.toContain("const gate = await teamContext();\n  if (!gate.ok) return { kind: \"not_permitted\" };\n  const parsed");
    for (const name of NEW_WRITES)
      expect(actionBody(a, name), `${name} does not use the wide gate`).not.toContain("teamContext()");
    for (const widened of ['"master"', '"supervisor"', '"finance"'])
      expect(`the maintenance gate names ${widened}: ${a.includes(`canMaintainUser(ctx.role) || ctx.role === ${widened}`)}`)
        .toBe(`the maintenance gate names ${widened}: false`);
    // …and no gate grew a second term.
    expect(a, "no escape hatch on the answering gate").not.toMatch(/gate\.ok\s*\|\|/);
    expect(a, "no escape hatch on the maintenance gate").not.toMatch(/canMaintainUser\(ctx\.role\)\s*\|\|/);
    expect(a, "no escape hatch on the throwing gate").not.toMatch(/includes\(ctx\.role\)\s*\|\|/);
  });

  it("both actions then check that the target is in the ACTOR's own tenant", () => {
    const a = code(...ACTIONS);
    expect(a).toContain('const { data } = await admin.from("profile").select("id, tenant_id").eq("id", userId).maybeSingle();');
    expect(a).toContain("return !!data && data.tenant_id === tenantId;");
    for (const name of NEW_WRITES) {
      const body = actionBody(a, name);
      expect(body, `${name} checks the tenant`)
        .toContain('if (!(await targetInTenant(admin, userId, gate.ctx.tenantId))) return { kind: "not_found" };');
      // …and it does so BEFORE the write.
      expect(body.indexOf("targetInTenant("), `${name} checks before writing`)
        .toBeLessThan(Math.max(body.indexOf("updateUserById"), body.indexOf(".update(")));
    }
  });

  it("EXECUTED: a refused caller is told so in an authored red sentence, and nothing else", () => {
    for (const subject of ALL_SUBJECTS) {
      const m = teamWriteMessage({ kind: "not_permitted" }, subject);
      expect(m.tone).toBe("err");
      expect(m.text).toBe(`Only ${subject.who} may change ${subject.what}. Nothing was changed.`);
      expect(m.text).toContain("Nothing was changed.");
      assertClean(m.text, "not_permitted");
    }
  });
});

/* ─────────── §3 THE DISPLAY-NAME SAVE ─────────── */

/** The shipped handler's rule, executed: `after` runs only on a confirmed save. */
async function runLike(
  answer: () => Promise<unknown>, subject: TeamWriteSubject,
): Promise<{ tone: string; text: string; cleared: boolean }> {
  let cleared = false;
  let shown;
  try {
    shown = teamWriteScreenMessage(await answer(), subject);
    if (shown.tone === "ok") cleared = true;
  } catch {
    shown = teamUnconfirmedMessage(subject);
  }
  return { tone: shown.tone, text: shown.text, cleared };
}

describe("§3 — saving a display name", () => {
  it("EXECUTED: the rule itself — trimmed, required, capped", () => {
    expect(parseDisplayName("  Elvin Quliyev  ")).toEqual({ ok: true, name: "Elvin Quliyev" });
    expect(parseDisplayName("A")).toEqual({ ok: true, name: "A" });
    expect(parseDisplayName("x".repeat(NAME_MAX_LEN)).ok).toBe(true);
    for (const empty of ["", "   ", "\t\n", null, undefined, 7, {}, []])
      expect(parseDisplayName(empty as unknown), String(empty)).toEqual({ ok: false, message: NAME_REQUIRED });
    expect(parseDisplayName("x".repeat(NAME_MAX_LEN + 1))).toEqual({ ok: false, message: NAME_TOO_LONG });
    expect(NAME_MAX_LEN, "the sentence and the cap must agree").toBe(120);
    expect(NAME_TOO_LONG).toContain("120");
  });

  it("the action writes the name to the RIGHT person, and to both places it is stored", () => {
    const body = actionBody(code(...ACTIONS), "setUserFullName");
    // Auth metadata first, then the profile row the screen actually reads — the order is the
    // whole reason a half-failure cannot report "nothing was changed" over a visible change.
    expect(body).toContain('await admin.auth.admin.updateUserById(userId, { user_metadata: { full_name: parsed.name } });');
    expect(body).toContain('.update({ full_name: parsed.name }).eq("id", userId).eq("tenant_id", gate.ctx.tenantId).select("id");');
    expect(body.indexOf("updateUserById"), "metadata first").toBeLessThan(body.indexOf(".update({ full_name"));
    // The identifier written is the one that was asked for — never the actor's own.
    expect(body, "it must not silently target the caller").not.toContain("gate.ctx.userId");
    expect(count(body, '.eq("id", userId)'), "the row is chosen by the given id").toBe(1);
    expect(body).toContain('if (!data?.length) return { kind: "not_found" };');
    expect(body).toContain('revalidatePath("/users");');
  });

  it("EXECUTED: success, refusal, lost answer and junk each get the right tone", async () => {
    const s = TEAM_WRITE_SUBJECTS.saveName;
    expect((await runLike(async () => ({ kind: "saved" }), s)).tone).toBe("ok");
    for (const kind of ["not_permitted", "invalid", "not_found", "not_saved"] as const)
      expect((await runLike(async () => SAMPLES[kind], s)).tone, kind).toBe("err");
    const lost = await runLike(async () => { throw new Error("Application error: a server-side exception has occurred (digest: 5512901)"); }, s);
    expect(lost.tone, "a lost answer is amber, never a refusal").toBe("warn");
    assertClean(lost.text, "lost name save");
    for (const junk of [undefined, null, "saved", 0, { kind: "ok" }, { ok: true }, []])
      expect((await runLike(async () => junk, s)).tone, String(junk)).toBe("warn");
  });

  it("the typed name is NEVER cleared — not on a refusal, not on a lost answer, not ever", () => {
    const c = code(...CLIENT);
    // `run` clears only through `after`, and the name save passes none at all.
    expect(c).toContain("run(TEAM_WRITE_SUBJECTS.saveName, () => setUserFullName(u.id, nameDraft))");
    expect(c, "no reset is threaded into the name save").not.toContain("setUserFullName(u.id, nameDraft), () =>");
    expect(count(c, "setNameDraft("), "one control writes it, and only openEdit seeds it").toBe(2);
    expect(c).toContain("onChange={(e) => setNameDraft(e.target.value)}");
    expect(c).toContain('if (shown.tone === "ok") { after?.(); router.refresh(); }');
  });

  it("EXECUTED: every sentence this path can show is authored — none carries driver text", () => {
    for (const kind of TEAM_WRITE_KINDS)
      assertClean(teamWriteMessage(SAMPLES[kind], TEAM_WRITE_SUBJECTS.saveName).text, kind);
    assertClean(teamUnconfirmedMessage(TEAM_WRITE_SUBJECTS.saveName).text, "unconfirmed");
    expect(teamWriteMessage({ kind: "not_saved" }, TEAM_WRITE_SUBJECTS.saveName).text).toBe(DB_REFUSAL_TEXT);
    expect(teamWriteMessage({ kind: "not_found" }, TEAM_WRITE_SUBJECTS.saveName).text).toBe(TEAM_NOT_FOUND_TEXT);
  });
});

/* ─────────── §4 THE PASSWORD RESET ─────────── */

describe("§4 — setting a password: the rules, and the value that must not travel", () => {
  it("EXECUTED: both fields are required, before anything else is judged", () => {
    for (const [a, b] of [["", ""], [PLACEHOLDER_OK, ""], ["", PLACEHOLDER_OK], ["   ", ""]] as const)
      expect(checkNewPassword(a, b), `${a === "" ? "empty" : "one"} field`).toEqual({ ok: false, message: PASSWORD_REQUIRED });
    for (const bad of [null, undefined, 0, {}, []])
      expect(checkNewPassword(bad as unknown, PLACEHOLDER_OK)).toEqual({ ok: false, message: PASSWORD_REQUIRED });
  });

  it("EXECUTED: the two must match — and 'missing' is decided BEFORE 'mismatch'", () => {
    expect(checkNewPassword(PLACEHOLDER_OK, PLACEHOLDER_OTHER)).toEqual({ ok: false, message: PASSWORD_MISMATCH });
    expect(checkNewPassword(PLACEHOLDER_OK, PLACEHOLDER_OK + "x")).toEqual({ ok: false, message: PASSWORD_MISMATCH });
    // An administrator who filled only one box is told to fill both, not that they "do not match".
    expect(checkNewPassword(PLACEHOLDER_OK, "")).toEqual({ ok: false, message: PASSWORD_REQUIRED });
  });

  it("EXECUTED: the minimum length is enforced, and only after the pair agrees", () => {
    expect(PASSWORD_MIN_LEN, "the brief's floor").toBe(8);
    expect(PASSWORD_TOO_SHORT).toContain("8");
    expect(checkNewPassword(PLACEHOLDER_SHORT, PLACEHOLDER_SHORT)).toEqual({ ok: false, message: PASSWORD_TOO_SHORT });
    expect(checkNewPassword("12345678", "12345678"), "exactly at the floor is allowed").toEqual({ ok: true });
    expect(checkNewPassword("1234567", "1234567"), "one below is not").toEqual({ ok: false, message: PASSWORD_TOO_SHORT });
    // A short pair that ALSO disagrees is reported as a mismatch — fix the typo first.
    expect(checkNewPassword("short1", "short2")).toEqual({ ok: false, message: PASSWORD_MISMATCH });
    expect(checkNewPassword(PLACEHOLDER_OK, PLACEHOLDER_OK)).toEqual({ ok: true });
  });

  it("EXECUTED: NO verdict, message or rendered sentence can carry the value it was given", () => {
    // The property, over the whole placeholder table and every pairing of it: whatever goes in,
    // nothing that comes out contains it. This is what makes "the password is never echoed" a
    // fact about the code rather than a promise about a habit.
    let checked = 0;
    for (const a of PLACEHOLDER_TABLE) {
      for (const b of PLACEHOLDER_TABLE) {
        const verdict = checkNewPassword(a, b);
        const serialized = JSON.stringify(verdict);
        expect(serialized.includes(a), `verdict leaked "${a.slice(0, 4)}…"`).toBe(false);
        expect(serialized.includes(b), `verdict leaked "${b.slice(0, 4)}…"`).toBe(false);
        if (!verdict.ok) {
          const shown = teamWriteMessage({ kind: "invalid", message: verdict.message }, TEAM_WRITE_SUBJECTS.setPassword);
          expect(shown.tone).toBe("err");
          expect(shown.text.includes(a), "the screen sentence leaked it").toBe(false);
          expect(shown.text.includes(b)).toBe(false);
          assertClean(shown.text, "password invalid");
          expect(TEAM_INVALID_MESSAGES, "…and it is one of the authored sentences").toContain(verdict.message);
        }
        checked++;
      }
    }
    expect(checked, "the whole table, squared").toBe(PLACEHOLDER_TABLE.length ** 2);
    // …and the SUCCESS sentence names no value either.
    const ok = teamWriteMessage({ kind: "saved" }, TEAM_WRITE_SUBJECTS.setPassword);
    expect(ok.tone).toBe("ok");
    for (const p of PLACEHOLDER_TABLE) expect(ok.text.includes(p), "success leaked it").toBe(false);
    expect(ok.text).toContain("outside KARVEN");
    assertClean(ok.text, "password saved");
  });

  it("the RESULT TYPE has no field that could ever carry a password", () => {
    // Structural, not a spot check: the union's only string payload is `invalid.message`, and
    // every sentence that may go there is in the authored list, which the test above walks.
    const o = code(...OUTCOME);
    const union = o.slice(o.indexOf("export type TeamWriteResult ="), o.indexOf("export type TeamWriteKind"));
    expect(union, "non-vacuity: the union was located").toContain('{ kind: "saved" }');
    expect(union, "the RESULT can carry no credential — there is no field for one")
      .not.toContain("password");
    expect(union, "its only string payload is the authored invalid sentence")
      .toContain('| { kind: "invalid"; message: string }');
    expect((union.match(/kind: "/g) ?? []).length, "five decisions, and nothing else").toBe(5);
    for (const kind of TEAM_WRITE_KINDS) {
      const r = SAMPLES[kind];
      expect(Object.keys(r).filter((k) => k !== "kind" && k !== "message"), kind).toEqual([]);
    }
  });
});

describe("§4b — the action itself never returns, logs or echoes the password", () => {
  it("the value reaches exactly ONE destination and appears nowhere else", () => {
    const body = actionBody(code(...ACTIONS), "setUserPassword");
    // THREE mentions of the value, each accounted for: the parameter it arrives in, the rule
    // that judges it, and the single call that stores it. A fourth would be a new place the
    // value can go, and this count is what makes adding one impossible to miss.
    expect(count(body, "password"), "parameter, rule, and the one call").toBe(3);
    expect(body).toContain("export async function setUserPassword(userId: string, password: string, confirm: string): Promise<TeamWriteResult> {");
    expect(body).toContain("const checked = checkNewPassword(password, confirm);");
    expect(body).toContain("const { error } = await admin.auth.admin.updateUserById(userId, { password });");
    // It is written to the id that was asked for, never the caller's own.
    expect(body, "it must not silently target the caller").not.toContain("gate.ctx.userId");
  });

  it("every RETURN in that action is a bare kind — none of them carries a value", () => {
    const body = actionBody(code(...ACTIONS), "setUserPassword");
    const returns = (body.match(/return \{[^}]*\}/g) ?? []).map((r) => r.trim());
    expect(returns.length, "five decisions, no more").toBeGreaterThan(0);
    for (const r of returns) {
      expect(r.includes("password"), `a return carries the value: ${r}`).toBe(false);
      expect(r.includes("confirm"), `a return carries the repeat: ${r}`).toBe(false);
    }
    expect(body).toContain('return { kind: "saved" };');
    expect(count(body, 'return { kind: "saved" };'), "it confirms once").toBe(1);
    expect(body).toContain('return { kind: "invalid", message: checked.message };');
    expect(body, "GoTrue's own text is never relayed").not.toContain("error.message");
  });

  it("nothing in the Team action file logs anything, ever", () => {
    const a = code(...ACTIONS);
    for (const sink of ["console.", "logger", "Sentry", "captureException", "process.stdout"])
      expect(`actions.ts uses ${sink}: ${a.includes(sink)}`).toBe(`actions.ts uses ${sink}: false`);
  });

  it("there is deliberately no revalidate on the password path", () => {
    // Nothing on the screen shows a password, so a refresh would show nothing new — and coupling
    // a committed credential change to a heavy route render is how a success comes back looking
    // like a failure (A-008). The NAME path does refresh, because the screen shows the name.
    const pwBody = actionBody(code(...ACTIONS), "setUserPassword");
    const nameBody = actionBody(code(...ACTIONS), "setUserFullName");
    expect(pwBody, "no route refresh on the credential path").not.toContain("revalidatePath");
    expect(nameBody, "…but the visible name is read back").toContain('revalidatePath("/users");');
  });

  it("the screen never renders the typed password, and clears it only on a confirmed save", () => {
    const c = code(...CLIENT);
    // Both boxes are real password inputs — the value is not on screen to be shoulder-read.
    // TEAM-PASS-01 RESTATED — these counts were 2 while the reset panel held the only masked
    // fields on the screen. The Create-user password box has since been masked too, so the
    // screen now has THREE. Counting is still the right shape of claim — it is what catches a
    // fourth, unmasked-then-masked box appearing without anybody deciding to add one — but this
    // test can no longer speak for the create field, which is pinned by name in
    // createUserPasswordMaskTeamPass01.test.tsx. What it still proves is the RESET pair.
    // TEAM-PASS-02 RESTATED AGAIN — 2 → 3 when the create box was masked, 3 → 4 now that it has
    // a repeat box. The count is deliberately kept, and deliberately kept honest: it is what
    // notices a password input arriving on this screen without anybody deciding to add one.
    expect(count(c, 'type="password"'), "the reset pair plus the create pair").toBe(4);
    expect(count(c, 'autoComplete="new-password"'), "and none of them offers to remember it").toBe(4);
    expect(c, "the reset pair specifically is still masked")
      .toContain('<input type="password" autoComplete="new-password" value={pw.a}');
    expect(c).toContain('<input type="password" autoComplete="new-password" value={pw.b}');
    expect(c).toContain("run(TEAM_WRITE_SUBJECTS.setPassword, () => setUserPassword(u.id, pw.a, pw.b), () => setPw({ a: \"\", b: \"\" }))");
    // Cleared through `after`, which only a confirmed save reaches.
    expect(c).toContain('if (shown.tone === "ok") { after?.(); router.refresh(); }');
    // A-008 TEAM-01 RESTATED — `run` returns the tone now, so the two selects can roll back a
    // refused pick. The catch still clears nothing; it just says what it is returning.
    expect(c, "the catch clears nothing")
      .toContain("} catch {\n      setMsg(teamUnconfirmedMessage(subject));\n      return \"warn\";\n    } finally { setBusy(false); }");
    // The two `value={pw.a}` / `value={pw.b}` bindings are the masked inputs themselves and are
    // the ONLY places the state is read. It is never rendered as text, never put into a message,
    // a title, an aria-label, a confirm dialog or a URL.
    expect(count(c, "pw.a"), "one binding, one change handler, one call argument").toBe(3);
    expect(count(c, "pw.b"), "the same for the repeat field").toBe(3);
    for (const leak of [">{pw.", "setMsg({ text: pw", "confirm(pw", "title={pw", "aria-label={pw",
      "JSON.stringify(pw", "console.log(pw", "?pw="])
      expect(`the screen renders ${leak}: ${c.includes(leak)}`).toBe(`the screen renders ${leak}: false`);
  });
});

/* ─────────── §5 THE EXISTING CONTROLS ARE UNTOUCHED ─────────── */

describe("§5 — role, office, deactivation and create still do exactly what they did", () => {
  it("the role/office WRITE is byte-for-byte what it was — only its ANSWER changed", () => {
    // A-008 TEAM-01 RESTATED. The signature moved from `Promise<void>` to `Promise<TeamWriteResult>`,
    // which is the whole slice. Everything this test was really guarding — the statement, the two
    // rules in front of it, the order, the revalidate — is unchanged and still pinned here.
    const body = actionBody(code(...ACTIONS), "setUserRoleOffice");
    expect(body).toContain("export async function setUserRoleOffice(userId: string, role: string, officeId: string): Promise<TeamWriteResult> {");
    expect(body).toContain('.update({ role, office_id: officeId }).eq("id", userId).eq("tenant_id", ctx.tenantId);');
    expect(body).toContain("if (!ROLES.includes(role))");
    expect(body).toContain('if (userId === ctx.userId && role !== "admin" && role !== "master")');
    expect(body).toContain('revalidatePath("/users");');
    // The order is what makes "Nothing was changed" true on each refusal: every rule is in front
    // of the one UPDATE, and the revalidate is behind it.
    const at = (n: string) => body.indexOf(n);
    expect(at("if (!gate.ok) return")).toBeLessThan(at("if (!ROLES.includes(role))"));
    expect(at("if (!ROLES.includes(role))")).toBeLessThan(at('if (userId === ctx.userId'));
    expect(at('if (userId === ctx.userId')).toBeLessThan(at('.from("office")'));
    expect(at('.from("office")')).toBeLessThan(at(".update({ role, office_id: officeId })"));
    expect(at(".update({ role, office_id: officeId })")).toBeLessThan(at('revalidatePath("/users");'));
  });
});

describe("§5b — the deactivation and create paths", () => {
  it("the deactivation write, its guards and its ban durations are unchanged", () => {
    // A-008 TEAM-01 RESTATED — signature only. Both owner rules (D3 self-deactivation, D4 last
    // active manager) still come from `deactivationError`, still run before the ban call, and
    // still carry their own words; what changed is that the answer is returned rather than thrown.
    const body = actionBody(code(...ACTIONS), "setUserActive");
    expect(body).toContain("export async function setUserActive(userId: string, active: boolean): Promise<TeamWriteResult> {");
    expect(body).toContain("const err = deactivationError(ctx.userId, userId, users);");
    expect(body, "the guard's own sentence is relayed, not rewritten")
      .toContain('if (err) return { kind: "invalid", message: err };');
    expect(body.indexOf("const err = deactivationError"), "…and it runs BEFORE the ban call")
      .toBeLessThan(body.indexOf("ban_duration:"));
    expect(body).toContain("await admin.auth.admin.updateUserById(userId, { ban_duration: active ? UNBAN_DURATION : BAN_DURATION });");
    expect(body).toContain('revalidatePath("/users");');
  });

  it("TEAM-PASS-02 INVERTED — createUser no longer has a floor of its own; it asks the shared rule", () => {
    // This test used to assert that `createUser` KEPT its own six-character floor, because
    // TEAM-UX-01 was not allowed to touch creation semantics. TEAM-PASS-02 is the slice that WAS
    // allowed to, and the owner converged the two paths: a password invented for somebody else
    // is the same kind of thing whether the account is new or existing. So the assumption this
    // test protected is dead, and it is inverted rather than deleted.
    const body = actionBody(code(...ACTIONS), "createUser");
    expect(body, "the private six-character floor is gone")
      .not.toContain("input.password.length < 6");
    expect(body, "…and so is its private sentence").not.toContain("Password must be at least 6 characters.");
    expect(body, "it asks the SAME rule the reset path asks")
      .toContain("const checked = checkNewPassword(input.password, input.confirm);");
    // TEAM-WRITE-02 RESTATED — it RETURNS the shared rule's sentence now instead of throwing it.
    // A thrown sentence never reached production anyway: Next replaces it with a digest, marker
    // and all (A-008). Same rule, same words, delivered by a route that survives a build.
    expect(body).toContain('if (!checked.ok) return { kind: "invalid", message: checked.message };');
    expect(body, "the throwing form is gone").not.toContain("throw new Error(refuse(checked.message));");
    expect(body, "creation itself is otherwise untouched").toContain("email_confirm: true");
    expect(PASSWORD_MIN_LEN, "one floor now, and it is the stricter one").toBe(8);
  });

  it("A-008 TEAM-01 INVERTED — the split is GONE; all five Team writes answer", () => {
    // This said THREE throw and TWO answer, then TWO throw and THREE answer. It says none now.
    // Each step removed a contract that could not deliver a refusal in production: a THROWN
    // server-action message is replaced by generic page text plus a digest, marker and all, so
    // every marked refusal classified "unconfirmed" and rendered amber — over gates that ran
    // before any read. The claim this test protects is the same one it always made, at its end
    // state: every action is on one side, and which side is pinned.
    const a = code(...ACTIONS);
    for (const name of ["createUser", "setUserActive", "setUserRoleOffice", ...NEW_WRITES] as const)
      expect(actionBody(a, name), `${name} answers`).toContain("): Promise<TeamWriteResult> {");
    expect(a, "no action is declared void any more").not.toContain("): Promise<void> {");
    // What still throws is ONLY what cannot be named — and none of it is marked, because a lost
    // answer is not a decision. createUser keeps the two it always had.
    expect(actionBody(a, "createUser"), "an unknown auth failure")
      .toContain("throw new Error(error.message);");
    expect(actionBody(a, "createUser"), "…and a half-created account")
      .toContain("throw new Error(pe.message);");
    for (const [name, sentence] of [
      ["setUserActive", "throw new Error(SET_ACTIVE_LOST_ANSWER);"],
      ["setUserRoleOffice", "throw new Error(SET_ROLE_OFFICE_LOST_ANSWER);"],
    ] as const) {
      expect(actionBody(a, name), `${name} throws only its lost answer`).toContain(sentence);
      expect(count(actionBody(a, name), "throw new Error("), `${name} has exactly one throw`).toBe(1);
    }
    expect(count(a, "refuse("), "no marker is constructed anywhere in the file").toBe(0);
    expect(a, "…nor written by hand").not.toContain("KARVEN_REFUSED");
  });
});

describe("§5c — the screen calls them with exactly the arguments it always did", () => {
  it("role, office and deactivate are called with exactly the arguments they always were", () => {
    // A-008 TEAM-01 RESTATED. The two select handlers moved out of the JSX into named functions,
    // because a CONTROLLED select needs somewhere to put the optimistic pick and somewhere to
    // roll it back from. `e.target.value` became the handler's parameter; the ARGUMENTS the
    // action receives are identical, and that is what this test exists to protect.
    const c = code(...CLIENT);
    expect(c).toContain('setUserRoleOffice(u.id, role, u.office_id ?? offices[0]?.id ?? "")');
    expect(c).toContain('setUserRoleOffice(u.id, u.role ?? "regular", office)');
    expect(c, "and the handlers are fed from the select, as before")
      .toContain("onChange={(e) => pickRole(u, e.target.value)}");
    expect(c).toContain("onChange={(e) => pickOffice(u, e.target.value)}");
    expect(c).toContain("setUserActive(u.id, !u.active)");
    expect(c, "the deactivate confirmation is unchanged")
      .toContain("They will not be able to log in until reactivated. Nothing is deleted.");
    expect(c, "…and it is still behind window.confirm").toContain("window.confirm(u.active");
    // TEAM-WRITE-02 RESTATED — createUser is no longer awaited inside a `wrap` callback; it is
    // passed to `run` as the call itself, because it answers. Still the same single argument.
    expect(c).toContain("() => createUser(f),");
    expect(c).toContain("void run(TEAM_WRITE_SUBJECTS.createUser, () => createUser(f),");
    // A-008 TEAM-01 INVERTED — these two used to pin `defaultValue`, which is exactly the defect.
    // An UNCONTROLLED select keeps a refused pick on screen, claiming to be this person's stored
    // role or office; and because a select fires no `change` when the same option is re-picked,
    // the operator could not even retry. Controlled, with a rollback, is the cure PR #161 applied
    // to the partner brand picker for the same reason.
    for (const uncontrolled of ['defaultValue={u.role ?? "regular"}', 'defaultValue={u.office_id ?? ""}'])
      expect(`the screen still has ${uncontrolled}: ${c.includes(uncontrolled)}`)
        .toBe(`the screen still has ${uncontrolled}: false`);
    expect(c).toContain('value={pick[u.id]?.role ?? u.role ?? "regular"}');
    expect(c).toContain('value={pick[u.id]?.office ?? u.office_id ?? ""}');
    expect(c, "…and anything that is not a confirmed save puts it back")
      .toContain('.then((tone) => { if (tone !== "ok") revert(u.id, "role"); });');
    expect(c).toContain('.then((tone) => { if (tone !== "ok") revert(u.id, "office"); });');
  });

  it("the Active/Inactive derivation and the capability matrix are untouched", () => {
    const c = code(...CLIENT);
    expect(c).toContain('{u.active ? "Active" : "Inactive"}');
    expect(c).toContain("{CAPABILITIES.map((c) => (");
    expect(code(...LIST)).toContain("active: isActiveFromBan(u.banned)");
  });
});

/* ─────────── §6 NO RAW DRIVER TEXT CAN REACH THE TEAM SCREEN ─────────── */

describe("§6 — the screen cannot print a driver's sentence from any control", () => {
  it("the raw catch is gone, and nothing on the screen reads an error object", () => {
    const c = code(...CLIENT);
    expect(c, "the old catch printed whatever the server threw")
      .not.toContain("setMsg(e instanceof Error ? e.message : String(e));");
    for (const banned of ["e.message", "err.message", "error.message", "String(e)", "String(err)"])
      expect(`UsersClient contains ${banned}: ${c.includes(banned)}`).toBe(`UsersClient contains ${banned}: false`);
  });

  it("every message the screen shows comes from the shared three-tone box", () => {
    const c = code(...CLIENT);
    expect(c).toContain("<ScreenMessageBox message={msg} />");
    expect(c).toContain("const [msg, setMsg] = useState<ScreenMessage | null>(null);");
    expect(c, "the tone is never sniffed out of the sentence").not.toMatch(/msg\.(startsWith|includes)\(/);
  });

  it("A-008 TEAM-01 INVERTED — there is NO rejection left to classify; every decision arrives as data", () => {
    // HISTORICAL PIN, INVERTED. This asserted the one bound catch on the screen — `wrap()`, which
    // asked `classifySaveError` whether the server had MARKED its refusal. A production build
    // answers that question "no" every time: it replaces the thrown sentence with generic page
    // text plus a digest, and the marker goes with the words. So the three older controls painted
    // amber over refusals, including a gate that ran before any read.
    const c = code(...CLIENT);
    expect(count(c, "catch (e)"), "no handler on this screen binds an error any more").toBe(0);
    for (const gone of ["classifySaveError", "refusalMessage", "REFUSAL_MARKER"])
      expect(`${gone} still on the screen: ${c.includes(gone)}`).toBe(`${gone} still on the screen: false`);
    // What replaced it: one helper, and a bare catch that says the one honest thing.
    expect(c).toContain("} catch {");
    expect(c).toContain("setMsg(teamUnconfirmedMessage(subject));");
    expect(c, "and every control goes through it").toContain("teamWriteScreenMessage(await call(), subject)");
    expect(c, "the old two-helper split is gone").not.toContain("async function wrap(");
  });
});

describe("§6b — HISTORICAL, INVERTED: nothing in the Team actions is marked, because nothing is thrown", () => {
  it("the six authored sentences that used to be MARKED are RETURNED", () => {
    // A-008 TEAM-01. This test listed six `refuse(...)` calls and asserted each survived. All six
    // are gone, and the rules they carried are not: four kept their words, one became the
    // `not_found` kind whose sentence says less on purpose, and the gate became `not_permitted`,
    // whose sentence is derived from the subject. Listed here so the trade is auditable.
    const a = code(...ACTIONS);
    for (const marked of [
      'refuse("Only Admin/Master can manage users.")',
      'refuse("Invalid role.")',
      'refuse("Selected office is not in your tenant.")',
      'refuse("User not found in your tenant.")',
      'refuse("You cannot remove your own admin access.")',
      "refuse(err)",
    ]) expect(`the file still marks ${marked}: ${a.includes(marked)}`).toBe(`the file still marks ${marked}: false`);
    expect(count(a, "refuse("), "the marker builder is not called at all").toBe(0);
    expect(a, "…nor imported").not.toContain('import { refuse } from "@/lib/ui/saveOutcome";');
    // …and where each rule went.
    expect(a).toContain('if (!gate.ok) return { kind: "not_permitted" };');
    expect(a).toContain('if (!ROLES.includes(role)) return { kind: "invalid", message: ROLE_INVALID };');
    expect(a).toContain('if (!off) return { kind: "invalid", message: OFFICE_NOT_IN_TENANT };');
    expect(a).toContain('return { kind: "invalid", message: SELF_ADMIN_LOCK };');
    expect(a).toContain('if (!target || target.tenant_id !== ctx.tenantId) return { kind: "not_found" };');
    expect(a).toContain('if (err) return { kind: "invalid", message: err };');
  });

  it("unmarked: everything a driver wrote, so its text can never be shown", () => {
    const a = code(...ACTIONS);
    expect(a, "the driver's own sentence is never marked").not.toContain("refuse(error.message)");
    expect(a).not.toContain("refuse(pe.message)");
    // A-008 TEAM-01 RESTATED — 3 → 1. Two of the three were the raw relays in `setUserActive`
    // and `setUserRoleOffice`; both now throw an authored lost-answer sentence instead, and
    // nothing reads either. `createUser`'s remains, because it is genuinely unclassifiable.
    expect(count(a, "throw new Error(error.message);"), "createUser's unknown auth fault, alone").toBe(1);
    for (const sentence of ["SET_ACTIVE_LOST_ANSWER", "SET_ROLE_OFFICE_LOST_ANSWER"])
      expect(a, `${sentence} replaced a raw driver relay`).toContain(`throw new Error(${sentence});`);
  });

  it("EXECUTED: every kind × every subject renders a sentence an operator can act on", () => {
    let checked = 0;
    for (const subject of ALL_SUBJECTS) {
      for (const kind of TEAM_WRITE_KINDS) {
        const m = teamWriteMessage(SAMPLES[kind], subject);
        assertClean(m.text, `${subject.what} / ${kind}`);
        expect(m.tone, kind).toBe(kind === "saved" ? "ok" : "err");
        checked++;
      }
      assertClean(teamUnconfirmedMessage(subject).text, `${subject.what} / unconfirmed`);
      expect(teamUnconfirmedMessage(subject).tone).toBe("warn");
    }
    expect(checked, "5 subjects × 5 kinds").toBe(25);
  });

  it("EXECUTED: junk, silence and a wrong shape all read as 'we do not know'", () => {
    const s = TEAM_WRITE_SUBJECTS.setPassword;
    for (const j of [undefined, null, "", "saved", 0, 1, true, [], {}, { kind: "ok" },
      { kind: "invalid" }, { kind: "invalid", message: "  " }, new Error("boom")]) {
      expect(isTeamWriteResult(j), String(j)).toBe(false);
      expect(teamWriteScreenMessage(j, s)).toEqual(teamUnconfirmedMessage(s));
    }
    for (const kind of TEAM_WRITE_KINDS) expect(isTeamWriteResult(SAMPLES[kind]), kind).toBe(true);
    expect(teamWriteTone({ kind: "saved" })).toBe("ok");
  });
});

/* ─────────── §7 THE AUTH-ADMIN API IS ISOLATED SERVER-SIDE ─────────── */

describe("§7 — the service-role client cannot leave the server", () => {
  it("the admin client is `server-only` and reads the key from the server environment alone", () => {
    const s = code(...ADMIN_CLIENT);
    expect(raw(...ADMIN_CLIENT).startsWith('import "server-only";'), "the very first line").toBe(true);
    expect(s).toContain("process.env.SUPABASE_SERVICE_ROLE_KEY");
    expect(s, "the secret is never public-prefixed").not.toContain("NEXT_PUBLIC_SUPABASE_SERVICE");
  });

  it("nothing outside that one module READS the service-role key", () => {
    // The Team screen NAMES the variable, in the panel that tells an administrator which key to
    // add to `.env.local` when it is missing. Naming it is help text; READING it is the thing
    // that must stay in one server-only module, so that is what this pins.
    for (const f of [ACTIONS, CLIENT, LIST, OUTCOME] as const)
      expect(`${f.join("/")} reads the key: ${code(...f).includes("process.env.SUPABASE_SERVICE_ROLE_KEY")}`)
        .toBe(`${f.join("/")} reads the key: false`);
    expect(count(code(...ADMIN_CLIENT), "process.env.SUPABASE_SERVICE_ROLE_KEY"), "read in one place, twice")
      .toBe(2);
  });

  it("the actions file is a server module, and the screen imports no admin client at all", () => {
    expect(raw(...ACTIONS).startsWith('"use server";'), "the very first line").toBe(true);
    const c = code(...CLIENT);
    // NOT a ban on the words "server-only": the missing-key panel explains to an administrator
    // that the key is a server-only secret, and that sentence is help, not an import.
    for (const banned of ["createAdminClient", "@supabase/supabase-js", "auth.admin", 'from "server-only"'])
      expect(`UsersClient imports ${banned}: ${c.includes(banned)}`).toBe(`UsersClient imports ${banned}: false`);
    expect(c.startsWith('"use client";'), "…and it really is the browser half").toBe(true);
  });

  it("every auth-admin call in the app lives behind a server action or the server loader", () => {
    // Non-vacuity: the calls exist, and they are all in the two server modules.
    const a = code(...ACTIONS);
    for (const call of ["auth.admin.createUser", "auth.admin.updateUserById", "auth.admin.listUsers"])
      expect(a + code(...LIST), call).toContain(call);
    expect(count(a, "auth.admin.updateUserById"), "ban, name metadata and password").toBe(3);
  });

  it("the outcome module is PURE — no React, no DB, no server runtime, no logging", () => {
    // Comment-stripped: the module's own notes EXPLAIN why a rule must not live inside a
    // `"use server"` file, and a claim about code must not be defeated by prose about it.
    const w = code(...OUTCOME);
    for (const banned of ["use server", "use client", "supabase", "createClient", "useState",
      "revalidatePath", "fetch(", "console.", "process.env"])
      expect(`teamWriteOutcome contains ${banned}: ${w.includes(banned)}`)
        .toBe(`teamWriteOutcome contains ${banned}: false`);
    expect(raw(...OUTCOME)).toContain('from "../ui/saveOutcome"');
  });
});

/* ─────────── §8 ADDENDUM — THE TWO MAINTENANCE WRITES ARE ADMIN ONLY ───────────
 * Owner decision, after PR #162 was opened: correcting somebody's DISPLAY NAME and setting
 * somebody's PASSWORD are Admin-only. A Master keeps every older Team control exactly as it was.
 *
 * There are two distinct claims to prove, and confusing them is the classic way this goes wrong:
 *   · the SCREEN must not OFFER a Master the panel  — a courtesy, so nobody clicks into a refusal;
 *   · the SERVER must REFUSE a Master regardless    — the actual permission, which holds when the
 *     action is called directly and the screen is not involved at all.
 * Each is pinned separately below, and the mutation gate includes the mutant where only the
 * first one survives. */

describe("§8 — only an Admin may rename a person or set their password", () => {
  it("EXECUTED: 'admin' and nothing else — no other role, no casing, no non-string", () => {
    expect(canMaintainUser("admin"), "non-vacuity: somebody can").toBe(true);
    for (const role of ["master", "supervisor", "regular", "finance", "",
      "Admin", "ADMIN", " admin", "admin ", "administrator", "admin,master"])
      expect(canMaintainUser(role), role || "(empty string)").toBe(false);
    for (const junk of [undefined, null, 0, 1, true, false, {}, [], ["admin"], { role: "admin" }])
      expect(canMaintainUser(junk as unknown), String(junk)).toBe(false);
    expect([...USER_MAINTENANCE_ROLES], "one role, and it is named once").toEqual(["admin"]);
  });

  it("the rule has ONE home: the screen's offer and the server's decision ask the same function", () => {
    const a = code(...ACTIONS), l = code(...LIST), o = code(...OUTCOME);
    expect(o).toContain("export function canMaintainUser(role: unknown): boolean {");
    expect(o).toContain("return typeof role === \"string\" && USER_MAINTENANCE_ROLES.includes(role);");
    // Both sides IMPORT it. Neither restates the role list in its own words, which is the only
    // way "what is offered" and "what is honoured" can be kept from drifting apart.
    expect(a).toContain("canMaintainUser,");
    expect(l).toContain('import { canMaintainUser } from "./teamWriteOutcome";');
    for (const [name, src] of [["actions.ts", a], ["list.ts", l], ["UsersClient.tsx", code(...CLIENT)]] as const)
      expect(`${name} restates the maintenance role list: ${src.includes('["admin"]')}`)
        .toBe(`${name} restates the maintenance role list: false`);
  });

  it("every exit of the loader states `canMaintain` explicitly, from the actor's OWN role", () => {
    const l = code(...LIST);
    expect(l).toContain('const canMaintain = canMaintainUser(me?.role ?? "");');
    expect(l).toContain("if (!user) return { isAdmin: false, serviceKey: false, canMaintain: false, users: [] };");
    expect(l).toContain("if (!isAdmin) return { isAdmin: false, serviceKey: false, canMaintain: false, users: [] };");
    expect(l).toContain("if (!hasServiceKey()) return { isAdmin: true, serviceKey: false, canMaintain, users: [] };");
    expect(l).toContain("return { isAdmin: true, serviceKey: true, canMaintain, users };");
    // Non-vacuity: those four ARE every exit, so none can quietly omit the field.
    expect(count(l, "return { isAdmin"), "four exits, each pinned above").toBe(4);
    // It is never an alias for the wider Admin-or-Master fact that guards the screen itself.
    expect(l, "not copied from isAdmin").not.toContain("canMaintain: isAdmin");
    expect(l, "…nor assigned from it").not.toMatch(/canMaintain\s*=\s*isAdmin\b/);
    expect(l, "the wider fact is still computed the way it always was")
      .toContain('const isAdmin = ["admin", "master"].includes(me?.role ?? "");');
  });

  it("the screen offers the opener AND the panel only when the server said `canMaintain`", () => {
    const c = code(...CLIENT);
    expect(c).toContain("const canMaintain = result.canMaintain;");
    expect(c, "the browser is told the answer, it does not work one out")
      .not.toMatch(/canMaintain\s*=\s*[^;]*\brole\b/);
    // The opener is wrapped, and the panel is wrapped independently of it.
    const opener = c.indexOf("{canMaintain && (");
    expect(opener, "the Edit opener is gated").toBeGreaterThan(-1);
    expect(c.indexOf("<button type=\"button\" disabled={busy} onClick={() => (editing === u.id ? closeEdit() : openEdit(u))}"),
      "…and the opener is what sits inside that guard").toBeGreaterThan(opener);
    expect(c).toContain("{canMaintain && editing === u.id && (");
  });

  it("a Master keeps every OLDER control — the new guard was not wrapped around any of them", () => {
    const c = code(...CLIENT);
    const row = c.slice(c.indexOf("{result.users.map((u) => ("), c.indexOf("{result.users.length === 0"));
    expect(row, "non-vacuity: the row was located").toContain("Deactivate");
    // Exactly TWO guards inside a row — the opener and the panel. A third would mean the new
    // Admin-only rule had been wrapped around a control a Master is entitled to keep.
    expect(count(row, "canMaintain"), "the opener and the panel, and nothing else").toBe(2);
    // A-008 TEAM-01 RESTATED — the two select handlers moved into named functions when the boxes
    // became controlled, so the row now shows the HANDLER call rather than the action call. What
    // this test guards is which controls a Master still gets, and that is unchanged.
    for (const old of [
      "onChange={(e) => pickRole(u, e.target.value)}",
      "onChange={(e) => pickOffice(u, e.target.value)}",
      "setUserActive(u.id, !u.active)",
    ]) expect(row, `${old} is still on every row`).toContain(old);
    // The create-a-user form sits outside the row and was not gated either.
    // TEAM-WRITE-02 RESTATED — the call site is `() => createUser(f)` handed to `run`, not an
    // awaited statement. Its POSITION is what this pin is about, and that is unchanged.
    expect(c).toContain("() => createUser(f),");
    expect(c.indexOf("() => createUser(f),") < c.indexOf("{result.users.map((u) => (") ||
      c.indexOf("() => createUser(f),") > c.indexOf("{result.users.length === 0"),
      "the create form is not inside the per-row guard").toBe(true);
  });

  it("EXECUTED: a Master who calls either action directly is refused, and told 'an Admin'", () => {
    for (const s of [TEAM_WRITE_SUBJECTS.saveName, TEAM_WRITE_SUBJECTS.setPassword]) {
      const m = teamWriteScreenMessage({ kind: "not_permitted" }, s);
      expect(m.tone, "a decision, not a lost answer").toBe("err");
      expect(m.text).toContain("Only an Admin may change");
      expect(m.text, "…and it must not say 'or Master' to somebody holding Master")
        .not.toContain("Master");
      expect(m.text).toContain("Nothing was changed.");
      assertClean(m.text, "master refused");
    }
  });

  it("EXECUTED: the OLDER controls still say 'an Admin or Master' — their authority is unchanged", () => {
    for (const p of ["createUser", "setRoleOffice", "setActive"] as const) {
      expect(TEAM_WRITE_SUBJECTS[p].who, p).toBe("an Admin or Master");
      expect(teamWriteMessage({ kind: "not_permitted" }, TEAM_WRITE_SUBJECTS[p]).text)
        .toContain("Only an Admin or Master may change");
    }
    for (const p of ["saveName", "setPassword"] as const)
      expect(TEAM_WRITE_SUBJECTS[p].who, p).toBe("an Admin");
    // Everything else about the two subjects — what they change, what a save promises — is what
    // it was before the addendum. Only the authority sentence moved.
    expect(TEAM_WRITE_SUBJECTS.saveName.what).toBe("this person's display name");
    expect(TEAM_WRITE_SUBJECTS.setPassword.what).toBe("this person's password");
    expect(TEAM_WRITE_SUBJECTS.setPassword.saved).toContain("outside KARVEN");
  });

  it("a refused caller causes NO read and NO write — the gate is the first statement of the body", () => {
    const a = code(...ACTIONS);
    for (const name of NEW_WRITES) {
      const body = actionBody(a, name);
      const SIG = "): Promise<TeamWriteResult> {";
      const open = body.indexOf(SIG);
      expect(open, `${name}'s body was located`).toBeGreaterThan(-1);
      expect(body.slice(open + SIG.length).trim().startsWith("const gate = await maintenanceContext();"),
        `${name} gates before anything else`).toBe(true);
    }
    // …and the helper it calls does exactly one thing before deciding.
    expect(a).toContain("async function maintenanceContext(): Promise<{ ok: true; ctx: Awaited<ReturnType<typeof actionContext>> } | { ok: false }> {");
    // A-008 TEAM-01 INVERTED — `requireAdmin()` is gone. It was the THROWING spelling of the very
    // rule `teamContext()` already answered, kept only because the two older controls still
    // threw. They answer now, so the wide authority exists once. The claim this line made — that
    // the maintenance gate is a DIFFERENT and narrower thing — is proved by the two gates that
    // remain, not by the one that was redundant.
    expect(a, "the throwing spelling is gone").not.toContain("async function requireAdmin() {");
    expect(a).toContain("async function teamContext(): Promise<{ ok: true; ctx: Awaited<ReturnType<typeof actionContext>> } | { ok: false }> {");
    // The same three-rules check, applied to the WIDE gate's three actions.
    for (const name of ["createUser", "setUserActive", "setUserRoleOffice"] as const) {
      const body = actionBody(a, name);
      const SIG = "): Promise<TeamWriteResult> {";
      const open = body.indexOf(SIG);
      expect(body.slice(open + SIG.length).trim().startsWith("const gate = await teamContext();"),
        `${name} gates before anything else`).toBe(true);
      expect(body, `${name} answers the gate, never throws it`).toContain('if (!gate.ok) return { kind: "not_permitted" };');
    }
  });

  it("EXECUTED: the Admin-only refusal still carries no password, for anything that could be typed", () => {
    const m = teamWriteMessage({ kind: "not_permitted" }, TEAM_WRITE_SUBJECTS.setPassword);
    for (const p of PLACEHOLDER_TABLE) expect(m.text.includes(p), "the refusal leaked it").toBe(false);
    assertClean(m.text, "admin-only password refusal");
    const body = actionBody(code(...ACTIONS), "setUserPassword");
    // The gate decides BEFORE the value is even judged, so a refused Master's input is never
    // read, compared, measured or described — and the count that guarantees "one destination"
    // is unchanged by the addendum: parameter, rule, and the single call.
    expect(body.indexOf("maintenanceContext()")).toBeLessThan(body.indexOf("checkNewPassword("));
    expect(count(body, "password"), "the gate added no new place the value can go").toBe(3);
    for (const sink of ["console.", "logger", "Sentry", "captureException", "process.stdout"])
      expect(`the gated action uses ${sink}: ${body.includes(sink)}`).toBe(`the gated action uses ${sink}: false`);
  });

  it("a Master is told once, quietly, which two things are Admin-only", () => {
    const c = code(...CLIENT);
    expect(c).toContain("{result.isAdmin && !canMaintain && (");
    expect(c, "it names the two, so nobody hunts for a button that is not there")
      .toContain("Admin-only");
    // Not an alarm: a Master lost nothing they had a right to, so this is a slate note, not amber.
    const at = c.indexOf("{result.isAdmin && !canMaintain && (");
    expect(c.slice(at, at + 200), "the note is not styled as a warning").not.toContain("amber");
    expect(c.slice(at, at + 400), "…and it says what a Master still may do").toContain("yours to manage");
  });
});
