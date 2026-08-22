// TEAM-PASS-01 — the Create-user password box on /users is masked.
//
// The defect this file locks shut predates PR #162: the Create-user form's password input
// carried no `type` attribute at all. An input with no type is a TEXT input, so the initial
// password an Admin typed for a new colleague sat readable on the screen — in a room, on a
// shared display, in a screenshot, and in the browser's own form-restore. The reset panel added
// by PR #162 got this right; the older form beside it did not.
//
// WHAT THIS FILE PROVES:
//   §1 the CREATE field specifically is masked and asks for no saved credential
//   §2 the two RESET fields are untouched, and the three are told apart by NAME, not by counting
//   §3 the typed value is not rendered, echoed or carried anywhere
//   §4 creation semantics — INVERTED by TEAM-PASS-02, which converged this path onto the
//      shared eight-character rule; what survives is that the action and its gate are untouched
//   §5 neither permission boundary moved: Admin-only maintenance, Master keeps the old controls
//
// The screen is a client component (hooks), so it is pinned as SOURCE. Imports are relative:
// `@/` does not resolve under vitest.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { TEAM_WRITE_SUBJECTS, PASSWORD_MIN_LEN, canMaintainUser } from "../../lib/users/teamWriteOutcome";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
const raw = (...p: string[]): string => readFileSync(join(SRC, ...p), "utf8").replace(/\r\n/g, "\n");
/** Comment-stripped: a claim about shipped markup must never be satisfied by prose about it. */
const strip = (s: string): string =>
  s.replace(/(^|[\s;{(=,])\/\/[^\n]*|\/\*[\s\S]*?\*\/|\{\/\*[\s\S]*?\*\/\}/gm, (m, lead) => (lead ?? ""));
const code = (...p: string[]): string => strip(raw(...p));
const count = (h: string, n: string): number => h.split(n).length - 1;

const CLIENT = ["app", "users", "UsersClient.tsx"] as const;
const ACTIONS = ["app", "users", "actions.ts"] as const;

/** The three password boxes on this screen, told apart by the STATE each one is bound to.
 *  Identifying them by binding rather than by position is the whole point: a test that counted
 *  `type="password"` would have passed while the create box was still plain text, because the
 *  two reset boxes already supplied the count. */
const CREATE_PW = 'value={f.password}';
const RESET_PW_A = 'value={pw.a}';
const RESET_PW_B = 'value={pw.b}';

/** The opening tag of the input bound to `binding`, from `<input` to the first `>`. */
const inputFor = (src: string, binding: string): string => {
  const at = src.indexOf(binding);
  expect(at, `the input bound to ${binding} exists`).toBeGreaterThan(-1);
  const open = src.lastIndexOf("<input", at);
  expect(open, `…and it really is an <input> (${binding})`).toBeGreaterThan(-1);
  const close = src.indexOf(">", at);
  expect(close, `…with a closing bracket (${binding})`).toBeGreaterThan(open);
  return src.slice(open, close + 1);
};

/* ─────────── §1 THE CREATE-USER PASSWORD BOX IS MASKED ─────────── */

describe("§1 — the Create-user password box", () => {
  it("is a real password input, identified by ITS OWN binding and not by a count", () => {
    const tag = inputFor(code(...CLIENT), CREATE_PW);
    expect(tag, "masked").toContain('type="password"');
    expect(tag, "…and it is the create box, not a reset box").toContain(CREATE_PW);
    expect(tag, "the reset state is not what this input reads").not.toContain("pw.a");
    expect(tag, "…nor the repeat field").not.toContain("pw.b");
  });

  it("asks the browser for a NEW password, never a saved one", () => {
    const tag = inputFor(code(...CLIENT), CREATE_PW);
    expect(tag).toContain('autoComplete="new-password"');
    // This box is where an Admin invents a credential FOR SOMEBODY ELSE. Offering the Admin's
    // own saved password here would be the worst available default, so the weaker values that
    // would permit it are named and refused.
    for (const wrong of ['autoComplete="current-password"', 'autoComplete="password"',
      'autoComplete="on"', 'autoComplete="off"'])
      expect(`the create box uses ${wrong}: ${tag.includes(wrong)}`)
        .toBe(`the create box uses ${wrong}: false`);
  });

  it("no input on this screen is left as an implicit text box holding a password", () => {
    const c = code(...CLIENT);
    // Structural, not a spot check: every input whose binding NAMES a password must be masked.
    // This is what would have caught the original defect, and what will catch the next one.
    const inputs = c.split("<input").slice(1).map((s) => "<input" + s.slice(0, s.indexOf(">") + 1));
    expect(inputs.length, "non-vacuity: the screen has inputs").toBeGreaterThan(4);
    // TEAM-PASS-02 RESTATED — `f.confirm` joined the family, so the sweep is four now. The
    // claim is unchanged in kind: whatever the set is, every member of it must be masked.
    const passwordish = inputs.filter((t) => /value=\{(f\.password|f\.confirm|pw\.[ab])\}/.test(t));
    expect(passwordish.length, "four: the create pair and the reset pair").toBe(4);
    for (const t of passwordish) {
      expect(t.includes('type="password"'), `unmasked password input: ${t.slice(0, 90)}`).toBe(true);
      expect(t.includes('autoComplete="new-password"'), `no new-password hint: ${t.slice(0, 90)}`).toBe(true);
    }
  });
});

/* ─────────── §2 THE RESET FIELDS ARE UNTOUCHED ─────────── */

describe("§2 — PR #162's reset fields still are what they were", () => {
  it("both reset boxes are masked, and are told apart from the create box by binding", () => {
    const c = code(...CLIENT);
    for (const binding of [RESET_PW_A, RESET_PW_B]) {
      const tag = inputFor(c, binding);
      expect(tag).toContain('type="password"');
      expect(tag).toContain('autoComplete="new-password"');
      expect(tag, "a reset box does not read the create form's state").not.toContain("f.password");
    }
    // The exact shipped tags, so a reformat that quietly drops an attribute cannot pass.
    expect(c).toContain('<input type="password" autoComplete="new-password" value={pw.a}');
    expect(c).toContain('<input type="password" autoComplete="new-password" value={pw.b}');
  });

  it("the reset panel's wiring, helper text and Admin-only gate are unchanged", () => {
    const c = code(...CLIENT);
    expect(c).toContain('run(TEAM_WRITE_SUBJECTS.setPassword, () => setUserPassword(u.id, pw.a, pw.b), () => setPw({ a: "", b: "" }))');
    expect(c).toContain("The current password is never shown");
    expect(c).toContain("Share the new password outside KARVEN");
    expect(c).toContain("{canMaintain && editing === u.id && (");
    expect(count(c, "pw.a"), "one binding, one change handler, one call argument").toBe(3);
    expect(count(c, "pw.b"), "the same for the repeat field").toBe(3);
  });
});

/* ─────────── §3 THE TYPED VALUE GOES NOWHERE ─────────── */

describe("§3 — the create password is not rendered, echoed or carried", () => {
  it("`f.password` is read in exactly the three places that must read it", () => {
    const c = code(...CLIENT);
    // TEAM-PASS-02 RESTATED — three now, not two: the masked input's value, the Create button's
    // enabled test, and the shared rule the handler asks before calling. The change handler
    // writes it through the spread (`...f, password:`), and after that the value travels to the
    // server inside `f` and is never named again. A FOURTH would be a new place it can go.
    expect(count(c, "f.password"), "the value binding, the disabled test, and the rule").toBe(3);
    expect(c).toContain("const checked = checkNewPassword(f.password, f.confirm);");
    expect(c).toContain("onChange={(e) => setF({ ...f, password: e.target.value })}");
    expect(c).toContain("disabled={busy || !f.email || !f.password}");
  });

  it("it is never rendered as text, put in a message, a title, a dialog or a URL", () => {
    const c = code(...CLIENT);
    for (const leak of [">{f.password", "{f.password}<", "setMsg({ text: f.password",
      "confirm(f.password", "title={f.password", "aria-label={f.password", "placeholder={f.password",
      "JSON.stringify(f", "console.log(f", "?password=", "alert(f.password"])
      expect(`the screen renders ${leak}: ${c.includes(leak)}`).toBe(`the screen renders ${leak}: false`);
    // The success sentence an Admin sees after creating names no value.
    expect(TEAM_WRITE_SUBJECTS.createUser.saved).toBe("User created.");
    expect(TEAM_WRITE_SUBJECTS.createUser.saved).not.toMatch(/password/i);
    // …and the screen still cannot print a driver's sentence from any control.
    for (const banned of ["e.message", "err.message", "error.message", "String(e)"])
      expect(`UsersClient contains ${banned}: ${c.includes(banned)}`).toBe(`UsersClient contains ${banned}: false`);
  });

  it("the create form is cleared after a confirmed create, and the action logs nothing", () => {
    const c = code(...CLIENT);
    // TEAM-PASS-02 RESTATED — the clear now empties `confirm` too.
    // TEAM-WRITE-02 RESTATED AGAIN — and it is no longer a statement after an await; it is the
    // `after` callback passed to `run`, which only a confirmed save reaches. Same guarantee,
    // enforced by the shared wrapper instead of by statement order.
    expect(c).toContain('() => setF({ email: "", password: "", confirm: "", fullName: "", role: "regular", officeId: offices[0]?.id ?? "" }));');
    expect(c).toContain('if (shown.tone === "ok") { after?.(); router.refresh(); }');
    for (const sink of ["console.", "logger", "Sentry", "captureException"])
      expect(`actions.ts uses ${sink}: ${code(...ACTIONS).includes(sink)}`).toBe(`actions.ts uses ${sink}: false`);
  });
});

/* ─────────── §4 CREATION SEMANTICS ARE UNCHANGED ─────────── */

describe("§4 — this slice changed how the box LOOKS, and nothing about what it DOES", () => {
  it("TEAM-PASS-02 INVERTED — the create action now shares the reset rule instead of keeping its own", () => {
    // WHAT THIS TEST USED TO SAY: that `createUser` kept its own six-character floor and its own
    // sentence, and that TEAM-PASS-01 had not quietly raised it. That was correct for TEAM-PASS-01,
    // whose whole point was to change how the box LOOKS and nothing about what it DOES.
    //
    // TEAM-PASS-02 is the slice the owner authorised to change what it does. The two paths are
    // converged, so the assumption is dead and the pin is inverted, not deleted — what survives
    // is the part that still matters: the action, its gate and its creation call are untouched.
    const a = code(...ACTIONS);
    // TEAM-WRITE-02 RESTATED — the signature and the gate both moved when createUser began
    // answering: `Promise<void>` became `Promise<TeamWriteResult>`, and `requireAdmin()` became
    // its answering twin `teamContext()`. Same authority, said as a return. `requireAdmin()`
    // itself survives untouched for the two actions that still throw.
    expect(a).toContain("export async function createUser(input: CreateUserInput): Promise<TeamWriteResult> {");
    expect(a).toContain("const gate = await teamContext();");
    // A-008 TEAM-01 RESTATED — `requireAdmin()` is gone. The pair it existed for answers now, so
    // the wide authority is written once and all three of its actions ask `teamContext()`.
    expect(a, "the throwing spelling no longer exists").not.toContain("const ctx = await requireAdmin();");
    expect(count(a, "const gate = await teamContext();"), "three actions, one wide gate").toBe(3);
    expect(a).toContain("email_confirm: true");
    expect(a, "the private floor is gone").not.toContain("input.password.length < 6");
    expect(a, "…and so is its private sentence").not.toContain('refuse("Password must be at least 6 characters.")');
    expect(a, "one rule, asked by both credential paths")
      .toContain("const checked = checkNewPassword(input.password, input.confirm);");
    expect(PASSWORD_MIN_LEN, "and the floor it enforces is eight, for both").toBe(8);
  });

  it("the rest of the create form is untouched — same fields, same state, same button", () => {
    const c = code(...CLIENT);
    // TEAM-PASS-02 RESTATED — `confirm` joined the form state and the handler grew a guard
    // clause. Every NON-password field is still exactly what it was, which is what this pin
    // was protecting.
    expect(c).toContain('const [f, setF] = useState({ email: "", password: "", confirm: "", fullName: "", role: "regular", officeId: offices[0]?.id ?? "" });');
    // TEAM-WRITE-02 RESTATED — `wrap` became `run`, because createUser answers now instead of
    // throwing. Same subject, same one-argument call; a different wrapper because a different
    // contract needs one.
    expect(c).toContain("void run(TEAM_WRITE_SUBJECTS.createUser, () => createUser(f),");
    expect(c, "the throwing wrapper is no longer used for creation")
      .not.toContain("wrap(TEAM_WRITE_SUBJECTS.createUser,");
    for (const field of ["value={f.email}", "value={f.fullName}", "value={f.role}", "value={f.officeId}"])
      expect(c, `${field} is unchanged`).toContain(field);
    // The three siblings are NOT credentials and were deliberately not masked with it.
    for (const plain of ["value={f.email}", "value={f.fullName}"])
      expect(inputFor(c, plain), `${plain} must stay readable`).not.toContain('type="password"');
  });
});

/* ─────────── §5 NEITHER PERMISSION BOUNDARY MOVED ─────────── */

describe("§5 — the boundaries PR #162 set are exactly where it left them", () => {
  it("EXECUTED: rename and password reset are still Admin-only", () => {
    expect(canMaintainUser("admin"), "non-vacuity").toBe(true);
    for (const role of ["master", "supervisor", "regular", "finance", ""])
      expect(canMaintainUser(role), role || "(empty)").toBe(false);
    expect(TEAM_WRITE_SUBJECTS.saveName.who).toBe("an Admin");
    expect(TEAM_WRITE_SUBJECTS.setPassword.who).toBe("an Admin");
  });

  it("the maintenance gate and its two guards are unchanged", () => {
    const a = code(...ACTIONS), c = code(...CLIENT);
    expect(a).toContain("return canMaintainUser(ctx.role) ? { ok: true, ctx } : { ok: false };");
    expect(count(a, 'const gate = await maintenanceContext();'), "both new writes gate").toBe(2);
    expect(c).toContain("const canMaintain = result.canMaintain;");
    expect(c).toContain("{canMaintain && editing === u.id && (");
  });

  it("a Master keeps every older Team control, and the create form was not gated either", () => {
    const a = code(...ACTIONS), c = code(...CLIENT);
    // The wide literal still lives in exactly one place: the older controls' guard.
    // TEAM-WRITE-02 RESTATED — 1 → 2: createUser's answering twin joined the throwing guard.
    // Both are the SAME wide authority; neither is the narrow maintenance gate.
    // A-008 TEAM-01 RESTATED — 2 → 1. The twin was the same wide authority spelled twice; the
    // throwing spelling went when the two actions that needed it began answering. Still exactly
    // one wide gate, still not the narrow maintenance one, and the ROLES are untouched — which
    // is the only thing this test has ever been about.
    expect(count(a, '["admin", "master"].includes(ctx.role)'), "one wide gate").toBe(1);
    expect(a).not.toContain('throw new Error(refuse("Only Admin/Master can manage users."));');
    expect(a).toContain('return ["admin", "master"].includes(ctx.role) ? { ok: true, ctx } : { ok: false };');
    for (const p of ["createUser", "setRoleOffice", "setActive"] as const)
      expect(TEAM_WRITE_SUBJECTS[p].who, p).toBe("an Admin or Master");
    // Still exactly two Admin-only guards inside a row, and none around the create section.
    const row = c.slice(c.indexOf("{result.users.map((u) => ("), c.indexOf("{result.users.length === 0"));
    expect(row, "non-vacuity: the row was located").toContain("Deactivate");
    expect(count(row, "canMaintain"), "the opener and the panel, and nothing else").toBe(2);
    const createSection = c.slice(c.indexOf("Create user</h2>"), c.indexOf("Create</button>"));
    expect(createSection, "non-vacuity: the create form was located").toContain("value={f.password}");
    expect(count(createSection, "canMaintain"), "a Master may still create users").toBe(0);
  });
});
