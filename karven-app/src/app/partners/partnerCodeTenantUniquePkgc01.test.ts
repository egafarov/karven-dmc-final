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
  isPartnerCodeConflict, isDecidedRefusal, insertWithFreeCode,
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

// ADDENDUM (REVIZOR MINOR-1). This section used to run a TRANSCRIPT of the loop written in this
// file. It was correct, which was the problem: four mutations of the SHIPPED loop — dropping the `!`
// from the conflict check, making `taken.add(code)` dead, moving it after the next proposal, and
// starting the attempt counter at 0 — all left it green. The loop now lives in the pure module and
// what follows CALLS IT. The only thing still written here is the fake database.
//
// Why not import `createPartner` itself: it imports `@/lib/...` and the vitest config resolves no
// `@/` alias, so importing the action would mean editing `vitest.config.ts` — a config change this
// addendum may not make. Moving the loop is what makes real execution possible without one; what
// stays in the action is the row it writes and the wording of each outcome, and §3 pins those.

/** A fake tenant. `visible` is what the caller's RLS-scoped read returns; `tenant` is what the
 *  UNIQUE constraint actually knows — deliberately a superset, because that gap IS the bug. */
function fakeInsert(tenant: Set<string>, failWith?: { code?: string; message: string }) {
  const proposed: string[] = [];
  const insert = async (code: string) => {
    proposed.push(code);
    if (failWith) return { data: null, error: failWith };
    if (tenant.has(code)) return { data: null, error: conflict() };
    tenant.add(code);
    return { data: `id-for-${code}`, error: null };
  };
  return { insert, proposed };
}

/** Drives the SHIPPED loop exactly as `createPartner` does. */
function run(o: { name: string; visible?: string[]; tenant: Set<string>; typedCode?: string; cap?: number; failWith?: { code?: string; message: string } }) {
  const seen = (o.visible ?? []).map((c) => c.toUpperCase());
  const typed = (o.typedCode ?? "").toUpperCase();
  const { insert, proposed } = fakeInsert(o.tenant, o.failWith);
  return insertWithFreeCode<string>({
    firstCode: typed || suggestPartnerCode(o.name, seen),
    codeWasTyped: !!typed,
    seen,
    nextCode: (taken) => suggestPartnerCode(o.name, taken),
    insert,
    attemptCap: o.cap,
  }).then((outcome) => ({ outcome, proposed }));
}

describe("PKGC-01 · the create, end to end (the shipped loop, executed)", () => {
  const NAME = "ZZ ALPHA TEST GE PKGC01";   // → base code "ZZA", the exact repro

  it("THE BUG: a GE Master collides with a code they cannot see — and now succeeds", async () => {
    // The tenant already holds ZZA, in an office this Master cannot read. Their SELECT returns
    // nothing, so the first proposal is exactly the code that is taken.
    // KILLS M1: with the `!` dropped, the collision falls into the not-ours branch and refuses.
    const tenant = new Set(["ZZA"]);
    const { outcome, proposed } = await run({ name: NAME, tenant });
    expect(outcome.kind, "the partner is created").toBe("created");
    if (outcome.kind !== "created") return;
    expect(outcome.attempts, "one collision, then one more proposal").toBe(2);
    expect(outcome.code, "and the code it settled on is a free one").toBe("ZZA2");
    expect(outcome.data).toBe("id-for-ZZA2");
    expect(proposed, "exactly these two codes were sent").toEqual(["ZZA", "ZZA2"]);
    expect(tenant.has("ZZA2")).toBe(true);
  });

  it("MUTATION — the walk NEVER proposes the same code twice", async () => {
    // KILLS M5 (the add is dead) and M10 (the add moves after the next proposal): both leave the
    // suggester looking at a stale set, so it hands back the code that was just refused, forever.
    const tenant = new Set(["ZZA", "ZZA2", "ZZA3", "ZZA4"]);
    const { outcome, proposed } = await run({ name: NAME, tenant });
    expect(outcome.kind).toBe("created");
    if (outcome.kind !== "created") return;
    expect(outcome.code).toBe("ZZA5");
    expect(outcome.attempts).toBe(5);
    expect(proposed).toEqual(["ZZA", "ZZA2", "ZZA3", "ZZA4", "ZZA5"]);
    expect(new Set(proposed).size, "every proposal is a NEW code").toBe(proposed.length);
  });

  it("NO REGRESSION: the AZ Supervisor, who can see the colliding rows, is unaffected", async () => {
    // Their visible set already contains ZZA, so the very first proposal is free: one round-trip,
    // exactly as before this slice.
    const tenant = new Set(["ZZA"]);
    const { outcome, proposed } = await run({ name: NAME, visible: ["ZZA"], tenant });
    expect(outcome.kind).toBe("created");
    if (outcome.kind !== "created") return;
    expect(outcome.attempts, "still a single insert").toBe(1);
    expect(outcome.code).toBe("ZZA2");
    expect(proposed).toEqual(["ZZA2"]);
  });

  it("a first guess that is genuinely free still costs exactly one insert", async () => {
    const { outcome, proposed } = await run({ name: "Wonder Travel", tenant: new Set() });
    expect(outcome.kind).toBe("created");
    if (outcome.kind !== "created") return;
    expect(outcome.attempts).toBe(1);
    expect(outcome.code).toBe("WON");
    expect(proposed).toEqual(["WON"]);
  });

  it("MUTATION — a code the operator TYPED is refused, never silently changed", async () => {
    const tenant = new Set(["WGN"]);
    const { outcome, proposed } = await run({ name: "Wingon", tenant, typedCode: "WGN" });
    expect(outcome.kind).toBe("typed_code_taken");
    if (outcome.kind !== "typed_code_taken") return;
    expect(outcome.code, "the typed code is still the typed code").toBe("WGN");
    expect(outcome.attempts, "and it was attempted exactly once — no walk").toBe(1);
    expect(proposed, "nothing else was ever proposed").toEqual(["WGN"]);
    expect(tenant.size, "nothing was created under a different code").toBe(1);
  });

  it("MUTATION — the cap is the number of inserts actually made", async () => {
    // KILLS M12: starting the counter at 0 spends CAP+1 round-trips before giving up.
    const tenant = new Set(Array.from({ length: 200 }, (_, i) => (i === 0 ? "ZZA" : `ZZA${i + 1}`)));
    const { outcome, proposed } = await run({ name: NAME, tenant });
    expect(outcome.kind).toBe("exhausted");
    if (outcome.kind !== "exhausted") return;
    expect(outcome.attempts).toBe(PARTNER_CODE_ATTEMPT_CAP);
    expect(proposed.length, "exactly CAP inserts, not one more").toBe(PARTNER_CODE_ATTEMPT_CAP);
  });

  it("the cap is honoured at a small value too, so the number is not baked in", async () => {
    const tenant = new Set(Array.from({ length: 50 }, (_, i) => (i === 0 ? "ZZA" : `ZZA${i + 1}`)));
    const { outcome, proposed } = await run({ name: NAME, tenant, cap: 3 });
    expect(outcome.kind).toBe("exhausted");
    if (outcome.kind !== "exhausted") return;
    expect(outcome.attempts).toBe(3);
    expect(proposed).toEqual(["ZZA", "ZZA2", "ZZA3"]);
  });

  it("MUTATION — a DECIDED refusal that is not the collision is never retried", async () => {
    // KILLS M1 from the other side: with the `!` dropped, an unrelated refusal enters the walk and
    // is re-sent until the cap.
    const { outcome, proposed } = await run({
      name: NAME, tenant: new Set(),
      failWith: { code: "42501", message: 'new row violates row-level security policy for table "partner"' },
    });
    expect(outcome.kind).toBe("write_refused");
    expect(outcome.attempts, "a refusal is not retried").toBe(1);
    expect(proposed.length).toBe(1);
  });

  it("MUTATION — a LOST answer is reported as unconfirmed and never retried", async () => {
    // No SQLSTATE ⇒ the row MAY exist. Retrying would create a second partner; calling it a
    // refusal would state "nothing was written", which nobody knows.
    const { outcome, proposed } = await run({
      name: NAME, tenant: new Set(), failWith: { message: "fetch failed" },
    });
    expect(outcome.kind).toBe("unconfirmed");
    expect(outcome.attempts).toBe(1);
    expect(proposed.length, "a lost answer is never re-sent").toBe(1);
  });

  it("the operator-facing sentence for each outcome is the authored one", () => {
    // The mapping itself lives in the action (pinned in §3); these are the words it maps onto.
    expect(PARTNER_CODE_TAKEN).toMatch(/choose another code/i);
    expect(PARTNER_CODE_EXHAUSTED).toMatch(/type a short code yourself/i);
    expect(PARTNER_CREATE_REFUSED).not.toMatch(/row-level security|policy|partner"/);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   3 · THE ACTION AND THE SCREEN ARE WIRED THAT WAY
   ────────────────────────────────────────────────────────────────────────── */

describe("PKGC-01 · createPartner is wired to the database's answer", () => {
  it("returns a SaveResult instead of throwing the driver sentence", () => {
    expect(actions).toContain("export async function createPartner(input: CreatePartnerInput): Promise<SaveResult<string>>");
    expect(actions).toContain('from "@/lib/ui/saveResult"');
    expect(createSrc, "the success is returned as data").toMatch(/return\s+saved\(outcome\.data\)/);
  });

  it("MUTATION — the raw driver sentence can no longer reach the operator", () => {
    // This is the exact line that produced digest 714562137 as a bare HTTP 500.
    expect(createSrc, "the old raw transport is gone").not.toContain("throw new Error(error.message)");
    expect(createSrc).not.toContain("error.message");
  });

  it("the action delegates the walk to the executed module, and re-implements none of it", () => {
    // ADDENDUM: the loop is no longer inline, so these pins say WHO decides rather than HOW. The
    // how is executed in §2 against the shipped function.
    expect(createSrc).toMatch(/await insertWithFreeCode<string>\(\{/);
    expect(createSrc, "the visible codes are still only a first guess")
      .toContain('supabase.from("partner").select("code")');
    expect(createSrc).toMatch(/nextCode: \(taken\) => suggestPartnerCode\(input\.name, taken\)/);
    // No second copy of the loop may grow back inside the action.
    for (const reimplementation of ["for (let attempt", "while (", "isPartnerCodeConflict(", "taken.add("])
      expect(createSrc, `${reimplementation} would be a second, drifting copy of the walk`)
        .not.toContain(reimplementation);
  });

  it("MUTATION — every outcome maps to its own authored sentence, and the mapping is total", () => {
    expect(createSrc).toMatch(/const codeWasTyped = !!code;/);
    expect(createSrc).toMatch(/outcome\.kind === "created"/);
    expect(createSrc).toMatch(/if \(outcome\.kind === "typed_code_taken"\) return refused\("INVALID_INPUT", PARTNER_CODE_TAKEN\)/);
    expect(createSrc).toMatch(/if \(outcome\.kind === "exhausted"\) return refused\("WRITE_REFUSED", PARTNER_CODE_EXHAUSTED\)/);
    expect(createSrc).toMatch(/if \(outcome\.kind === "write_refused"\) return refused\("WRITE_REFUSED", PARTNER_CREATE_REFUSED\)/);
    // The five kinds the module can return are all handled; `unconfirmed` is the fall-through.
    expect(createSrc).toMatch(/throw new Error\(PARTNER_CREATE_UNCONFIRMED\)/);
    // …and only a CREATED outcome revalidates the directory.
    expect(createSrc.indexOf('outcome.kind === "created"'))
      .toBeLessThan(createSrc.indexOf('revalidatePath("/partners")'));
  });

  it("the module still exposes exactly the five outcome kinds the action maps", () => {
    for (const kind of ["created", "typed_code_taken", "exhausted", "write_refused", "unconfirmed"])
      expect(mod, `the module must be able to report "${kind}"`).toContain(`kind: "${kind}"`);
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
    // The DR-B lesson: a module that READ as "join on nothing" while BEHAVING as "join on a
    // separator", because the tooling had written raw control characters into empty strings.
    //
    // Classified by Unicode CATEGORY rather than an allowlist of code points. An allowlist has to be
    // extended every time someone writes an em dash or a box-drawing rule, and a rule that must be
    // widened to let ordinary prose through is a rule that will eventually be widened until it lets
    // the dangerous byte through too. Cf/Cc/Co/Cs is exactly the set with no visible glyph —
    // zero-width joiners, bidi overrides, BOMs, control codes — which is exactly the hazard.
    const offenders: string[] = [];
    for (const ch of mod) {
      if (ch === "\n" || ch === "\r" || ch === "\t") continue;
      if (/[\p{Cf}\p{Cc}\p{Co}\p{Cs}]/u.test(ch))
        offenders.push(`U+${ch.codePointAt(0)!.toString(16).toUpperCase()}`);
    }
    expect(offenders, "every character must be one a reviewer can see").toEqual([]);
    // …and the check must be able to fail. The probe character is BUILT FROM ITS CODE POINT, never
    // pasted: writing a literal zero-width space here would put the very thing this test forbids
    // into the file that forbids it, invisible to the next reviewer.
    const zeroWidthSpace = String.fromCharCode(0x200b);
    expect(/[\p{Cf}\p{Cc}\p{Co}\p{Cs}]/u.test(zeroWidthSpace), "the detector works").toBe(true);
  });
});
