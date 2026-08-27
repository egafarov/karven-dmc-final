/**
 * SEC-01 — `anon` must not be able to EXECUTE public.get_itinerary_readview(text, uuid).
 *
 * Pure source-pin tests: NO database, NO staging, NO production. The source of truth is the
 * committed migration set under supabase/migrations plus the committed application source.
 * There is no SQL runtime in this suite (vitest `environment: "node"`, no `@/` alias, and
 * "use server" modules cannot be imported), so privileges are proven from the migration TEXT —
 * the same way every other DB guarantee in this repository is pinned.
 *
 * What these tests establish:
 *   §1 the exact signature and security mode of the function, and that 0059 is its only definition;
 *   §2 0081 revokes EXECUTE from `anon` on that exact signature;
 *   §3 `authenticated` keeps EXECUTE and nothing else is revoked (service_role's Supabase
 *      default-privileges grant is neither added nor removed);
 *   §4 0081 is narrow: two DCL statements, one signature, no DDL, no DML, no other function;
 *   §5 the function body and output shape are untouched — 0059 is byte-identical;
 *   §6 no unauthenticated route depends on the function;
 *   §7 SEC-01 adds exactly one migration.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, "../../..");
const MIG_DIR = resolve(APP, "supabase", "migrations");
const SRC = resolve(APP, "src");

const FIX = "0081_itinerary_readview_anon_revoke.sql";
const SIG = "public.get_itinerary_readview(text, uuid)";

const readMig = (name: string) => readFileSync(join(MIG_DIR, name), "utf8");
const migrations = () => readdirSync(MIG_DIR).filter((f) => f.endsWith(".sql")).sort();

/**
 * Comment lines are PROSE. A scan that cannot tell prose from code gets its subject reworded
 * until the scan means nothing — this repository has been bitten by that four times. Every
 * "0081 does / does not do X" assertion below therefore runs on comment-stripped source.
 */
const stripSql = (sql: string) =>
  sql.split(/\r?\n/).filter((l) => !l.trimStart().startsWith("--")).join("\n");

const MIG = readMig(FIX);
const CODE = stripSql(MIG);
/** Executable statements, semicolon-terminated, whitespace-collapsed. */
const STATEMENTS = CODE.split(";").map((s) => s.trim().replace(/\s+/g, " ")).filter(Boolean);

/* ─────────────────────────────────────────────────────────────────────────────
   1 · THE EXACT SIGNATURE AND SECURITY MODE
   ────────────────────────────────────────────────────────────────────────── */
describe("SEC-01 §1 — the function under repair is identified exactly", () => {
  it("0059 is the ONLY migration that defines it, and defines it once", () => {
    const definers = migrations().filter((f) =>
      stripSql(readMig(f)).includes("function public.get_itinerary_readview")
      && /create\s+(or\s+replace\s+)?function\s+public\.get_itinerary_readview/.test(stripSql(readMig(f))));
    expect(definers).toEqual(["0059_itinerary_contribution.sql"]);
    const c59 = stripSql(readMig("0059_itinerary_contribution.sql"));
    expect((c59.match(/create\s+or\s+replace\s+function\s+public\.get_itinerary_readview/g) ?? []).length).toBe(1);
  });

  it("its one signature is (p_object_type text, p_object_id uuid) and it is SECURITY DEFINER", () => {
    const c59 = stripSql(readMig("0059_itinerary_contribution.sql"));
    expect(c59).toContain(
      "create or replace function public.get_itinerary_readview(p_object_type text, p_object_id uuid)");
    const head = c59.slice(
      c59.indexOf("create or replace function public.get_itinerary_readview"),
      c59.indexOf("declare", c59.indexOf("create or replace function public.get_itinerary_readview")),
    ).replace(/\s+/g, " ");
    expect(head).toContain("returns jsonb language plpgsql stable security definer set search_path to 'public'");
  });

  it("0059's own closing pattern — the defect being corrected — is still on record", () => {
    const c59 = stripSql(readMig("0059_itinerary_contribution.sql"));
    // `from public` alone. This is precisely what leaves Supabase's explicit `anon` ACL entry in
    // place; 0081 exists because of this line, so the line must stay visible to the reader.
    expect(c59).toContain(`revoke all on function ${SIG} from public;`);
    expect(c59).toContain(`grant execute on function ${SIG} to authenticated;`);
    expect(c59).not.toMatch(/revoke[^;]*get_itinerary_readview[^;]*\banon\b/);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   2 · ANON EXECUTE IS REVOKED
   ────────────────────────────────────────────────────────────────────────── */
describe("SEC-01 §2 — anon loses EXECUTE on the exact signature", () => {
  it("0081 exists and revokes execute from anon on that signature, verbatim", () => {
    expect(existsSync(join(MIG_DIR, FIX))).toBe(true);
    expect(CODE).toContain(`revoke execute on function ${SIG} from anon;`);
  });

  it("the revoke names the exact signature — a neighbouring one would not satisfy it", () => {
    const revokes = STATEMENTS.filter((s) => /^revoke\b/i.test(s));
    expect(revokes).toEqual([`revoke execute on function ${SIG} from anon`]);
  });

  it("nothing in 0081 hands EXECUTE back to anon", () => {
    expect(CODE).not.toMatch(/grant[^;]*\banon\b/i);
  });

  it("the revoke is executed, not merely described in the header prose", () => {
    // The rollback block is a comment and MUST contain `to anon` — that is the restore statement.
    // The distinction between the two is exactly what stripSql() buys us, so assert both halves.
    expect(MIG).toContain(`-- grant execute on function ${SIG} to anon;`);
    expect(CODE).not.toContain(`grant execute on function ${SIG} to anon;`);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   3 · THE ROLES THAT MUST KEEP ACCESS, KEEP IT
   ────────────────────────────────────────────────────────────────────────── */
describe("SEC-01 §3 — authenticated and service_role are not collateral damage", () => {
  it("authenticated is re-affirmed, in the same statement shape 0059 used", () => {
    expect(CODE).toContain(`grant execute on function ${SIG} to authenticated;`);
    const grants = STATEMENTS.filter((s) => /^grant\b/i.test(s));
    expect(grants).toEqual([`grant execute on function ${SIG} to authenticated`]);
  });

  it("every revoke in 0081 targets `anon` and no one else", () => {
    for (const s of STATEMENTS.filter((r) => /^revoke\b/i.test(r))) {
      const after = s.slice(s.toLowerCase().lastIndexOf(" from ") + 6).trim();
      expect(`${s} -> [${after}]`).toBe(`${s} -> [anon]`);
    }
  });

  it("neither `authenticated`, `service_role` nor `public` is revoked anywhere in 0081", () => {
    // Match the ROLE LIST, not the whole statement: `public` is also the schema qualifier of the
    // function itself, so a naive /\bpublic\b/ over the statement would always be true and the
    // assertion would say nothing. Roles are what follow the final ` from `.
    const revokedRoles = STATEMENTS
      .filter((s) => /^revoke\b/i.test(s))
      .flatMap((s) => s.slice(s.toLowerCase().lastIndexOf(" from ") + 6).split(",").map((r) => r.trim()));
    expect(revokedRoles).toEqual(["anon"]);
    for (const role of ["authenticated", "service_role", "public"]) {
      expect(`revoked ${role}: ${revokedRoles.includes(role)}`).toBe(`revoked ${role}: false`);
    }
  });

  it("service_role's default-privileges grant is deliberately left alone — 0081 never names it", () => {
    expect(CODE).not.toMatch(/\bservice_role\b/);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   4 · NARROWNESS — ONE SIGNATURE, TWO STATEMENTS, NO DDL, NO DML
   ────────────────────────────────────────────────────────────────────────── */
describe("SEC-01 §4 — 0081 is a privilege change and nothing else", () => {
  it("its executable body is exactly begin / revoke / grant / commit", () => {
    expect(STATEMENTS).toEqual([
      "begin",
      `revoke execute on function ${SIG} from anon`,
      `grant execute on function ${SIG} to authenticated`,
      "commit",
    ]);
  });

  it("every `on function` clause in 0081 names the one signature under repair", () => {
    const targets = [...CODE.matchAll(/on\s+function\s+([^\s;]+\s*\([^)]*\))/gi)]
      .map((m) => m[1].replace(/\s+/g, " ").trim());
    expect(new Set(targets)).toEqual(new Set([SIG]));
    expect(targets.length).toBe(2);
  });

  it("no unrelated function, table or policy is mentioned in executable SQL", () => {
    for (const other of [
      "cancel_invoice", "correct_reservation", "document_brand_id", "set_partner_languages",
      "assert_partner_binding_visible", "itinerary_contribution", "reservation", "quotation", "partner",
    ]) {
      expect(`${other}: ${CODE.includes(other)}`).toBe(`${other}: false`);
    }
  });

  it("it creates, replaces, drops and alters nothing, and writes no data", () => {
    const c = CODE.toLowerCase();
    for (const forbidden of [
      "create ", "replace ", "drop ", "alter ", "insert into", "update ", "delete from",
      "truncate", "copy ", "security definer", "row level security", "policy",
    ]) {
      expect(`${forbidden}: ${c.includes(forbidden)}`).toBe(`${forbidden}: false`);
    }
  });

  it("it is one transaction and carries a rollback block that restores the prior state exactly", () => {
    expect((MIG.match(/^begin;$/gm) ?? []).length).toBe(1);
    expect((MIG.match(/^commit;$/gm) ?? []).length).toBe(1);
    const rb = MIG.slice(MIG.indexOf("ROLLBACK BLOCK"), MIG.indexOf("begin;"));
    expect(rb).toContain(`grant execute on function ${SIG} to anon;`);
  });

  it("nothing invisible was smuggled into the migration", () => {
    const offenders = [...MIG].filter((ch) =>
      /[\p{Cf}\p{Cc}\p{Co}\p{Cs}]/u.test(ch) && ch !== "\n" && ch !== "\r" && ch !== "\t");
    expect(offenders.map((c) => c.codePointAt(0)?.toString(16)).join(",")).toBe("");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   5 · THE FUNCTION BODY AND OUTPUT SHAPE ARE UNTOUCHED
   ────────────────────────────────────────────────────────────────────────── */
describe("SEC-01 §5 — behaviour is not being changed, only privilege", () => {
  it("0059 is byte-identical to the version production already runs", () => {
    // Applied migrations are immutable. Editing 0059 is how a 'privilege-only' slice would
    // silently become a behaviour change, so the whole file is pinned rather than a fragment.
    // Hashed with LF endings so a CRLF checkout on Windows and an LF checkout in CI agree.
    const lf = readMig("0059_itinerary_contribution.sql").replace(/\r\n/g, "\n");
    expect(createHash("sha256").update(lf, "utf8").digest("hex"))
      .toBe("8d486ab4c1ddf6ec009b95c2d5e27ee8d6cf07eac21bd16ad630b52d9295ffe2");
  });

  it("the read-view still returns its whitelist and still refuses money keys", () => {
    const c59 = stripSql(readMig("0059_itinerary_contribution.sql"));
    const body = c59.slice(
      c59.indexOf("create or replace function public.get_itinerary_readview"),
      c59.indexOf(`revoke all on function ${SIG}`),
    );
    expect(body.length).toBeGreaterThan(1000);
    // A plain includes("'stays'") would be satisfied by the INPUT path `r.snapshot->'stays'` even
    // after the OUTPUT key had been renamed — proven by mutation M4, which survived that form of
    // the pin. A built key is `'key', <value>`; a json path argument is `->'key','[]'::jsonb`.
    // Requiring a non-`>` before the quote and a space after the comma keeps only the build sites.
    for (const key of ["objectType", "code", "title", "status", "startDate", "endDate",
      "stays", "program", "days", "contributions"]) {
      expect(`${key} built: ${new RegExp(`[^>]'${key}', `).test(body)}`).toBe(`${key} built: true`);
    }
    for (const money of ["cost", "sell", "markup", "commission", "invoice", "payment", "fx", "tier"]) {
      expect(`${money}: ${new RegExp(`'[A-Za-z]*${money}`, "i").test(body)}`).toBe(`${money}: false`);
    }
    // and the fail-closed tenant gate the residual-risk argument in 0081's header rests on
    expect(body.replace(/\s+/g, " "))
      .toContain("if not found or (obj.tenant_id is distinct from private.auth_tenant_id()) then");
  });

  it("no source file changes how the read-view is called", () => {
    const actions = readFileSync(resolve(SRC, "app", "itinerary-contributions", "actions.ts"), "utf8");
    expect(actions).toContain('supabase.rpc("get_itinerary_readview", {');
    expect(actions).toContain("p_object_type: t, p_object_id: id,");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   6 · NO UNAUTHENTICATED ROUTE DEPENDS ON THE FUNCTION
   ────────────────────────────────────────────────────────────────────────── */
const tsFiles = (dir: string, acc: string[] = []): string[] => {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name === ".next") continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) tsFiles(p, acc);
    else if (/\.(ts|tsx)$/.test(e.name)) acc.push(p);
  }
  return acc;
};
const relSrc = (p: string) => p.slice(SRC.length + 1).split("\\").join("/");
const ALL_TS = tsFiles(SRC);
const MENTIONS = ALL_TS.filter((p) => readFileSync(p, "utf8").includes("get_itinerary_readview"));

describe("SEC-01 §6 — the only caller is a signed-in server action", () => {
  it("exactly one non-test module CALLS the RPC, and it is the itinerary-contributions action", () => {
    const callers = MENTIONS
      .filter((p) => !/\.test\.tsx?$/.test(p))
      .filter((p) => /rpc\(\s*"get_itinerary_readview"/.test(readFileSync(p, "utf8")));
    expect(callers.map(relSrc)).toEqual(["app/itinerary-contributions/actions.ts"]);
  });

  it("that module is a server action, and the call is behind actionContext()", () => {
    const actions = readFileSync(resolve(SRC, "app", "itinerary-contributions", "actions.ts"), "utf8");
    expect(actions.trimStart().startsWith('"use server"')).toBe(true);
    const fn = actions.slice(actions.indexOf("export async function getItineraryReadview"));
    const ctx = fn.indexOf("await actionContext()");
    const rpc = fn.indexOf('rpc("get_itinerary_readview"');
    expect(`ctx=${ctx > -1} rpc=${rpc > -1} ordered=${ctx > -1 && rpc > ctx}`)
      .toBe("ctx=true rpc=true ordered=true");
    // actionContext() is the authentication gate: no session, no call.
    const ac = readFileSync(resolve(SRC, "lib", "supabase", "actionContext.ts"), "utf8");
    expect(ac).toContain("const { data: { user } } = await supabase.auth.getUser();");
    expect(ac).toContain('if (!user) throw new Error("Not signed in.");');
  });

  it("no client component and no route handler reaches the function", () => {
    for (const p of MENTIONS) {
      const txt = readFileSync(p, "utf8");
      expect(`${relSrc(p)} use client: ${/^\s*["']use client["']/m.test(txt)}`)
        .toBe(`${relSrc(p)} use client: false`);
      expect(`${relSrc(p)} is route handler: ${/(^|\/)route\.tsx?$/.test(relSrc(p))}`)
        .toBe(`${relSrc(p)} is route handler: false`);
    }
  });

  it("the itinerary-contributions segment exposes no page and no endpoint at all", () => {
    expect(readdirSync(resolve(SRC, "app", "itinerary-contributions"))).toEqual(["actions.ts"]);
  });

  it("no route handler mentions it, and the anon-key edge proxy cannot reach it", () => {
    const handlers = ALL_TS.filter((p) => /(^|\/)route\.tsx?$/.test(relSrc(p)));
    for (const p of handlers) {
      expect(`${relSrc(p)}: ${readFileSync(p, "utf8").includes("get_itinerary_readview")}`)
        .toBe(`${relSrc(p)}: false`);
    }
    // Next.js 16 renamed `middleware` to `proxy`. src/proxy.ts is the ONE edge entry point and it
    // matters here more than a route handler would: it constructs a Supabase client on the
    // PUBLISHABLE (anon) key on every single request — precisely the identity 0081 closes. It must
    // therefore issue no RPC at all, and neither must the helper it delegates to.
    expect(existsSync(resolve(SRC, "proxy.ts"))).toBe(true);
    for (const legacy of [resolve(SRC, "middleware.ts"), resolve(APP, "middleware.ts"), resolve(APP, "proxy.ts")]) {
      const label = legacy.slice(APP.length + 1);
      expect(`${label}: ${existsSync(legacy)}`).toBe(`${label}: false`);
    }
    for (const edge of ["proxy.ts", "lib/supabase/middleware.ts"]) {
      const txt = readFileSync(resolve(SRC, ...edge.split("/")), "utf8");
      expect(`${edge} rpc: ${txt.includes(".rpc(")}`).toBe(`${edge} rpc: false`);
      expect(`${edge} readview: ${txt.includes("get_itinerary_readview")}`).toBe(`${edge} readview: false`);
    }
    expect(readFileSync(resolve(SRC, "proxy.ts"), "utf8")).toContain("return updateSession(request);");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   7 · SEC-01 ADDS EXACTLY ONE MIGRATION
   ────────────────────────────────────────────────────────────────────────── */
describe("SEC-01 §7 — one migration, registered", () => {
  it("SEC-01 owns exactly one file above 0080 — every other one is registered by name", () => {
    // Was the bare "0081 is the only file above 0080". SEC-02 legitimately took 0082, so this
    // becomes a REGISTER in the same house style as the other slice guards: name every file above
    // 0080 with its owning slice. A SECOND migration from SEC-01 would still be unnamed and still
    // fail, which is the entire claim this test makes.
    expect(migrations().filter((f) => Number(f.slice(0, 4)) > 80)).toEqual([
      FIX,                                    // SEC-01 — this slice's one and only migration.
      "0082_old_write_rpcs_anon_revoke.sql",  // SEC-02 — anon revoke on the four write RPCs. NOT SEC-01.
      "0083_hotel_catalogue_role_write.sql",  // HOTEL-RLS-01 — hotel catalogue write RLS. NOT SEC-01.
      "0084_hotel_catalogue_audit.sql", // HOTEL-AUDIT-01 — hotel catalogue audit trail. NOT SEC-01.
    ]);
  });

  it("the numbering has no duplicates, and SEC-01 did not raise the ceiling past its register", () => {
    const nums = migrations().map((f) => Number(f.slice(0, 4)));
    const registered = migrations().filter((f) => Number(f.slice(0, 4)) > 80).map((f) => Number(f.slice(0, 4)));
    expect(Math.max(...nums)).toBe(Math.max(...registered));
    expect(new Set(nums).size).toBe(nums.length);
  });
});
