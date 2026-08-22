// TEAM-WRITE-02 — OBS-1: a duplicate email is a refusal, not a shrug.
//
// WHAT THE SMOKE FOUND. Creating a user whose email already exists showed the amber "KARVEN
// could not confirm whether the team list changed. Reload this page and check before you press
// it again, because pressing it twice can create a second entry." Every clause of that was
// false. GoTrue knew exactly what happened, no account was created, reloading shows nothing new,
// and pressing again refuses identically.
//
// WHY IT SAID THAT — two faults, and the second is the interesting one:
//   · `createUser` never classified the duplicate at all; the driver's error went to a throw.
//   · A-008: EVERY refusal this action wrote was already arriving as amber, because a sentence
//     THROWN from a server action does not survive a production build. Next replaces it with
//     generic text and a digest, destroying the `KARVEN_REFUSED:` marker along with the words.
//     Marking a sentence you then throw is not a fix. Returning it is.
//
// WHAT THIS FILE PROVES:
//   §1 the classifier: code-driven, total, and silent about everything it cannot name
//   §2 what an administrator actually reads for each outcome
//   §3 the action answers — every decision returned, only the unnameable thrown
//   §4 the screen: red on refusal, form preserved, cleared only on a confirmed create
//   §5 nothing raw can reach the screen, and no second user can be created
//   §6 both permission boundaries are exactly where PR #162 and PR #164 left them
//
// Rules live in a pure module and are EXECUTED. The screen and the action are pinned as SOURCE.
// Imports are relative: `@/` does not resolve under vitest.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  TEAM_WRITE_SUBJECTS, TEAM_INVALID_MESSAGES, TEAM_WRITE_KINDS,
  EMAIL_ALREADY_EXISTS, EMAIL_REQUIRED, ROLE_INVALID, OFFICE_NOT_IN_TENANT,
  EMAIL_TAKEN_CODES, isEmailTakenCode, classifyCreateUserAuthError,
  teamWriteMessage, teamUnconfirmedMessage, teamWriteScreenMessage, canMaintainUser,
  PASSWORD_MISMATCH, PASSWORD_TOO_SHORT, PASSWORD_REQUIRED, checkNewPassword,
} from "../../lib/users/teamWriteOutcome";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
const raw = (...p: string[]): string => readFileSync(join(SRC, ...p), "utf8").replace(/\r\n/g, "\n");
const strip = (s: string): string =>
  s.replace(/(^|[\s;{(=,])\/\/[^\n]*|\/\*[\s\S]*?\*\/|\{\/\*[\s\S]*?\*\/\}/gm, (m, lead) => (lead ?? ""));
const code = (...p: string[]): string => strip(raw(...p));
const count = (h: string, n: string): number => h.split(n).length - 1;

const CLIENT = ["app", "users", "UsersClient.tsx"] as const;
const ACTIONS = ["app", "users", "actions.ts"] as const;
const OUTCOME = ["lib", "users", "teamWriteOutcome.ts"] as const;

const createBody = (): string => {
  const a = code(...ACTIONS);
  const at = a.indexOf("export async function createUser(");
  expect(at, "createUser exists").toBeGreaterThan(-1);
  return a.slice(at, a.indexOf("\nexport ", at + 10));
};

/** An AuthApiError as `@supabase/auth-js` 2.108 actually builds one: a `code` from the shipped
 *  `ErrorCode` union, an HTTP `status`, and a message we must never read. */
const authError = (codeValue: string | undefined, message: string, status = 422) =>
  Object.assign(new Error(message), { name: "AuthApiError", code: codeValue, status });

/* ─────────── §1 THE CLASSIFIER ─────────── */

describe("§1 — how a duplicate email is recognised, and what is deliberately NOT recognised", () => {
  it("EXECUTED: it reads the machine-readable code, and only the code", () => {
    for (const c of ["email_exists", "user_already_exists"])
      expect(isEmailTakenCode(c), c).toBe(true);
    expect([...EMAIL_TAKEN_CODES], "two codes, both from the shipped ErrorCode union")
      .toEqual(["email_exists", "user_already_exists"]);
    // Every neighbouring auth code means something else and must NOT be claimed.
    for (const other of ["validation_failed", "weak_password", "unexpected_failure", "not_admin",
      "email_address_invalid", "over_request_rate_limit", "signup_disabled", "user_not_found",
      "phone_exists", "identity_already_exists", "conflict", "bad_json"])
      expect(isEmailTakenCode(other), other).toBe(false);
    // Total: no code, wrong type, near-miss casing — all false, never a guess.
    for (const junk of [undefined, null, "", " email_exists", "EMAIL_EXISTS", "Email_Exists",
      0, 1, true, {}, [], ["email_exists"], { code: "email_exists" }])
      expect(isEmailTakenCode(junk as unknown), String(junk)).toBe(false);
  });

  it("EXECUTED: a duplicate becomes an authored refusal; everything else becomes null", () => {
    for (const c of EMAIL_TAKEN_CODES)
      expect(classifyCreateUserAuthError(authError(c, "whatever GoTrue happens to say")))
        .toEqual({ kind: "invalid", message: EMAIL_ALREADY_EXISTS });
    // NULL is the important half: it is the caller's instruction to stay honest and say amber.
    for (const other of [
      authError("weak_password", "Password should be at least 6 characters"),
      authError("unexpected_failure", "Database error creating new user", 500),
      authError("over_request_rate_limit", "Too many requests", 429),
      authError(undefined, "A user with this email address has already been registered"),
    ]) expect(classifyCreateUserAuthError(other), String((other as { code?: string }).code)).toBe(null);
    for (const junk of [undefined, null, "email_exists", 0, [], new Error("boom")])
      expect(classifyCreateUserAuthError(junk), String(junk)).toBe(null);
  });

  it("it does NOT sniff the driver's prose — not even the sentence that would work today", () => {
    // The fourth case above is the one that matters: an error whose MESSAGE plainly says the
    // email is taken, but which carries no code, is deliberately left unclassified. Matching
    // English would break on a reword and — worse — a loose pattern would start claiming
    // "this email already exists" about failures that are nothing of the kind. A wrong red is
    // more damaging than an honest amber.
    const o = code(...OUTCOME);
    const fn = o.slice(o.indexOf("export function classifyCreateUserAuthError"));
    const body = fn.slice(0, fn.indexOf("\n}") + 2);
    expect(body, "non-vacuity: the function was located").toContain("isEmailTakenCode");
    for (const prose of ["already been registered", "already exists", ".message", "toLowerCase",
      "includes(", "match(", "test(", "status ==="])
      expect(`the classifier uses ${prose}: ${body.includes(prose)}`)
        .toBe(`the classifier uses ${prose}: false`);
    expect(body, "it reads exactly one field").toContain('const code = (error as { code?: unknown }).code;');
  });
});

/* ─────────── §2 WHAT AN ADMINISTRATOR READS ─────────── */

const S = TEAM_WRITE_SUBJECTS.createUser;
const BANNED = ["digest", "Application error", "PGRST", "42501", "permission denied",
  "row-level security", "violates", "constraint", "TypeError", "Failed to fetch",
  "[object Object]", "undefined", "service_role", "SUPABASE_", "GoTrue", "AuthApiError",
  "already been registered", "500", "422"] as const;
const assertClean = (text: string, why: string): void => {
  const low = text.toLowerCase();
  for (const b of BANNED)
    expect(`${why} contains ${b}: ${low.includes(b.toLowerCase())}`).toBe(`${why} contains ${b}: false`);
};

describe("§2 — the sentence, and its colour, for every create outcome", () => {
  it("EXECUTED: a duplicate email is RED, specific, and says nothing was created", () => {
    const shown = teamWriteScreenMessage(
      classifyCreateUserAuthError(authError("email_exists", "already registered")), S);
    expect(shown.tone, "a decision, not a lost answer").toBe("err");
    expect(shown.text).toContain("A user with this email already exists.");
    expect(shown.text).toContain("Nothing was created.");
    assertClean(shown.text, "duplicate email");
    // …and it is emphatically NOT the amber sentence the smoke saw.
    expect(shown.text, "the OBS-1 sentence is gone from this path")
      .not.toContain("could not confirm");
    expect(shown.text).not.toContain("Reload this page");
    expect(shown.tone).not.toBe(teamUnconfirmedMessage(S).tone);
  });

  it("EXECUTED: every create refusal is red and authored; success is green; the rest is amber", () => {
    for (const message of [EMAIL_REQUIRED, ROLE_INVALID, OFFICE_NOT_IN_TENANT, EMAIL_ALREADY_EXISTS,
      PASSWORD_REQUIRED, PASSWORD_MISMATCH, PASSWORD_TOO_SHORT]) {
      const shown = teamWriteMessage({ kind: "invalid", message }, S);
      expect(shown.tone, message).toBe("err");
      assertClean(shown.text, message);
      expect(TEAM_INVALID_MESSAGES, "…and it is on the authored list").toContain(message);
    }
    const ok = teamWriteMessage({ kind: "saved" }, S);
    expect(ok.tone).toBe("ok");
    expect(ok.text).toBe("User created.");
    const lost = teamUnconfirmedMessage(S);
    expect(lost.tone, "an unknown failure stays amber").toBe("warn");
    expect(lost.text).toContain("could not confirm");
    assertClean(lost.text, "unconfirmed");
  });

  it("EXECUTED: an unknown thrown failure still reads as amber, never as a refusal", () => {
    // What the screen does with a REJECTION, as opposed to an answer. `createUser` throws only
    // what it cannot name, unmarked, so this is the path an unrecognised driver fault takes.
    for (const thrown of [
      new Error("Application error: a server-side exception has occurred (digest: 5512901)"),
      new Error("Database error creating new user"),
      new Error("fetch failed"),
    ]) {
      const shown = teamWriteScreenMessage(thrown, S);
      expect(shown.tone, thrown.message.slice(0, 20)).toBe("warn");
      assertClean(shown.text, "unknown thrown");
    }
    // Junk in the ANSWER position is the same "we do not know".
    for (const junk of [undefined, null, "saved", 0, {}, { kind: "ok" }, { kind: "invalid" }, []])
      expect(teamWriteScreenMessage(junk, S), String(junk)).toEqual(teamUnconfirmedMessage(S));
    for (const kind of TEAM_WRITE_KINDS)
      expect(teamWriteMessage({ kind, message: EMAIL_REQUIRED } as never, S).tone, kind)
        .toBe(kind === "saved" ? "ok" : "err");
  });
});

/* ─────────── §3 THE ACTION ANSWERS ─────────── */

describe("§3 — every decision createUser can make is RETURNED", () => {
  it("the contract changed, and each refusal is an outcome rather than a marked throw", () => {
    const b = createBody();
    expect(b).toContain("export async function createUser(input: CreateUserInput): Promise<TeamWriteResult> {");
    expect(b).toContain('const gate = await teamContext();\n  if (!gate.ok) return { kind: "not_permitted" };');
    expect(b).toContain('if (!input.email?.trim()) return { kind: "invalid", message: EMAIL_REQUIRED };');
    expect(b).toContain('if (!checked.ok) return { kind: "invalid", message: checked.message };');
    expect(b).toContain('if (!ROLES.includes(input.role)) return { kind: "invalid", message: ROLE_INVALID };');
    expect(b).toContain('if (!off) return { kind: "invalid", message: OFFICE_NOT_IN_TENANT };');
    expect(b).toContain('return { kind: "saved" };');
    expect(count(b, 'return { kind: "saved" };'), "it confirms exactly once").toBe(1);
    // No refusal is thrown any more — A-008 meant none of them ever arrived.
    expect(b, "no marked throw survives in this action").not.toContain("throw new Error(refuse(");
  });

  it("the duplicate is classified, and ONLY the unnameable is thrown", () => {
    const b = createBody();
    expect(b).toContain("const named = classifyCreateUserAuthError(error);");
    expect(b).toContain("if (named) return named;");
    expect(b).toContain("throw new Error(error.message);");
    // The classifier is consulted BEFORE the throw — otherwise it could never run.
    expect(b.indexOf("classifyCreateUserAuthError"), "classified first")
      .toBeLessThan(b.indexOf("throw new Error(error.message);"));
    // Exactly two throws remain, and both are genuinely unknown states.
    expect(count(b, "throw new Error("), "the auth fault and the profile fault").toBe(2);
    expect(b).toContain("if (pe) throw new Error(pe.message);");
    // The driver's own words are never marked, so they can never be shown as a refusal.
    expect(b, "never marked").not.toContain("refuse(error.message)");
    expect(b, "never marked").not.toContain("refuse(pe.message)");
  });

  it("a duplicate returns BEFORE the profile write — no second row, nothing half-made", () => {
    const b = createBody();
    const classify = b.indexOf("const named = classifyCreateUserAuthError(error);");
    const upsert = b.indexOf('.from("profile").upsert(');
    const revalidate = b.indexOf('revalidatePath("/users");');
    const saved = b.indexOf('return { kind: "saved" };');
    expect(classify, "non-vacuity: both points exist").toBeGreaterThan(-1);
    expect(upsert, "the profile write happens after the classifier").toBeGreaterThan(classify);
    expect(revalidate).toBeGreaterThan(upsert);
    expect(saved, "success is the last word").toBeGreaterThan(revalidate);
    // GoTrue is asked exactly once. There is no retry, no second attempt, no fallback create.
    expect(count(b, "auth.admin.createUser("), "one attempt, ever").toBe(1);
    expect(count(b, ".from(\"profile\").upsert("), "one profile write").toBe(1);
  });

  it("the gate runs first, and every validation runs before any client or write", () => {
    const b = createBody();
    const gate = b.indexOf("const gate = await teamContext();");
    expect(gate, "non-vacuity").toBeGreaterThan(-1);
    for (const io of ["createAdminClient()", ".from(", "auth.admin", "revalidatePath"])
      expect(b.indexOf(io), `${io} happens after the gate`).toBeGreaterThan(gate);
    const client = b.indexOf("createAdminClient()");
    for (const check of ["input.email?.trim()", "checkNewPassword(", "ROLES.includes(input.role)"])
      expect(b.indexOf(check), `${check} is judged before any client is built`).toBeLessThan(client);
  });
});

/* ─────────── §4 THE SCREEN ─────────── */

/** The shipped handler's control flow, executed end to end: local rule, then the wrapper. */
function createLike(
  password: string, confirm: string, answer: () => unknown,
): { called: boolean; cleared: boolean; tone: string; text: string } {
  let called = false, cleared = false, shown;
  const checked = checkNewPassword(password, confirm);
  if (!checked.ok) return { called, cleared, tone: "err", text: checked.message };
  try {
    called = true;
    shown = teamWriteScreenMessage(answer(), S);          // run(): show whatever came back…
    if (shown.tone === "ok") cleared = true;              // …and clear ONLY through `after`.
  } catch {
    shown = teamUnconfirmedMessage(S);                    // run()'s catch: amber, clears nothing.
  }
  return { called, cleared, tone: shown.tone, text: shown.text };
}

describe("§4 — what the administrator sees, and what survives in the form", () => {
  it("EXECUTED: a duplicate email is red and the typed form is untouched", () => {
    const r = createLike("placeholder-aaaa", "placeholder-aaaa",
      () => classifyCreateUserAuthError(authError("email_exists", "already registered")));
    expect(r.called, "it did reach the server — a duplicate is only knowable there").toBe(true);
    expect(r.tone).toBe("err");
    expect(r.text).toContain("A user with this email already exists.");
    expect(r.cleared, "the email, name, role and office all stay as typed").toBe(false);
  });

  it("EXECUTED: success clears; every other outcome does not", () => {
    const ok = createLike("placeholder-aaaa", "placeholder-aaaa", () => ({ kind: "saved" }));
    expect(ok.tone).toBe("ok");
    expect(ok.text).toBe("User created.");
    expect(ok.cleared, "non-vacuity: a confirmed create does empty the form").toBe(true);

    for (const [answer, why] of [
      [() => ({ kind: "invalid", message: EMAIL_ALREADY_EXISTS }), "duplicate"],
      [() => ({ kind: "invalid", message: EMAIL_REQUIRED }), "no email"],
      [() => ({ kind: "invalid", message: ROLE_INVALID }), "bad role"],
      [() => ({ kind: "not_permitted" }), "refused"],
      [() => { throw new Error("Application error (digest: 99)"); }, "lost"],
      [() => undefined, "junk"],
    ] as const) {
      const r = createLike("placeholder-aaaa", "placeholder-aaaa", answer as () => unknown);
      expect(r.cleared, `${why} wiped the form`).toBe(false);
      expect(r.tone === "err" || r.tone === "warn", why).toBe(true);
      assertClean(r.text, why);
    }
  });

  it("EXECUTED: a bad password pair is still refused locally, with no call at all", () => {
    const never = () => { throw new Error("the server must not have been called"); };
    for (const [a, b, expected, why] of [
      ["placeholder-aaaa", "placeholder-bbbb", PASSWORD_MISMATCH, "mismatch"],
      ["short12", "short12", PASSWORD_TOO_SHORT, "too short"],
      ["placeholder-aaaa", "", PASSWORD_REQUIRED, "missing repeat"],
      ["", "", PASSWORD_REQUIRED, "both missing"],
    ] as const) {
      const r = createLike(a, b, never);
      expect(r.called, `${why} reached the server`).toBe(false);
      expect(r.cleared, `${why} wiped the form`).toBe(false);
      expect(r.tone, why).toBe("err");
      expect(r.text, why).toBe(expected);
    }
  });

  it("the screen wires creation through `run`, and clears only via `after`", () => {
    const c = code(...CLIENT);
    expect(c).toContain("void run(TEAM_WRITE_SUBJECTS.createUser, () => createUser(f),");
    expect(c).toContain('() => setF({ email: "", password: "", confirm: "", fullName: "", role: "regular", officeId: offices[0]?.id ?? "" }));');
    expect(c).toContain('if (shown.tone === "ok") { after?.(); router.refresh(); }');
    expect(c, "the throwing wrapper is no longer used for creation")
      .not.toContain("wrap(TEAM_WRITE_SUBJECTS.createUser");
    // `run`'s catch clears nothing at all — the only clear on this path is `after`.
    // A-008 TEAM-01 RESTATED — `run` returns the tone now, so the two selects can roll back a
    // refused pick. It still clears nothing in the catch.
    expect(c).toContain("} catch {\n      setMsg(teamUnconfirmedMessage(subject));\n      return \"warn\";\n    } finally { setBusy(false); }");
    expect(count(c, "setF({ email:"), "one clear, and it is the after callback").toBe(1);
  });
});

/* ─────────── §5 NOTHING RAW REACHES THE SCREEN ─────────── */

describe("§5 — the driver's own words cannot be displayed by any route", () => {
  it("EXECUTED: no auth error's message can survive into a rendered sentence", () => {
    // The property: whatever GoTrue said, the screen shows an authored sentence instead.
    const messages = [
      "A user with this email address has already been registered",
      "duplicate key value violates unique constraint \"users_email_partial_key\"",
      "Database error creating new user",
      "AuthApiError: unexpected_failure (status 500)",
    ];
    for (const m of messages) {
      for (const c of [...EMAIL_TAKEN_CODES, "unexpected_failure", undefined]) {
        const named = classifyCreateUserAuthError(authError(c, m));
        const shown = named ? teamWriteMessage(named, S) : teamUnconfirmedMessage(S);
        expect(shown.text.includes(m), `the driver's sentence leaked: ${m.slice(0, 30)}`).toBe(false);
        assertClean(shown.text, m.slice(0, 24));
      }
    }
  });

  it("the screen reads no error object at all, and prints only the shared box", () => {
    const c = code(...CLIENT);
    for (const banned of ["e.message", "err.message", "error.message", "String(e)", "String(err)"])
      expect(`UsersClient contains ${banned}: ${c.includes(banned)}`).toBe(`UsersClient contains ${banned}: false`);
    expect(c).toContain("<ScreenMessageBox message={msg} />");
    expect(c, "the tone is never sniffed out of the sentence").not.toMatch(/msg\.(startsWith|includes)\(/);
    // A-008 TEAM-01 RESTATED — 1 → 0. The one bound catch was `wrap()`, which classified the
    // three older actions' THROWN refusals; they answer now, so nothing on this screen holds an
    // error object at all.
    expect(count(c, "catch (e)"), "no handler binds an error any more").toBe(0);
    for (const gone of ["classifySaveError", "refusalMessage"])
      expect(`UsersClient still uses ${gone}: ${c.includes(gone)}`).toBe(`UsersClient still uses ${gone}: false`);
  });

  it("every authored create sentence is short, specific and free of driver vocabulary", () => {
    for (const m of [EMAIL_REQUIRED, ROLE_INVALID, OFFICE_NOT_IN_TENANT, EMAIL_ALREADY_EXISTS]) {
      assertClean(m, m);
      expect(m.length, `${m} is a sentence, not an essay`).toBeLessThan(90);
      expect(m.endsWith("."), `${m} is a sentence`).toBe(true);
      expect(TEAM_INVALID_MESSAGES).toContain(m);
    }
    expect(EMAIL_ALREADY_EXISTS, "it names the cause").toContain("email already exists");
    expect(EMAIL_ALREADY_EXISTS, "…and the consequence").toContain("Nothing was created.");
  });
});

/* ─────────── §6 BOTH PERMISSION BOUNDARIES ARE UNMOVED ─────────── */

describe("§6 — this slice changed a contract, not a permission", () => {
  it("creating a user is still Admin OR Master, now said as an answer", () => {
    const a = code(...ACTIONS), c = code(...CLIENT);
    expect(a).toContain('return ["admin", "master"].includes(ctx.role) ? { ok: true, ctx } : { ok: false };');
    // A-008 TEAM-01 RESTATED — 2 → 1. The throwing guard was the same authority spelled a second
    // way, kept only while the two older controls still threw. They answer now, so the wide rule
    // is written once and all three of its actions ask it. The AUTHORITY is untouched, which is
    // what this test is about.
    expect(a, "the throwing spelling is gone")
      .not.toContain('throw new Error(refuse("Only Admin/Master can manage users."));');
    expect(count(a, '["admin", "master"].includes(ctx.role)'), "one gate, one authority").toBe(1);
    expect(count(a, "const gate = await teamContext();"), "and three actions ask it").toBe(3);
    expect(TEAM_WRITE_SUBJECTS.createUser.who).toBe("an Admin or Master");
    const createSection = c.slice(c.indexOf("Create user</h2>"), c.indexOf("Create</button>"));
    expect(createSection, "non-vacuity").toContain("value={f.confirm}");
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

  it("the two maintenance writes are untouched, and the two older ones answer now", () => {
    const a = code(...ACTIONS), c = code(...CLIENT);
    expect(count(a, "const gate = await maintenanceContext();"), "both Admin-only writes").toBe(2);
    expect(a).toContain("return canMaintainUser(ctx.role) ? { ok: true, ctx } : { ok: false };");
    // A-008 TEAM-01 INVERTED — this asserted the two older writes still used the throwing gate
    // and kept a void contract. Both are false now, by design: the marker their gate produced
    // was destroyed by Next's production masking, so the refusal it carried always rendered
    // amber. What this test still protects is the SEPARATION — the older pair uses the WIDE gate
    // and never the maintenance one.
    for (const name of ["setUserActive", "setUserRoleOffice"] as const) {
      const at = a.indexOf(`export async function ${name}(`);
      const body = a.slice(at, a.indexOf("\nexport ", at + 10));
      expect(body, `${name} uses the wide answering gate`).toContain("const gate = await teamContext();");
      expect(body, `${name} answers`).toContain("): Promise<TeamWriteResult> {");
      expect(body, `${name} does not reach for the Admin-only gate`).not.toContain("maintenanceContext()");
      expect(body, `${name} no longer uses the throwing gate`).not.toContain("requireAdmin()");
    }
    expect(c).toContain("{canMaintain && editing === u.id && (");
    const row = c.slice(c.indexOf("{result.users.map((u) => ("), c.indexOf("{result.users.length === 0"));
    expect(count(row, "canMaintain"), "the opener and the panel, and nothing else").toBe(2);
  });
});
