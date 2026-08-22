// TEAM-PASS-02 — Create-user password entry converged onto the Reset-password rules.
//
// THE ASYMMETRY THIS CLOSES. After PR #162 and PR #163 the same screen had two ways of taking a
// password an Admin invents for somebody else: the reset panel asked for it twice and demanded
// eight characters; the create form asked once and accepted six. Nothing justified the
// difference — a credential handed to a colleague is the same kind of thing whether the account
// is new or existing — and the masking added by PR #163 made the single box actively worse,
// because an Admin could no longer read back what they had typed.
//
// WHAT THIS FILE PROVES:
//   §1 the create form has TWO masked password boxes, both asking for a new password
//   §2 ONE rule, imported by both sides and by both credential paths — no duplicated arithmetic
//   §3 the screen refuses BEFORE it calls, and refusing clears nothing
//   §4 a confirmed create still creates exactly as before, and only then empties the form
//   §5 the value is never rendered, echoed, logged or carried
//   §6 both permission boundaries are exactly where PR #162 left them
//
// Rules live in a pure module and are EXECUTED here. The screen is a client component (hooks),
// so it is pinned as SOURCE. Imports are relative: `@/` does not resolve under vitest.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  TEAM_WRITE_SUBJECTS, PASSWORD_MIN_LEN, PASSWORD_REQUIRED, PASSWORD_MISMATCH,
  PASSWORD_TOO_SHORT, TEAM_INVALID_MESSAGES, checkNewPassword, canMaintainUser,
} from "../../lib/users/teamWriteOutcome";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
const raw = (...p: string[]): string => readFileSync(join(SRC, ...p), "utf8").replace(/\r\n/g, "\n");
/** Comment-stripped: a claim about shipped code must never be satisfied by prose about it. */
const strip = (s: string): string =>
  s.replace(/(^|[\s;{(=,])\/\/[^\n]*|\/\*[\s\S]*?\*\/|\{\/\*[\s\S]*?\*\/\}/gm, (m, lead) => (lead ?? ""));
const code = (...p: string[]): string => strip(raw(...p));
const count = (h: string, n: string): number => h.split(n).length - 1;

const CLIENT = ["app", "users", "UsersClient.tsx"] as const;
const ACTIONS = ["app", "users", "actions.ts"] as const;
const OUTCOME = ["lib", "users", "teamWriteOutcome.ts"] as const;

/** The four password boxes on this screen, each identified by the STATE it is bound to. */
const CREATE_PW = "value={f.password}";
const CREATE_CONFIRM = "value={f.confirm}";
const RESET_A = "value={pw.a}";
const RESET_B = "value={pw.b}";

/** Every `name="value"` this tag declares, in source order.
 *
 *  This exists because `tag.includes('type="password"')` is NOT the claim we want, and a mutant
 *  proved it: JSX lets a tag carry the same prop twice and the LAST one wins at runtime, so
 *  `<input type="password" … type="text" …>` renders a plain visible text box while still
 *  containing the string `type="password"`. Reading the declarations as a LIST lets the test say
 *  what it actually means — declared exactly once, and that once is `password`. */
const attrs = (tag: string, name: string): string[] =>
  [...tag.matchAll(new RegExp(`\\b${name}="([^"]*)"`, "g"))].map((m) => m[1]);

/** Both password attributes of one input, asserted as declarations rather than as substrings. */
const expectMasked = (tag: string, why: string): void => {
  expect(attrs(tag, "type"), `${why}: type is declared exactly once, as password`).toEqual(["password"]);
  expect(attrs(tag, "autoComplete"), `${why}: autoComplete is declared exactly once, as new-password`)
    .toEqual(["new-password"]);
};

const inputFor = (src: string, binding: string): string => {
  const at = src.indexOf(binding);
  expect(at, `the input bound to ${binding} exists`).toBeGreaterThan(-1);
  const open = src.lastIndexOf("<input", at);
  expect(open, `…and it really is an <input> (${binding})`).toBeGreaterThan(-1);
  const close = src.indexOf(">", at);
  return src.slice(open, close + 1);
};

/** Obvious non-credentials, named so nobody can mistake one for a real password. */
const P_OK = "placeholder-aaaa";
const P_OTHER = "placeholder-bbbb";
const P_SHORT = "short12";
const TABLE: readonly string[] = [P_OK, P_OTHER, P_SHORT, "x", "12345678", "placeholder ß ø"];

/* ─────────── §1 TWO MASKED BOXES ON THE CREATE FORM ─────────── */

describe("§1 — the create form asks for the password twice", () => {
  it("there is a Repeat password box, and it is bound to its own state", () => {
    const c = code(...CLIENT);
    expect(c, "the label an operator reads").toContain("Repeat password");
    expect(c).toContain('const [f, setF] = useState({ email: "", password: "", confirm: "", fullName: "", role: "regular", officeId: offices[0]?.id ?? "" });');
    expect(c).toContain("onChange={(e) => setF({ ...f, confirm: e.target.value })}");
    // The two boxes are DIFFERENT state. A repeat box that mirrors the first proves nothing.
    expect(inputFor(c, CREATE_CONFIRM), "the repeat box does not read the first box")
      .not.toContain("f.password");
    expect(inputFor(c, CREATE_PW), "…and the first does not read the repeat").not.toContain("f.confirm");
  });

  it("both create boxes are masked and ask for a NEW password", () => {
    const c = code(...CLIENT);
    for (const binding of [CREATE_PW, CREATE_CONFIRM]) {
      const tag = inputFor(c, binding);
      expectMasked(tag, binding);
      // Non-vacuity for the helper itself: it must reject a tag that merely CONTAINS the string.
      expect(attrs(tag + ' type="text"', "type"), "the helper reads declarations, not substrings")
        .toEqual(["password", "text"]);
    }
  });

  it("all FOUR password boxes on the screen are masked — the create pair and the reset pair", () => {
    const c = code(...CLIENT);
    const inputs = c.split("<input").slice(1).map((s) => "<input" + s.slice(0, s.indexOf(">") + 1));
    const pwish = inputs.filter((t) => /value=\{(f\.password|f\.confirm|pw\.[ab])\}/.test(t));
    expect(pwish.length, "non-vacuity: four bindings name a password").toBe(4);
    for (const t of pwish) expectMasked(t, t.slice(0, 80));
    // Named individually too, so a failure says WHICH box regressed.
    for (const binding of [CREATE_PW, CREATE_CONFIRM, RESET_A, RESET_B])
      expectMasked(inputFor(c, binding), binding);
    // The non-credential siblings stay readable — masking them would be cargo cult.
    for (const plain of ["value={f.email}", "value={f.fullName}"])
      expect(inputFor(c, plain), `${plain} must stay readable`).not.toContain('type="password"');
  });

  it("the screen states the rule, and states it from the shared constant", () => {
    const c = code(...CLIENT);
    expect(c).toContain("At least {PASSWORD_MIN_LEN} characters, typed twice.");
    expect(c, "the helper text cannot drift from the code").not.toContain("At least 8 characters");
    expect(c).toContain("give it to them outside KARVEN");
  });
});

/* ─────────── §2 ONE RULE, ASKED BY EVERYTHING ─────────── */

describe("§2 — the create path does not restate the reset path's arithmetic", () => {
  it("EXECUTED: the shared rule is what both paths mean by 'a good password'", () => {
    expect(PASSWORD_MIN_LEN, "the converged floor").toBe(8);
    expect(checkNewPassword(P_OK, P_OK)).toEqual({ ok: true });
    expect(checkNewPassword("12345678", "12345678"), "exactly at the floor").toEqual({ ok: true });
    expect(checkNewPassword("1234567", "1234567"), "one below").toEqual({ ok: false, message: PASSWORD_TOO_SHORT });
    expect(checkNewPassword(P_OK, P_OTHER)).toEqual({ ok: false, message: PASSWORD_MISMATCH });
    expect(checkNewPassword(P_OK, "")).toEqual({ ok: false, message: PASSWORD_REQUIRED });
    expect(checkNewPassword("", P_OK)).toEqual({ ok: false, message: PASSWORD_REQUIRED });
    expect(checkNewPassword("", "")).toEqual({ ok: false, message: PASSWORD_REQUIRED });
    expect(checkNewPassword(P_SHORT, P_SHORT)).toEqual({ ok: false, message: PASSWORD_TOO_SHORT });
    // Order: missing, then mismatch, then length. An Admin who filled one box is told to fill
    // both, not that the two "do not match" — which would be true but useless.
    // Asserted as the WHOLE verdict, not `.message` off the union — the `ok: true` arm has no
    // such field, so reading it is a type error (PR #162 MINOR-1), and pinning the whole answer
    // is the stronger claim anyway: these must be refusals, not just refusal-shaped wording.
    expect(checkNewPassword(P_SHORT, "")).toEqual({ ok: false, message: PASSWORD_REQUIRED });
    expect(checkNewPassword("short1", "short2")).toEqual({ ok: false, message: PASSWORD_MISMATCH });
  });

  it("both the screen and the action ask that ONE function — neither reimplements it", () => {
    const c = code(...CLIENT), a = code(...ACTIONS), o = code(...OUTCOME);
    expect(o).toContain("export function checkNewPassword(");
    expect(c).toContain("const checked = checkNewPassword(f.password, f.confirm);");
    expect(a).toContain("const checked = checkNewPassword(input.password, input.confirm);");
    // Two CALL sites in the action file now — createUser and setUserPassword — plus the bare
    // name on the import line, which carries no paren and so is not counted here.
    expect(count(a, "checkNewPassword("), "the two credential paths").toBe(2);
    expect(a, "…and it is imported, not redefined").toContain("checkNewPassword, canMaintainUser,");
    // Neither side hard-codes a length or a comparison of its own.
    for (const [name, src] of [["UsersClient.tsx", c], ["actions.ts", a]] as const) {
      expect(`${name} hard-codes a floor: ${/length\s*[<>]=?\s*\d/.test(src)}`)
        .toBe(`${name} hard-codes a floor: false`);
      expect(`${name} restates the length sentence: ${src.includes("at least 8 characters")}`)
        .toBe(`${name} restates the length sentence: false`);
    }
    expect(a, "no private mismatch comparison in the action")
      .not.toMatch(/input\.password\s*!==\s*input\.confirm/);
  });

  it("TEAM-WRITE-02 RESTATED — the action RETURNS the shared rule's sentence, never writes one", () => {
    const a = code(...ACTIONS);
    // This said the refusal was MARKED, because it was thrown and a thrown sentence needs a
    // marker to be told from a lost answer. It is returned now, which needs no marker and, unlike
    // a throw, actually survives a production build (A-008). Same sentence, better route.
    expect(a).toContain('if (!checked.ok) return { kind: "invalid", message: checked.message };');
    expect(a, "the marked throw is gone").not.toContain("throw new Error(refuse(checked.message));");
    // Whatever it relays is one of the authored sentences — never a driver's.
    expect(TEAM_INVALID_MESSAGES).toContain(PASSWORD_REQUIRED);
    expect(TEAM_INVALID_MESSAGES).toContain(PASSWORD_MISMATCH);
    expect(TEAM_INVALID_MESSAGES).toContain(PASSWORD_TOO_SHORT);
    for (const m of [PASSWORD_REQUIRED, PASSWORD_MISMATCH, PASSWORD_TOO_SHORT])
      for (const bad of ["digest", "PGRST", "GoTrue", "AuthApiError", "row-level security", "42501"])
        expect(`"${m}" contains ${bad}: ${m.toLowerCase().includes(bad.toLowerCase())}`)
          .toBe(`"${m}" contains ${bad}: false`);
    expect(PASSWORD_MISMATCH, "it says what is wrong, in words").toContain("do not match");
    expect(PASSWORD_TOO_SHORT).toContain("8");
  });
});

/* ─────────── §3 REFUSED BEFORE THE CALL, AND NOTHING IS CLEARED ─────────── */

/** The shipped handler's own control flow, executed: judge first, return early, call only if ok. */
function createLike(password: string, confirm: string): {
  called: boolean; cleared: boolean; tone: string; text: string;
} {
  let called = false, cleared = false;
  const checked = checkNewPassword(password, confirm);
  if (!checked.ok) return { called, cleared, tone: "err", text: checked.message };
  called = true;                       // wrap(... async () => { await createUser(f); ... })
  cleared = true;                      // …the clear that lives AFTER the await
  return { called, cleared, tone: "ok", text: TEAM_WRITE_SUBJECTS.createUser.saved };
}

describe("§3 — a bad pair is refused locally, and costs the Admin nothing", () => {
  it("the handler judges BEFORE it calls, and returns early", () => {
    const c = code(...CLIENT);
    const at = c.indexOf("const create = () => {");
    expect(at, "the handler was located").toBeGreaterThan(-1);
    const body = c.slice(at, c.indexOf("const openEdit"));
    const judge = body.indexOf("const checked = checkNewPassword(f.password, f.confirm);");
    const guard = body.indexOf('if (!checked.ok) { setMsg({ text: checked.message, tone: "err" }); return; }');
    // TEAM-WRITE-02 RESTATED — `wrap` became `run` when createUser began answering.
    const call = body.indexOf("void run(TEAM_WRITE_SUBJECTS.createUser, () => createUser(f),");
    expect(judge, "it judges").toBeGreaterThan(-1);
    expect(guard, "it guards").toBeGreaterThan(judge);
    expect(call, "…and only then does it call").toBeGreaterThan(guard);
    // The guard RETURNS. Without the return, the call would happen anyway.
    expect(body, "the guard returns").toContain('tone: "err" }); return; }');
    // Nothing is cleared on that path — no setF between the guard and the return.
    expect(body.slice(guard, call), "the refusal path clears nothing").not.toContain("setF(");
  });

  it("EXECUTED: mismatch, short and missing-repeat are each refused with no call and no clear", () => {
    for (const [a, b, expected, why] of [
      [P_OK, P_OTHER, PASSWORD_MISMATCH, "mismatch"],
      [P_SHORT, P_SHORT, PASSWORD_TOO_SHORT, "too short"],
      [P_OK, "", PASSWORD_REQUIRED, "missing repeat"],
      ["", P_OK, PASSWORD_REQUIRED, "missing first"],
      ["", "", PASSWORD_REQUIRED, "both missing"],
    ] as const) {
      const r = createLike(a, b);
      expect(r.called, `${why} still called the server`).toBe(false);
      expect(r.cleared, `${why} wiped what the Admin typed`).toBe(false);
      expect(r.tone, why).toBe("err");
      expect(r.text, why).toBe(expected);
    }
  });
});

/* ─────────── §4 A CONFIRMED CREATE IS WHAT IT ALWAYS WAS ─────────── */

describe("§4 — a good pair creates the user exactly as before, then empties the form", () => {
  it("EXECUTED: a valid pair calls, and only a call that resolved clears", () => {
    const ok = createLike(P_OK, P_OK);
    expect(ok.called, "non-vacuity: a good pair does reach the server").toBe(true);
    expect(ok.cleared).toBe(true);
    expect(ok.tone).toBe("ok");
    expect(ok.text).toBe("User created.");
  });

  it("the call passes the whole form, unchanged, and the clear sits AFTER the await", () => {
    const c = code(...CLIENT);
    // TEAM-WRITE-02 RESTATED — the call is no longer awaited inside a callback; it IS the
    // callback `run` awaits, and the clear is the `after` beside it. The guarantee this pin
    // protects is stronger than before: it was statement order, and it is now the wrapper's
    // own rule that `after` runs only when the tone is ok.
    expect(c, "the same action, the same single argument").toContain("() => createUser(f),");
    expect(c).toContain('void run(TEAM_WRITE_SUBJECTS.createUser, () => createUser(f),\n      () => setF({ email: "", password: "", confirm: "", fullName: "", role: "regular", officeId: offices[0]?.id ?? "" }));');
    expect(c).toContain('if (shown.tone === "ok") { after?.(); router.refresh(); }');
    // The non-password fields are untouched by this slice.
    for (const field of ["value={f.email}", "value={f.fullName}", "value={f.role}", "value={f.officeId}"])
      expect(c, `${field} unchanged`).toContain(field);
    expect(c).toContain("disabled={busy || !f.email || !f.password}");
  });

  it("the server still creates the account the same way, with the validated password", () => {
    const a = code(...ACTIONS);
    expect(a).toContain("export interface CreateUserInput { email: string; password: string; confirm: string; fullName?: string; role: string; officeId: string }");
    // TEAM-WRITE-02 RESTATED — same checks, same order, same creation call; each refusal is now
    // RETURNED as an authored outcome instead of thrown as a marked sentence that a production
    // build would have replaced with a digest before anybody read it.
    expect(a).toContain("export async function createUser(input: CreateUserInput): Promise<TeamWriteResult> {");
    expect(a).toContain("email: input.email.trim(), password: input.password, email_confirm: true,");
    expect(a).toContain('if (!input.email?.trim()) return { kind: "invalid", message: EMAIL_REQUIRED };');
    expect(a).toContain('if (!ROLES.includes(input.role)) return { kind: "invalid", message: ROLE_INVALID };');
    expect(a).toContain('if (!off) return { kind: "invalid", message: OFFICE_NOT_IN_TENANT };');
    expect(a).toContain('revalidatePath("/users");');
    // The password written is the one that was checked — never the repeat, never a default.
    expect(a, "the repeat is a check, not a credential").not.toContain("password: input.confirm");
  });

  it("the server checks the pair BEFORE it touches any client, office or auth API", () => {
    const a = code(...ACTIONS);
    const at = a.indexOf("export async function createUser(");
    const body = a.slice(at, a.indexOf("\nexport ", at + 10));
    const check = body.indexOf("const checked = checkNewPassword(input.password, input.confirm);");
    expect(check, "non-vacuity: the check is in this body").toBeGreaterThan(-1);
    for (const io of ["createAdminClient()", "auth.admin.createUser", ".from(", "revalidatePath"]) {
      const io_at = body.indexOf(io);
      if (io_at > -1) expect(io_at, `${io} happens before the password is judged`).toBeGreaterThan(check);
    }
    // …and the permission gate still comes before even that.
    expect(body.indexOf("await requireAdmin()"), "the gate is still first").toBeLessThan(check);
  });
});

/* ─────────── §5 THE VALUE GOES NOWHERE ─────────── */

describe("§5 — neither create box's value is rendered, echoed, logged or carried", () => {
  it("EXECUTED: no verdict or message can contain what was typed, for any pair in the table", () => {
    let checked = 0;
    for (const a of TABLE) for (const b of TABLE) {
      const verdict = checkNewPassword(a, b);
      const serialized = JSON.stringify(verdict);
      expect(serialized.includes(a), `verdict leaked "${a.slice(0, 4)}…"`).toBe(false);
      expect(serialized.includes(b), `verdict leaked "${b.slice(0, 4)}…"`).toBe(false);
      if (!verdict.ok) expect(TEAM_INVALID_MESSAGES, "…and it is an authored sentence").toContain(verdict.message);
      checked++;
    }
    expect(checked, "the whole table, squared").toBe(TABLE.length ** 2);
    // The success sentence names no value either.
    for (const p of TABLE) expect(TEAM_WRITE_SUBJECTS.createUser.saved.includes(p)).toBe(false);
  });

  it("each create box's state is read only where it must be", () => {
    const c = code(...CLIENT);
    // password: the masked binding, the disabled test, and the rule.
    expect(count(c, "f.password"), "binding, disabled test, rule").toBe(3);
    // confirm: the masked binding and the rule. It is not part of the disabled test on purpose —
    // an empty repeat must produce the AUTHORED sentence, not a silently dead button.
    expect(count(c, "f.confirm"), "binding and rule").toBe(2);
    for (const leak of [">{f.password", ">{f.confirm", "{f.confirm}<", "setMsg({ text: f.",
      "title={f.password", "title={f.confirm", "aria-label={f.password", "aria-label={f.confirm",
      "placeholder={f.password", "JSON.stringify(f", "console.log(f", "?password=", "alert(f."])
      expect(`the screen renders ${leak}: ${c.includes(leak)}`).toBe(`the screen renders ${leak}: false`);
  });

  it("nothing in the action file logs, and the action returns no value at all", () => {
    const a = code(...ACTIONS);
    for (const sink of ["console.", "logger", "Sentry", "captureException", "process.stdout"])
      expect(`actions.ts uses ${sink}: ${a.includes(sink)}`).toBe(`actions.ts uses ${sink}: false`);
    const at = a.indexOf("export async function createUser(");
    const body = a.slice(at, a.indexOf("\nexport ", at + 10));
    // TEAM-WRITE-02 RESTATED — it answers with a TeamWriteResult now, not with nothing. That
    // union has no field that could carry a credential (pinned in the TEAM-UX-01 file), so the
    // guarantee is the same one, held by the type instead of by the absence of a return.
    expect(body, "it answers with a bare outcome").toContain("Promise<TeamWriteResult>");
    for (const r of body.match(/return \{[^}]*\}/g) ?? []) {
      expect(r.includes("password"), `a return carries the value: ${r}`).toBe(false);
      expect(r.includes("confirm"), `a return carries the repeat: ${r}`).toBe(false);
    }
    expect(body, "the driver's own text is never marked").not.toContain("refuse(error.message)");
    // The value appears only where it is judged and where it is stored.
    expect(count(body, "input.password"), "the rule and the createUser call").toBe(2);
    expect(count(body, "input.confirm"), "the rule alone").toBe(1);
  });
});

/* ─────────── §6 BOTH PERMISSION BOUNDARIES ARE UNMOVED ─────────── */

describe("§6 — this slice changed a rule, not a permission", () => {
  it("a Master can still create users — creation is still Admin OR Master", () => {
    const a = code(...ACTIONS), c = code(...CLIENT);
    // TEAM-WRITE-02 RESTATED — createUser's gate is now the ANSWERING twin of `requireAdmin()`,
    // naming the identical set. Two gates carry the wide authority; both are pinned, and the
    // count is what would notice a third appearing.
    // A-008 TEAM-01 RESTATED — the twin is gone, because it was a second spelling of one rule.
    // `requireAdmin()` threw a MARKED refusal, and Next destroys a thrown server-action sentence
    // in a production build, marker and all — so its refusal always rendered amber. The two
    // actions that used it answer now and ask `teamContext()` like createUser. Same authority,
    // one place, three callers; the count is still what would notice a fourth gate appearing.
    expect(a, "the throwing spelling is gone").not.toContain("const ctx = await requireAdmin();");
    expect(a).not.toContain('throw new Error(refuse("Only Admin/Master can manage users."));');
    expect(a).toContain('return ["admin", "master"].includes(ctx.role) ? { ok: true, ctx } : { ok: false };');
    expect(a).toContain("const gate = await teamContext();");
    expect(count(a, '["admin", "master"].includes(ctx.role)'), "one gate for the wide authority").toBe(1);
    expect(count(a, "const gate = await teamContext();"), "createUser, setUserActive, setUserRoleOffice").toBe(3);
    expect(TEAM_WRITE_SUBJECTS.createUser.who).toBe("an Admin or Master");
    // The create section carries no Admin-only guard — a Master sees the whole form, both boxes.
    const createSection = c.slice(c.indexOf("Create user</h2>"), c.indexOf("Create</button>"));
    expect(createSection, "non-vacuity: the section was located").toContain("value={f.confirm}");
    expect(count(createSection, "canMaintain"), "a Master may still create users").toBe(0);
  });

  it("EXECUTED: renaming and resetting an EXISTING user are still Admin-only", () => {
    expect(canMaintainUser("admin"), "non-vacuity").toBe(true);
    for (const role of ["master", "supervisor", "regular", "finance", ""])
      expect(canMaintainUser(role), role || "(empty)").toBe(false);
    expect(TEAM_WRITE_SUBJECTS.saveName.who).toBe("an Admin");
    expect(TEAM_WRITE_SUBJECTS.setPassword.who).toBe("an Admin");
    for (const p of ["setRoleOffice", "setActive"] as const)
      expect(TEAM_WRITE_SUBJECTS[p].who, p).toBe("an Admin or Master");
  });

  it("the maintenance gate and the panel's two guards are untouched", () => {
    const a = code(...ACTIONS), c = code(...CLIENT);
    expect(a).toContain("return canMaintainUser(ctx.role) ? { ok: true, ctx } : { ok: false };");
    expect(count(a, "const gate = await maintenanceContext();"), "both maintenance writes gate").toBe(2);
    expect(c).toContain("const canMaintain = result.canMaintain;");
    expect(c).toContain("{canMaintain && editing === u.id && (");
    const row = c.slice(c.indexOf("{result.users.map((u) => ("), c.indexOf("{result.users.length === 0"));
    expect(row, "non-vacuity: the row was located").toContain("Deactivate");
    expect(count(row, "canMaintain"), "the opener and the panel, and nothing else").toBe(2);
  });

  it("the reset panel itself is byte-for-byte what PR #162 shipped", () => {
    const c = code(...CLIENT);
    expect(c).toContain('<input type="password" autoComplete="new-password" value={pw.a}');
    expect(c).toContain('<input type="password" autoComplete="new-password" value={pw.b}');
    expect(c).toContain('run(TEAM_WRITE_SUBJECTS.setPassword, () => setUserPassword(u.id, pw.a, pw.b), () => setPw({ a: "", b: "" }))');
    expect(c).toContain("The current password is never shown");
    expect(count(c, "pw.a"), "binding, handler, argument").toBe(3);
    expect(count(c, "pw.b"), "the same for the repeat").toBe(3);
  });
});
