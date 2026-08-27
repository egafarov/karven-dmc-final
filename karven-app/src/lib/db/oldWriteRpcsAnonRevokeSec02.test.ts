/**
 * SEC-02 — `anon` must not be able to EXECUTE the four pre-0065 write RPCs:
 *   public.cancel_invoice(uuid, text)
 *   public.correct_reservation_cost(uuid, jsonb, text)
 *   public.correct_reservation_commission(uuid, jsonb, text)
 *   public.correct_reservation_segment(uuid, jsonb, text)
 *
 * Pure source-pin tests: NO database, NO staging, NO production. There is no SQL runtime in this
 * suite (vitest `environment: "node"`, no `@/` alias, "use server" modules cannot be imported), so
 * privileges are proven from the migration TEXT — the same way every other DB guarantee here is.
 *
 *   §1 the four exact signatures, one definition each, and SECURITY INVOKER (not DEFINER);
 *   §2 0082 revokes EXECUTE from `anon` for exactly those four — not three, not five;
 *   §3 `authenticated` keeps EXECUTE on all four; `service_role` is never named;
 *   §4 narrowness: ten statements, no blanket schema grant, no DDL, no DML;
 *   §5 0081 and get_itinerary_readview are not touched by this slice;
 *   §6 no unrelated function's privileges change;
 *   §7 no unauthenticated route depends on the four;
 *   §8 SEC-02 adds exactly one migration.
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

const FIX = "0082_old_write_rpcs_anon_revoke.sql";

/** The four, in the order they are written, each with the migration that defines it. */
const TARGETS = [
  { sig: "public.cancel_invoice(uuid, text)", def: "0038_invoice_cancel_reissue.sql", params: "(p_invoice_id uuid, p_reason text)", table: "public.invoice",
    cols: ["status", "cancel_reason", "updated_at"] },
  { sig: "public.correct_reservation_cost(uuid, jsonb, text)", def: "0039_correction_reason_rpcs.sql", params: "(p_id uuid, p_patch jsonb, p_reason text)", table: "public.reservation_cost",
    cols: ["amount", "expected_amount", "description", "category", "currency", "status", "cost_date", "supplier_id", "office_id", "variance_reason", "note"] },
  { sig: "public.correct_reservation_commission(uuid, jsonb, text)", def: "0039_correction_reason_rpcs.sql", params: "(p_id uuid, p_patch jsonb, p_reason text)", table: "public.reservation_commission",
    cols: ["amount", "description", "source", "currency", "status", "note"] },
  { sig: "public.correct_reservation_segment(uuid, jsonb, text)", def: "0039_correction_reason_rpcs.sql", params: "(p_id uuid, p_patch jsonb, p_reason text)", table: "public.reservation_segment",
    cols: ["segment_sell", "currency", "label", "country", "note"] },
] as const;

/** Split a SQL SET clause on top-level commas — the value expressions contain commas inside (). */
const topLevelSplit = (s: string): string[] => {
  const out: string[] = [];
  let depth = 0, buf = "";
  for (const ch of s) {
    if (ch === "(") depth += 1;
    if (ch === ")") depth -= 1;
    if (ch === "," && depth === 0) { out.push(buf); buf = ""; continue; }
    buf += ch;
  }
  if (buf.trim()) out.push(buf);
  return out;
};

const readMig = (name: string) => readFileSync(join(MIG_DIR, name), "utf8");
const migrations = () => readdirSync(MIG_DIR).filter((f) => f.endsWith(".sql")).sort();

/**
 * Comment lines are PROSE. A scan that cannot tell prose from code gets its subject reworded until
 * the scan means nothing — this repository has been bitten by that repeatedly, most recently in
 * SEC-01. Every "0082 does / does not do X" assertion below runs on comment-stripped source.
 */
const stripSql = (sql: string) =>
  sql.split(/\r?\n/).filter((l) => !l.trimStart().startsWith("--")).join("\n");

const MIG = readMig(FIX);
const CODE = stripSql(MIG);
/** Executable statements, semicolon-terminated, whitespace-collapsed. */
const STATEMENTS = CODE.split(";").map((s) => s.trim().replace(/\s+/g, " ")).filter(Boolean);
/** The role list of a GRANT/REVOKE is what follows the final ` to ` / ` from `. */
const roleList = (s: string, kw: " to " | " from ") =>
  s.slice(s.toLowerCase().lastIndexOf(kw) + kw.length).split(",").map((r) => r.trim());

/* ─────────────────────────────────────────────────────────────────────────────
   1 · THE FOUR EXACT SIGNATURES, AND THEIR SECURITY MODE
   ────────────────────────────────────────────────────────────────────────── */
describe("SEC-02 §1 — the four functions under repair are identified exactly", () => {
  it("each is defined exactly once, in exactly one migration", () => {
    for (const t of TARGETS) {
      const name = t.sig.slice(0, t.sig.indexOf("("));
      const definers = migrations().filter((f) =>
        new RegExp(`create\\s+or\\s+replace\\s+function\\s+${name.replace(".", "\\.")}\\s*\\(`).test(stripSql(readMig(f))));
      expect(`${name} defined in: ${definers.join(", ")}`).toBe(`${name} defined in: ${t.def}`);
      const c = stripSql(readMig(t.def));
      expect((c.match(new RegExp(`create\\s+or\\s+replace\\s+function\\s+${name.replace(".", "\\.")}\\s*\\(`, "g")) ?? []).length).toBe(1);
    }
  });

  it("each carries its exact parameter list", () => {
    for (const t of TARGETS) {
      const name = t.sig.slice(0, t.sig.indexOf("("));
      expect(stripSql(readMig(t.def))).toContain(`create or replace function ${name}${t.params} returns void`);
    }
  });

  it("all four are SECURITY INVOKER — none declares `security definer`", () => {
    // This is the load-bearing fact behind "lower risk than SEC-01": the UPDATE inside runs as the
    // CALLER, so RLS applies to it. Slice the definition header (signature -> body opener `$$`)
    // rather than scanning the whole file, which also contains SECURITY DEFINER functions.
    for (const t of TARGETS) {
      const name = t.sig.slice(0, t.sig.indexOf("("));
      const c = stripSql(readMig(t.def));
      const at = c.indexOf(`create or replace function ${name}${t.params}`);
      expect(at).toBeGreaterThan(-1);
      const head = c.slice(at, c.indexOf("$$", at)).replace(/\s+/g, " ").toLowerCase();
      expect(`${name}: ${head.includes("security definer")}`).toBe(`${name}: false`);
      expect(head).toContain("language plpgsql");
    }
  });

  it("each writes exactly its own RLS-protected table, and RLS is enabled on all four", () => {
    for (const t of TARGETS) {
      const name = t.sig.slice(0, t.sig.indexOf("("));
      const c = stripSql(readMig(t.def));
      const at = c.indexOf(`create or replace function ${name}${t.params}`);
      const body = c.slice(at, c.indexOf("end $$;", at));
      // Whitespace-collapsed: cancel_invoice breaks `update public.invoice` and `set status = …`
      // across two lines, and a line-shaped literal would pin the formatting, not the claim.
      expect(body.replace(/\s+/g, " ")).toContain(`update ${t.table} set`);
      // …and the table it writes has row level security switched on, never off, anywhere.
      const enabled = migrations().some((f) =>
        stripSql(readMig(f)).includes(`alter table ${t.table} enable row level security;`));
      const disabled = migrations().filter((f) =>
        new RegExp(`alter table ${t.table.replace(".", "\\.")} disable row level security`).test(stripSql(readMig(f))));
      expect(`${t.table} rls on=${enabled} off=[${disabled.join(",")}]`).toBe(`${t.table} rls on=true off=[]`);
    }
  });

  it("each writes exactly the columns it wrote when it shipped — no output drift", () => {
    // The whole-file SHA pins in §6 already forbid ANY edit to 0038/0039, but a hash says only
    // "something changed". This says WHAT must not change, so a body edit is reported as a
    // behaviour claim rather than as an opaque digest mismatch — and it is an independent
    // instrument: mutation M9 (renaming a written column) trips this as well as the hash.
    for (const t of TARGETS) {
      const name = t.sig.slice(0, t.sig.indexOf("("));
      const c = stripSql(readMig(t.def)).replace(/\s+/g, " ");
      const at = c.indexOf(`update ${t.table} set `, c.indexOf(`create or replace function ${name}`));
      const setClause = c.slice(at + `update ${t.table} set `.length, c.indexOf(" where ", at));
      const written = topLevelSplit(setClause).map((a) => a.trim().split("=")[0].trim());
      expect(`${name}: ${written.join(",")}`).toBe(`${name}: ${t.cols.join(",")}`);
    }
  });

  it("0038/0039 closed them with the pre-0065 pattern — the defect 0082 corrects", () => {
    for (const t of TARGETS) {
      const c = stripSql(readMig(t.def));
      expect(c).toContain(`revoke all on function ${t.sig} from public;`);
      expect(c).toContain(`grant execute on function ${t.sig} to authenticated;`);
      // `from public` only — no `anon` — which is precisely why the default-privileges grant survived.
      expect(c).not.toMatch(new RegExp(`revoke[^;]*${t.sig.slice(0, t.sig.indexOf("(")).replace(".", "\\.")}[^;]*\\banon\\b`));
    }
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   2 · ANON LOSES EXECUTE ON EXACTLY THESE FOUR
   ────────────────────────────────────────────────────────────────────────── */
describe("SEC-02 §2 — anon execute is revoked, four times, verbatim", () => {
  it("0082 exists and carries one revoke per target signature", () => {
    expect(existsSync(join(MIG_DIR, FIX))).toBe(true);
    for (const t of TARGETS) {
      expect(CODE).toContain(`revoke execute on function ${t.sig} from anon;`);
    }
  });

  it("the revoke set is EXACTLY the four — three would not pass, five would not pass", () => {
    const revokes = STATEMENTS.filter((s) => /^revoke\b/i.test(s));
    expect(revokes).toEqual(TARGETS.map((t) => `revoke execute on function ${t.sig} from anon`));
  });

  it("nothing in 0082 hands EXECUTE back to anon", () => {
    expect(CODE).not.toMatch(/grant[^;]*\banon\b/i);
  });

  it("the revokes are executed, not merely described in the header prose", () => {
    // The rollback block is a comment and MUST contain all four `to anon` grants — that is the
    // restore. Telling the two apart is exactly what stripSql() buys, so assert both halves.
    for (const t of TARGETS) {
      expect(MIG).toContain(`-- grant execute on function ${t.sig} to anon;`);
      expect(CODE).not.toContain(`grant execute on function ${t.sig} to anon;`);
    }
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   3 · AUTHENTICATED KEEPS ACCESS; SERVICE_ROLE IS NOT TOUCHED
   ────────────────────────────────────────────────────────────────────────── */
describe("SEC-02 §3 — the roles that must keep access, keep it", () => {
  it("authenticated is re-affirmed for all four, in the shape 0038/0039 used", () => {
    const grants = STATEMENTS.filter((s) => /^grant\b/i.test(s));
    expect(grants).toEqual(TARGETS.map((t) => `grant execute on function ${t.sig} to authenticated`));
  });

  it("every revoke in 0082 targets `anon` and nobody else", () => {
    // Match the ROLE LIST, not the whole statement: `public` is also the schema qualifier of every
    // target, so a naive /\bpublic\b/ over the statement would always be true and assert nothing.
    const revokedRoles = STATEMENTS.filter((s) => /^revoke\b/i.test(s)).flatMap((s) => roleList(s, " from "));
    expect(revokedRoles).toEqual(["anon", "anon", "anon", "anon"]);
    for (const role of ["authenticated", "service_role", "public", "postgres"]) {
      expect(`revoked ${role}: ${revokedRoles.includes(role)}`).toBe(`revoked ${role}: false`);
    }
  });

  it("every grant in 0082 targets `authenticated` and nobody else", () => {
    const grantedRoles = STATEMENTS.filter((s) => /^grant\b/i.test(s)).flatMap((s) => roleList(s, " to "));
    expect(grantedRoles).toEqual(["authenticated", "authenticated", "authenticated", "authenticated"]);
  });

  it("service_role is never named anywhere in the executable file", () => {
    expect(CODE).not.toMatch(/\bservice_role\b/);
  });

  it("default privileges are never altered — this is a per-function change only", () => {
    expect(CODE.toLowerCase()).not.toContain("default privileges");
    expect(CODE.toLowerCase()).not.toContain("all functions in schema");
    expect(CODE.toLowerCase()).not.toContain("all routines in schema");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   4 · NARROWNESS — TEN STATEMENTS, NO DDL, NO DML
   ────────────────────────────────────────────────────────────────────────── */
describe("SEC-02 §4 — 0082 is a privilege change and nothing else", () => {
  it("its executable body is exactly begin / four revokes / four grants / commit", () => {
    expect(STATEMENTS).toEqual([
      "begin",
      ...TARGETS.map((t) => `revoke execute on function ${t.sig} from anon`),
      ...TARGETS.map((t) => `grant execute on function ${t.sig} to authenticated`),
      "commit",
    ]);
  });

  it("it creates, replaces, drops and alters nothing, and writes no data", () => {
    const c = CODE.toLowerCase();
    for (const forbidden of [
      "create ", "replace ", "drop ", "alter ", "insert into", "update ", "delete from",
      "truncate", "copy ", "security definer", "row level security", "policy", "set_config",
    ]) {
      expect(`${forbidden}: ${c.includes(forbidden)}`).toBe(`${forbidden}: false`);
    }
  });

  it("it is one transaction and its rollback block restores the prior state exactly", () => {
    expect((MIG.match(/^begin;$/gm) ?? []).length).toBe(1);
    expect((MIG.match(/^commit;$/gm) ?? []).length).toBe(1);
    const rb = MIG.slice(MIG.indexOf("ROLLBACK BLOCK"), MIG.indexOf("begin;"));
    for (const t of TARGETS) expect(rb).toContain(`grant execute on function ${t.sig} to anon;`);
  });

  it("nothing invisible was smuggled into the migration", () => {
    const offenders = [...MIG].filter((ch) =>
      /[\p{Cf}\p{Cc}\p{Co}\p{Cs}]/u.test(ch) && ch !== "\n" && ch !== "\r" && ch !== "\t");
    expect(offenders.map((c) => c.codePointAt(0)?.toString(16)).join(",")).toBe("");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   5 · SEC-01 / 0081 / get_itinerary_readview ARE NOT TOUCHED
   ────────────────────────────────────────────────────────────────────────── */
describe("SEC-02 §5 — the previous slice is left exactly as it shipped", () => {
  it("0081 is byte-identical to the version production already runs", () => {
    // Applied migrations are immutable. Hashed with LF endings so a CRLF checkout on Windows and
    // an LF checkout in CI agree. Production DB head at the time of writing:
    // 20260809130734 / 0081_itinerary_readview_anon_revoke.
    const lf = readMig("0081_itinerary_readview_anon_revoke.sql").replace(/\r\n/g, "\n");
    expect(createHash("sha256").update(lf, "utf8").digest("hex"))
      .toBe("132f494c99de58524439d4b9c9ed3507cbc49ab7517a802bb9696c99544c045a");
  });

  it("0082 never touches get_itinerary_readview in executable SQL", () => {
    // Deliberately CODE, not MIG. The header prose names the read-view on purpose — it explains
    // that 0081 already closed it and that this file does not revisit it. Asserting over MIG would
    // forbid the migration from documenting its own relationship to the previous slice, which is
    // the opposite of what a reader needs.
    expect(CODE).not.toContain("get_itinerary_readview");
    expect(MIG).toContain("0081 already closed");
  });

  it("0081 still revokes anon and still grants authenticated on the read-view", () => {
    const c81 = stripSql(readMig("0081_itinerary_readview_anon_revoke.sql"));
    expect(c81).toContain("revoke execute on function public.get_itinerary_readview(text, uuid) from anon;");
    expect(c81).toContain("grant execute on function public.get_itinerary_readview(text, uuid) to authenticated;");
  });

  it("no migration anywhere re-grants anon on the read-view", () => {
    for (const f of migrations()) {
      const c = stripSql(readMig(f));
      const bad = c.split(";").map((s) => s.trim().replace(/\s+/g, " "))
        .filter((s) => /^grant\b/i.test(s) && s.includes("get_itinerary_readview") && /\banon\b/.test(s));
      expect(`${f}: ${bad.join(" | ")}`).toBe(`${f}: `);
    }
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   6 · NO UNRELATED FUNCTION'S PRIVILEGES CHANGE
   ────────────────────────────────────────────────────────────────────────── */
describe("SEC-02 §6 — the blast radius is the four signatures", () => {
  it("every `on function` clause in 0082 names one of the four", () => {
    const targets = [...CODE.matchAll(/on\s+function\s+([^\s;]+\s*\([^)]*\))/gi)]
      .map((m) => m[1].replace(/\s+/g, " ").trim());
    expect(targets.length).toBe(8);
    expect([...new Set(targets)].sort()).toEqual(TARGETS.map((t) => t.sig).slice().sort());
  });

  it("no other function, table or policy is named in executable SQL", () => {
    for (const other of [
      "get_itinerary_readview", "document_brand_id", "set_partner_languages", "request_city",
      "assert_partner_binding_visible", "core3a_", "discard_direct_draft_reservation",
      "upsert_reservation_service_line", "next_partner_invoice_number", "auth_role", "auth_tenant_id",
    ]) {
      expect(`${other}: ${CODE.includes(other)}`).toBe(`${other}: false`);
    }
  });

  it("0038, 0039 and 0040 are untouched by this slice", () => {
    const pins: Record<string, string> = {
      "0038_invoice_cancel_reissue.sql": "3b885162f62bbfa97da5b7ee37ba1e653beae7aca29903656c40513e1a058cac",
      "0039_correction_reason_rpcs.sql": "907e127f3296f761f85a5872af4aa1f8f56157ed3481dd41fe3d26facabbe8b0",
    };
    for (const [file, sha] of Object.entries(pins)) {
      const lf = readMig(file).replace(/\r\n/g, "\n");
      expect(`${file}: ${createHash("sha256").update(lf, "utf8").digest("hex")}`).toBe(`${file}: ${sha}`);
    }
    // 0040 pinned the search_path of all four and must remain the only thing that ever altered them.
    const c40 = stripSql(readMig("0040_function_search_path.sql"));
    for (const t of TARGETS) expect(c40).toContain(`alter function ${t.sig}`);
    expect(c40.toLowerCase()).not.toContain("security definer");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   7 · NO UNAUTHENTICATED ROUTE DEPENDS ON THE FOUR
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
/** Read the tree ONCE. Re-reading every file per target made this section walk src four times and
 *  trip vitest's 5s default under full-suite parallelism — it passed alone and failed in the
 *  full run, which is the worst way for a guard to fail. The claims below are unchanged. */
const TEXT = new Map<string, string>(ALL_TS.map((p) => [p, readFileSync(p, "utf8")]));
const textOf = (p: string) => TEXT.get(p) ?? "";
const isTest = (p: string) => /\.test\.tsx?$/.test(p);
const rpcOf = (name: string) => new RegExp(`rpc\\(\\s*"${name}"`);

/** name -> the ONE non-test module that calls it. */
const CALLERS: Record<string, string> = {
  cancel_invoice: "app/invoices/actions.ts",
  correct_reservation_cost: "app/reservations/costActions.ts",
  correct_reservation_commission: "app/reservations/costActions.ts",
  correct_reservation_segment: "app/reservations/segmentActions.ts",
};

describe("SEC-02 §7 — every caller is a signed-in server action", () => {
  it("each RPC has exactly one non-test caller, and it is the expected module", () => {
    for (const t of TARGETS) {
      const name = t.sig.slice(0, t.sig.indexOf("("));
      const bare = name.replace("public.", "");
      const callers = ALL_TS.filter((p) => !isTest(p) && rpcOf(bare).test(textOf(p))).map(relSrc);
      expect(`${bare}: ${callers.join(", ")}`).toBe(`${bare}: ${CALLERS[bare]}`);
    }
  });

  it("every calling module is a server action gated by actionContext()", () => {
    for (const file of [...new Set(Object.values(CALLERS))]) {
      const txt = readFileSync(resolve(SRC, ...file.split("/")), "utf8");
      expect(`${file} use server: ${txt.trimStart().startsWith('"use server"')}`).toBe(`${file} use server: true`);
      // Either called directly, or through this repo's thin wrapper `saveContext()`, which is
      // defined in the same file as `() => actionContext().catch(...)`. Both are the same gate;
      // asserting only the literal call would have missed costActions.ts entirely.
      const direct = /await actionContext\(\)/.test(txt);
      const wrapped = /const saveContext = \(\) => actionContext\(\)/.test(txt) && /await saveContext\(\)/.test(txt);
      expect(`${file} gated: ${direct || wrapped}`).toBe(`${file} gated: true`);
      expect(txt).toContain('from "@/lib/supabase/actionContext"');
    }
    // …and the gate itself still refuses without a session.
    const ac = readFileSync(resolve(SRC, "lib", "supabase", "actionContext.ts"), "utf8");
    expect(ac).toContain("const { data: { user } } = await supabase.auth.getUser();");
    expect(ac).toContain('if (!user) throw new Error("Not signed in.");');
  });

  it("no client component and no route handler reaches any of the four", () => {
    for (const t of TARGETS) {
      const bare = t.sig.slice(0, t.sig.indexOf("(")).replace("public.", "");
      for (const p of ALL_TS.filter((f) => rpcOf(bare).test(textOf(f)))) {
        const txt = textOf(p);
        expect(`${relSrc(p)} use client: ${/^\s*["']use client["']/m.test(txt)}`)
          .toBe(`${relSrc(p)} use client: false`);
        expect(`${relSrc(p)} route handler: ${/(^|\/)route\.tsx?$/.test(relSrc(p))}`)
          .toBe(`${relSrc(p)} route handler: false`);
      }
    }
  });

  it("the anon-key edge proxy cannot reach them", () => {
    // Next.js 16 renamed `middleware` to `proxy`. src/proxy.ts is the ONE edge entry point and it
    // builds a Supabase client on the PUBLISHABLE (anon) key on every request — the identity being
    // closed here — so it must issue no RPC at all, and neither must the helper it delegates to.
    expect(existsSync(resolve(SRC, "proxy.ts"))).toBe(true);
    for (const edge of ["proxy.ts", "lib/supabase/middleware.ts"]) {
      const txt = readFileSync(resolve(SRC, ...edge.split("/")), "utf8");
      expect(`${edge} rpc: ${txt.includes(".rpc(")}`).toBe(`${edge} rpc: false`);
      for (const t of TARGETS) {
        const bare = t.sig.slice(0, t.sig.indexOf("(")).replace("public.", "");
        expect(`${edge} ${bare}: ${txt.includes(bare)}`).toBe(`${edge} ${bare}: false`);
      }
    }
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   8 · SEC-02 ADDS EXACTLY ONE MIGRATION
   ────────────────────────────────────────────────────────────────────────── */
describe("SEC-02 §8 — one migration, registered", () => {
  it("SEC-02 owns exactly one file above 0081 — every other one is registered by name", () => {
    // Was the bare "0082 is the only file above 0081". HOTEL-RLS-01 legitimately took 0083, so
    // this becomes a REGISTER in the same house style SEC-01 §7 already uses: name every file
    // above 0081 with its owning slice. A SECOND migration from SEC-02 would still be unnamed
    // here and still fail, which is the entire claim this test makes.
    expect(migrations().filter((f) => Number(f.slice(0, 4)) > 81)).toEqual([
      FIX,                                     // SEC-02 — this slice's one and only migration.
      "0083_hotel_catalogue_role_write.sql",   // HOTEL-RLS-01 — hotel catalogue write RLS. NOT SEC-02.
      "0084_hotel_catalogue_audit.sql", // HOTEL-AUDIT-01 — hotel catalogue audit trail. NOT SEC-02.
    ]);
  });

  it("the numbering has no duplicates, and SEC-02 did not raise the ceiling past its register", () => {
    const nums = migrations().map((f) => Number(f.slice(0, 4)));
    const registered = migrations().filter((f) => Number(f.slice(0, 4)) > 81).map((f) => Number(f.slice(0, 4)));
    expect(Math.max(...nums)).toBe(Math.max(...registered));
    expect(new Set(nums).size).toBe(nums.length);
  });
});
