// PKGC-01 — MASTER PARTNER CREATION RETURNED 500. Proven live, then fixed here.
//
// THE REPRO THAT PRODUCED THIS SLICE. Signed in as a Master of office GE, `/partners` → + New
// partner → name `ZZ ALPHA TEST GE PKGC01`, country Georgia, everything else default, Create once.
// The screen showed the Next production mask; the Vercel runtime log for the same second showed
// what it was hiding:
//
//     AUG 08 17:09:15.49  POST 500 /partners
//     Error: duplicate key value violates unique constraint "partner_tenant_id_code_key"
//     digest: '714562137'
//
// No partner was created. The AZ Supervisor could create one; the GE/AM Masters could not — and
// that asymmetry needed no role bug to explain it, which is the whole point of this file.
//
// THE DEFECT. `unique (tenant_id, code)` (0010) is TENANT-wide. The candidate code was chosen from
// `supabase.from("partner").select("code")`, which `partner_select` scopes to the caller's office
// subtree (0053/0066). The uniqueness domain is strictly wider than the visibility domain for every
// role except admin, so a Master proposes a code that is free in their view and taken in the tenant.
// The Supervisor happened to SEE the colliding rows, so their walk stepped past them.
//
// WHAT IS PROVED HERE, and how:
//   §1 the two driver-error predicates, called for real;
//   §2 the create played end to end against a fake database — the hidden-collision retry, the
//      Supervisor's unregressed path, the typed-code refusal, the cap, and the lost answer;
//   §3 that the action and the screen are actually wired that way (source pins — this is a
//      "use server" module that imports the Supabase server client, so it cannot be imported into
//      a node-environment test; the repo already guards every action file this way);
//   §4 that nothing else moved: no widened visibility, no role check invented in app code, no
//      migration, no raw driver text.
//
// Relative imports throughout: the vitest config resolves no "@/" alias.

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  isPartnerCodeConflict, isDecidedRefusal,
  PARTNER_CODE_ATTEMPT_CAP, PARTNER_CODE_UNIQUE_CONSTRAINT, UNIQUE_VIOLATION,
  PARTNER_CODE_TAKEN, PARTNER_CODE_EXHAUSTED, PARTNER_CREATE_REFUSED, PARTNER_CREATE_UNCONFIRMED,
} from "../../lib/partner/codeConflict";
import { suggestPartnerCode } from "../../lib/partner/terms";

const read = (...p: string[]) => readFileSync(join(process.cwd(), "src", ...p), "utf8");
const actions = read("app", "partners", "actions.ts");
const client = read("app", "partners", "PartnersClient.tsx");
const mod = read("lib", "partner", "codeConflict.ts");

/** The action, sliced exactly as partnerPaymentS1 slices it. */
const createSrc = actions.slice(
  actions.indexOf("export async function createPartner"),
  actions.indexOf("export async function updatePartner"),
);

/** The real thing PostgREST hands back for this collision. */
const conflict = () => ({
  code: UNIQUE_VIOLATION,
  message: `duplicate key value violates unique constraint "${PARTNER_CODE_UNIQUE_CONSTRAINT}"`,
});

/* ─────────────────────────────────────────────────────────────────────────────
   1 · WHICH ERRORS MEAN WHAT
   ────────────────────────────────────────────────────────────────────────── */

describe("PKGC-01 · reading the driver error", () => {
  it("recognises the tenant-unique partner-code collision", () => {
    expect(isPartnerCodeConflict(conflict())).toBe(true);
  });

  it("MUTATION — refuses to retry on any OTHER unique violation", () => {
    // Retrying a duplicate NAME by renaming the CODE would loop forever and never converge.
    expect(isPartnerCodeConflict({ code: UNIQUE_VIOLATION, message: 'duplicate key value violates unique constraint "partner_tenant_id_name_key"' })).toBe(false);
    // …and the constraint name alone, without the SQLSTATE, is not a decision either.
    expect(isPartnerCodeConflict({ message: `something about ${PARTNER_CODE_UNIQUE_CONSTRAINT}` })).toBe(false);
    expect(isPartnerCodeConflict({ code: "23503", message: `${PARTNER_CODE_UNIQUE_CONSTRAINT}` })).toBe(false);
    for (const junk of [null, undefined, "", 0, [], {}, { code: null }])
      expect(isPartnerCodeConflict(junk), JSON.stringify(junk)).toBe(false);
  });

  it("a SQLSTATE is what separates a DECISION from a lost answer", () => {
    expect(isDecidedRefusal({ code: "23505", message: "x" })).toBe(true);
    expect(isDecidedRefusal({ code: "42501", message: "x" })).toBe(true);
    // postgrest-js reports a dropped socket in the same field, with no code.
    expect(isDecidedRefusal({ message: "fetch failed" })).toBe(false);
    expect(isDecidedRefusal({ code: "", message: "TypeError: failed to fetch" })).toBe(false);
    for (const junk of [null, undefined, "boom", 0]) expect(isDecidedRefusal(junk), String(junk)).toBe(false);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   2 · THE CREATE, PLAYED AGAINST A FAKE DATABASE
   ────────────────────────────────────────────────────────────────────────── */

type Outcome =
  | { ok: true; code: string; attempts: number }
  | { ok: false; message: string; codeOnScreen: string; attempts: number };

/**
 * The action's algorithm, written once here and pinned against the source in §3.
 *
 * `visible` is what the caller's RLS-scoped SELECT returns. `tenant` is what the UNIQUE constraint
 * actually knows — deliberately a superset, because that gap IS the bug.
 */
function playCreate(o: {
  name: string;
  visible: string[];
  tenant: Set<string>;
  typedCode?: string;
  cap?: number;
  failWith?: { code?: string; message: string };
}): Outcome {
  const cap = o.cap ?? PARTNER_CODE_ATTEMPT_CAP;
  const typed = (o.typedCode ?? "").toUpperCase();
  const codeWasTyped = !!typed;
  const taken = new Set<string>();
  let code = typed;
  if (!code) {
    for (const c of o.visible) taken.add(c.toUpperCase());
    code = suggestPartnerCode(o.name, [...taken]);
  }
  for (let attempt = 1; ; attempt++) {
    const error = o.failWith ?? (o.tenant.has(code) ? conflict() : null);
    if (!error) { o.tenant.add(code); return { ok: true, code, attempts: attempt }; }
    if (!isPartnerCodeConflict(error)) {
      if (isDecidedRefusal(error)) return { ok: false, message: PARTNER_CREATE_REFUSED, codeOnScreen: code, attempts: attempt };
      throw new Error(PARTNER_CREATE_UNCONFIRMED);
    }
    if (codeWasTyped) return { ok: false, message: PARTNER_CODE_TAKEN, codeOnScreen: code, attempts: attempt };
    if (attempt >= cap) return { ok: false, message: PARTNER_CODE_EXHAUSTED, codeOnScreen: code, attempts: attempt };
    taken.add(code);
    code = suggestPartnerCode(o.name, [...taken]);
  }
}

describe("PKGC-01 · the create, end to end", () => {
  const NAME = "ZZ ALPHA TEST GE PKGC01";   // → base code "ZZA", the exact repro

  it("THE BUG: a GE Master collides with a code they cannot see — and now succeeds", () => {
    // The tenant already holds ZZA, in an office this Master cannot read. Their SELECT returns
    // nothing, so the first proposal is exactly the code that is taken.
    const tenant = new Set(["ZZA"]);
    const got = playCreate({ name: NAME, visible: [], tenant });
    expect(got.ok, "the partner is created").toBe(true);
    if (!got.ok) return;
    expect(got.attempts, "one collision, then one more proposal").toBe(2);
    expect(got.code, "and the code it settled on is a free one").toBe("ZZA2");
    expect(tenant.has("ZZA2")).toBe(true);
  });

  it("it keeps walking when several hidden codes are taken", () => {
    const tenant = new Set(["ZZA", "ZZA2", "ZZA3", "ZZA4"]);
    const got = playCreate({ name: NAME, visible: [], tenant });
    expect(got.ok).toBe(true);
    if (!got.ok) return;
    expect(got.code).toBe("ZZA5");
    expect(got.attempts).toBe(5);
  });

  it("NO REGRESSION: the AZ Supervisor, who can see the colliding rows, is unaffected", () => {
    // Their visible set already contains ZZA, so the very first proposal is free: one round-trip,
    // exactly as before this slice.
    const tenant = new Set(["ZZA"]);
    const got = playCreate({ name: NAME, visible: ["ZZA"], tenant });
    expect(got.ok).toBe(true);
    if (!got.ok) return;
    expect(got.attempts, "still a single insert").toBe(1);
    expect(got.code).toBe("ZZA2");
  });

  it("a first guess that is genuinely free still costs exactly one insert", () => {
    const got = playCreate({ name: "Wonder Travel", visible: [], tenant: new Set() });
    expect(got.ok).toBe(true);
    if (!got.ok) return;
    expect(got.attempts).toBe(1);
    expect(got.code).toBe("WON");
  });

  it("MUTATION — a code the operator TYPED is refused, never silently changed", () => {
    const tenant = new Set(["WGN"]);
    const got = playCreate({ name: "Wingon", visible: [], tenant, typedCode: "WGN" });
    expect(got.ok).toBe(false);
    if (got.ok) return;
    expect(got.message).toBe(PARTNER_CODE_TAKEN);
    expect(got.codeOnScreen, "the typed code is still the typed code").toBe("WGN");
    expect(got.attempts, "and it was attempted exactly once — no walk").toBe(1);
    expect(tenant.has("WGN2"), "nothing was created under a different code").toBe(false);
    expect(tenant.size).toBe(1);
  });

  it("MUTATION — the walk is capped, and the cap ends in a sentence", () => {
    const tenant = new Set(Array.from({ length: 200 }, (_, i) => (i === 0 ? "ZZA" : `ZZA${i + 1}`)));
    const got = playCreate({ name: NAME, visible: [], tenant });
    expect(got.ok).toBe(false);
    if (got.ok) return;
    expect(got.attempts).toBe(PARTNER_CODE_ATTEMPT_CAP);
    expect(got.message).toBe(PARTNER_CODE_EXHAUSTED);
    expect(got.message).toMatch(/type a short code yourself/i);
  });

  it("a DECIDED refusal that is not the collision is reported without driver text", () => {
    const got = playCreate({
      name: NAME, visible: [], tenant: new Set(),
      failWith: { code: "42501", message: 'new row violates row-level security policy for table "partner"' },
    });
    expect(got.ok).toBe(false);
    if (got.ok) return;
    expect(got.message).toBe(PARTNER_CREATE_REFUSED);
    expect(got.message).not.toMatch(/row-level security|policy|partner"/);
    expect(got.attempts, "a refusal is not retried").toBe(1);
  });

  it("MUTATION — a LOST answer throws and is never retried", () => {
    // No SQLSTATE ⇒ the row MAY exist. Retrying would create a second partner; calling it a
    // refusal would state "nothing was written", which nobody knows.
    expect(() => playCreate({
      name: NAME, visible: [], tenant: new Set(), failWith: { message: "fetch failed" },
    })).toThrow(PARTNER_CREATE_UNCONFIRMED);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   3 · THE ACTION AND THE SCREEN ARE WIRED THAT WAY
   ────────────────────────────────────────────────────────────────────────── */

describe("PKGC-01 · createPartner is wired to the database's answer", () => {
  it("returns a SaveResult instead of throwing the driver sentence", () => {
    expect(actions).toContain("export async function createPartner(input: CreatePartnerInput): Promise<SaveResult<string>>");
    expect(actions).toContain('from "@/lib/ui/saveResult"');
    expect(createSrc, "the success is returned as data").toMatch(/return\s+saved\(data\.id as string\)/);
  });

  it("MUTATION — the raw driver sentence can no longer reach the operator", () => {
    // This is the exact line that produced digest 714562137 as a bare HTTP 500.
    expect(createSrc, "the old raw transport is gone").not.toContain("throw new Error(error.message)");
    expect(createSrc).not.toContain("error.message");
  });

  it("MUTATION — the retry exists, is bounded, and is driven by the constraint", () => {
    expect(createSrc).toMatch(/isPartnerCodeConflict\(error\)/);
    expect(createSrc).toMatch(/attempt >= PARTNER_CODE_ATTEMPT_CAP/);
    expect(createSrc, "the refused code is remembered so the walk advances").toMatch(/taken\.add\(code\)/);
    expect(createSrc, "and the next proposal comes from the same pure suggester")
      .toMatch(/code = suggestPartnerCode\(input\.name, \[\.\.\.taken\]\)/);
  });

  it("MUTATION — a typed code is refused, an auto code is re-proposed", () => {
    expect(createSrc).toMatch(/const codeWasTyped = !!code;/);
    expect(createSrc).toMatch(/if \(codeWasTyped\) return refused\("INVALID_INPUT", PARTNER_CODE_TAKEN\)/);
    // The typed-code branch must come BEFORE the cap/advance, or a typed code would be walked.
    expect(createSrc.indexOf("codeWasTyped) return refused"))
      .toBeLessThan(createSrc.indexOf("taken.add(code)"));
  });

  it("MUTATION — a lost answer still throws, a decided one returns", () => {
    expect(createSrc).toMatch(/if \(isDecidedRefusal\(error\)\) return refused\("WRITE_REFUSED", PARTNER_CREATE_REFUSED\)/);
    expect(createSrc).toMatch(/throw new Error\(PARTNER_CREATE_UNCONFIRMED\)/);
  });

  it("the screen reads the refusal and keeps what was typed", () => {
    expect(client).toContain("const res = await createPartner({ ...f, countryCode: f.countryCode });");
    expect(client).toContain("if (!res.ok) { setMsg(res.message); return; }");
    // The reset must stay AFTER the refusal guard — a refused create may not wipe the form.
    expect(client.indexOf("if (!res.ok)")).toBeLessThan(client.indexOf('setF({ name: "", countryCode: null'));
    // ALPHA-002 ordering is untouched: create → refresh → push.
    expect(client.indexOf("await createPartner(")).toBeLessThan(client.indexOf("router.refresh()"));
    expect(client.indexOf("router.refresh()")).toBeLessThan(client.indexOf("router.push("));
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   4 · NOTHING ELSE MOVED
   ────────────────────────────────────────────────────────────────────────── */

describe("PKGC-01 · boundaries are exactly where they were", () => {
  it("MUTATION — visibility is NOT widened to find the colliding code", () => {
    // The fix must work WITHOUT seeing the other office's rows. Any of these would be a widening.
    for (const widening of ["service_role", "createAdminClient", "supabase/admin", "auth.admin", "SECURITY DEFINER"])
      expect(actions, `${widening} would read past the caller's office`).not.toContain(widening);
    // The read stays exactly the ordinary RLS-scoped one it always was.
    expect(createSrc).toContain('supabase.from("partner").select("code")');
    expect(createSrc, "no office or tenant filter was relaxed or added to reach other rows")
      .not.toMatch(/\.neq\("office_id"|\.or\(|is_admin|bypass/i);
  });

  it("the row is still stamped with the CALLER'S tenant and office, never a chosen one", () => {
    expect(createSrc).toContain("tenant_id: tenantId, office_id: officeId");
    expect(actions).toContain("const { supabase, userId, tenantId, officeId, role } = await context();");
    expect(createSrc, "office is never taken from client input").not.toMatch(/input\.office|officeId:\s*input\./);
  });

  it("MUTATION — no role gate was invented in app code; the database still decides", () => {
    // Authorization for partner writes lives in `partner_write` (0053/0066). Adding an app-side
    // role test here would be a second, drifting source of truth — and would be the wrong layer.
    expect(createSrc).not.toMatch(/role\s*===\s*"(admin|master|supervisor|regular|finance)"/);
    expect(createSrc).not.toMatch(/role\s*!==\s*"(admin|master|supervisor|regular|finance)"/);
    // The one role-dependent line that ALREADY existed is untouched (commercial figure gating).
    expect(createSrc).toContain("credit_limit: canSeePartnerPaymentTerms(role) ? (input.creditLimit ?? null) : null");
  });

  it("the pre-existing authored guards still throw exactly as they did", () => {
    expect(actions).toContain('if (!countryCode) throw new Error("Country is required.")');
    expect(actions).toContain("isValidCountryCode(countryCode)");
    expect(actions).toContain('if (!input.name?.trim()) throw new Error("Partner name is required.");');
    expect(actions).toContain('revalidatePath("/partners")');
  });

  it("createPartner still starts a partner with no commercial policy", () => {
    // The pin partnerPaymentS1 owns, re-stated here so this slice cannot break it silently.
    expect(createSrc).not.toContain("credit_days");
    expect(createSrc).not.toContain("payment_terms");
  });

  it("no operator-facing sentence carries database or framework text", () => {
    const sentences = [PARTNER_CODE_TAKEN, PARTNER_CODE_EXHAUSTED, PARTNER_CREATE_REFUSED, PARTNER_CREATE_UNCONFIRMED];
    for (const s of sentences) {
      expect(s.trim().length, "each sentence is real").toBeGreaterThan(20);
      for (const leak of ["constraint", "duplicate key", "sqlstate", "23505", "pgrst", "row-level security",
        "digest", "server components", "partner_tenant_id", "postgres", "supabase", "undefined", "null"])
        expect(s.toLowerCase(), `"${s.slice(0, 30)}…" leaks "${leak}"`).not.toContain(leak);
      expect(s.trim().endsWith("."), "each ends as a sentence").toBe(true);
    }
    // The one about a taken code must name the ACTION the operator can take.
    expect(PARTNER_CODE_TAKEN.toLowerCase()).toContain("choose another code");
  });

  it("the pure module stays pure, and this is an app-only slice", () => {
    // Scanned with COMMENTS STRIPPED. The docblock quotes the very SELECT that caused the bug, and
    // a purity rule that cannot tell an explanation from an executable line would either forbid
    // explaining the defect or, worse, be quietly reworded until it stopped meaning anything.
    const code = mod.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\n)\s*\/\/[^\n]*/g, "$1");
    expect(code, "the stripper must leave the real module behind").toContain("export function isPartnerCodeConflict");
    for (const banned of ["import ", "useState", "useEffect", "supabase", "revalidatePath", "new Date(", "Date.now("])
      expect(code, `codeConflict.ts must not contain "${banned}" in executable code`).not.toContain(banned);
    for (const ddl of ["alter table", "create table", "create policy", "drop policy", "grant "])
      for (const [name, src] of [["actions.ts", actions], ["codeConflict.ts", mod]] as const)
        expect(src.toLowerCase(), `${name} must carry no DDL`).not.toContain(ddl);
  });

  it("nothing invisible was smuggled into the new module", () => {
    const offenders: string[] = [];
    for (let i = 0; i < mod.length; i += 1) {
      const c = mod.codePointAt(i)!;
      const printable = c === 0x0a || c === 0x0d || c === 0x09 || (c >= 0x20 && c <= 0x7e);
      const allowed = [0x2013, 0x2014, 0x2026].includes(c);
      if (!printable && !allowed) offenders.push(`${i}:U+${c.toString(16).toUpperCase()}`);
    }
    expect(offenders, "every byte must be one a reviewer can see").toEqual([]);
  });
});
