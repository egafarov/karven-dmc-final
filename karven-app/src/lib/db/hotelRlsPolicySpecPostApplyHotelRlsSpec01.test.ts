// HOTEL-RLS-POLICYSPEC-01 — THE BASELINE NOW RECORDS WHAT PRODUCTION ACTUALLY RUNS.
//
// WHAT THIS SLICE CLOSES. Migration 0083 was applied to production on 26 August 2026, but
// policySpec.POLICIES still described the database as it was BEFORE the apply: four write
// policies pinned to the plain 0053 office-only predicate. A drift detector measured against
// that baseline would have reported "no drift" while the live rules had in fact changed, and
// would have called the REAL predicate a regression the day anyone re-dumped pg_policies. This
// file pins the corrected baseline and the retirement of the temporary section that stood in
// for it between commit and apply.
//
// EVIDENCE CLASS. Pure unit tests: no database, no network, no migration. The expected predicate
// strings below are LITERALS transcribed from production pg_policies (project urlwatjtibfloefdbizd,
// read 26 August 2026, DB head 20260826185133 / 0083_hotel_catalogue_role_write). They are written
// out in full rather than rebuilt from policySpec's own helpers, so a mutation of a helper changes
// one side of the comparison only and the test fails instead of following the mutation.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  POLICIES, classifyQual, CORE_SUBTREE_EXPECTATIONS,
  HOTEL_CATALOGUE_WRITE_MIGRATION, HOTEL_CATALOGUE_WRITE_ROLES, HOTEL_CATALOGUE_WRITE_TABLES,
  HOTEL_CATALOGUE_WRITE_POLICY_NAMES, HOTEL_CATALOGUE_READ_POLICIES,
  HOTEL_RLS_CARRIED_FORWARD_OLD_SHAPE,
} from "./policySpec";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
const APP = resolve(HERE, "..", "..", "..");
const MIG_DIR = join(APP, "supabase", "migrations");
const migrations = (): string[] => readdirSync(MIG_DIR).filter((f) => f.endsWith(".sql")).sort();
const read = (...p: string[]): string => readFileSync(join(...p), "utf8").replace(/\r\n/g, "\n");

const byTable = (t: string) => POLICIES.filter((p) => p.table === t);
const selectOf = (t: string) => byTable(t).find((p) => p.cmd === "SELECT")!;
const writeOf = (t: string) => byTable(t).find((p) => p.cmd === "ALL")!;

/* ── The live text, transcribed from production pg_policies on 26 August 2026 ────────────────
 *  supplier decides hotel-ness on its OWN category; the three child tables ask their PARENT. */
const LIVE_SUPPLIER_WRITE =
  "((tenant_id = private.auth_tenant_id()) AND private.auth_can_manage_office(office_id)"
  + " AND ((category <> 'hotel'::text)"
  + " OR (private.auth_role() = ANY (ARRAY['admin'::text, 'master'::text, 'supervisor'::text]))))";

const liveChildWrite = (table: string): string =>
  "((tenant_id = private.auth_tenant_id()) AND private.auth_can_manage_office(office_id)"
  + " AND ((private.auth_role() = ANY (ARRAY['admin'::text, 'master'::text, 'supervisor'::text]))"
  + " OR (EXISTS ( SELECT 1\n   FROM supplier s\n  WHERE ((s.id = " + table + ".supplier_id)"
  + " AND (s.tenant_id = private.auth_tenant_id()) AND (s.category <> 'hotel'::text))))))";

/** The read rule, byte-identical on all four tables and untouched by 0083. */
const LIVE_SELECT =
  "((tenant_id = private.auth_tenant_id()) AND private.auth_can_see_office(office_id))";

/** The PRE-0083 write rule. Still correct for allotment; a regression anywhere else. */
const LIVE_OLD_OFFICE_ONLY_WRITE =
  "((tenant_id = private.auth_tenant_id()) AND private.auth_can_manage_office(office_id))";

const CHILD_TABLES = ["hotel_rate", "stop_sale", "supplier_contact"] as const;

/* ═══════════ §1 — POLICIES CARRIES THE POST-0083 TEXT ═══════════ */

describe("HOTEL-RLS-POLICYSPEC-01 §1 — the baseline is the applied truth", () => {
  it("non-vacuity: the transcribed literals are real predicates, not empty strings", () => {
    expect(LIVE_SUPPLIER_WRITE.length, "supplier").toBeGreaterThan(180);
    expect(liveChildWrite("hotel_rate").length, "a child").toBeGreaterThan(280);
    expect(LIVE_SUPPLIER_WRITE).not.toBe(liveChildWrite("supplier"));
    expect(liveChildWrite("hotel_rate")).not.toBe(liveChildWrite("stop_sale"));
  });

  it("supplier_write is the category-aware form, byte-for-byte", () => {
    expect(writeOf("supplier").qual).toBe(LIVE_SUPPLIER_WRITE);
    expect(writeOf("supplier").withCheck, "WITH CHECK mirrors USING").toBe(LIVE_SUPPLIER_WRITE);
    expect(writeOf("supplier").policy).toBe("supplier_write");
  });

  it.each([...CHILD_TABLES])("%s_write probes its parent supplier, byte-for-byte", (t) => {
    expect(writeOf(t).qual).toBe(liveChildWrite(t));
    expect(writeOf(t).withCheck, "WITH CHECK mirrors USING").toBe(liveChildWrite(t));
    expect(writeOf(t).policy).toBe(t + "_write");
  });

  it("all four now classify as can_manage_hotel_role, and nothing else in POLICIES does", () => {
    const derived = POLICIES
      .filter((p) => p.cmd === "ALL" && p.qual && classifyQual(p.qual) === "can_manage_hotel_role")
      .map((p) => p.table).sort();
    expect(derived).toEqual([...HOTEL_CATALOGUE_WRITE_TABLES].sort());
  });

  it("the small constant lists agree with POLICIES, so they cannot drift on their own", () => {
    expect([...HOTEL_CATALOGUE_WRITE_TABLES].sort())
      .toEqual(["hotel_rate", "stop_sale", "supplier", "supplier_contact"]);
    expect([...HOTEL_CATALOGUE_WRITE_POLICY_NAMES].sort())
      .toEqual([...HOTEL_CATALOGUE_WRITE_TABLES].sort().map((t) => writeOf(t).policy).sort());
    expect([...HOTEL_CATALOGUE_READ_POLICIES].sort())
      .toEqual([...HOTEL_CATALOGUE_WRITE_TABLES].sort().map((t) => selectOf(t).policy).sort());
    expect([...HOTEL_CATALOGUE_WRITE_ROLES]).toEqual(["admin", "master", "supervisor"]);
  });
});

/* ═══════════ §2 — THE OLD OFFICE-ONLY FORM IS NO LONGER THE BASELINE ═══════════ */

describe("HOTEL-RLS-POLICYSPEC-01 §2 — none of the four may fall back to plain can_manage", () => {
  it.each([...HOTEL_CATALOGUE_WRITE_TABLES])("%s_write is not the pre-0083 predicate", (t) => {
    // M1: reverting any one of the four to the office-only baseline must be caught here.
    expect(writeOf(t).qual, "the 0053 form is gone").not.toBe(LIVE_OLD_OFFICE_ONLY_WRITE);
    expect(classifyQual(writeOf(t).qual!), "and it no longer classifies as plain office scope")
      .not.toBe("can_manage");
    expect(CORE_SUBTREE_EXPECTATIONS.find((e) => e.table === t)!.write)
      .toBe("can_manage_hotel_role");
  });

  it.each([...HOTEL_CATALOGUE_WRITE_TABLES])("%s_write still carries the role term", (t) => {
    // M2: dropping the role term from any policy — parent or child — must be caught here.
    const q = writeOf(t).qual!;
    expect(q, "the three admitted roles, in pg_policies rendering")
      .toContain("(private.auth_role() = ANY (ARRAY['admin'::text, 'master'::text, 'supervisor'::text]))");
    for (const denied of ["'finance'::text", "'regular'::text"])
      expect(`${t}_write admits ${denied}: ${q.includes(denied)}`)
        .toBe(`${t}_write admits ${denied}: false`);
  });

  it.each([...HOTEL_CATALOGUE_WRITE_TABLES])("%s_write keeps the tenant and office terms it always had", (t) => {
    const q = writeOf(t).qual!;
    expect(q, "tenant bound").toContain("(tenant_id = private.auth_tenant_id())");
    expect(q, "the WRITE office helper, same argument as 0053")
      .toContain("private.auth_can_manage_office(office_id)");
    expect(q, "the wider READ helper must never appear in a write rule")
      .not.toContain("auth_can_see_office");
  });

  it.each([...CHILD_TABLES])("%s_write keeps the deny-by-default non-hotel escape hatch", (t) => {
    // M3: deleting the parent probe would narrow every non-hotel supplier's children too.
    const q = writeOf(t).qual!;
    expect(q, "the positive, prove-it form").toContain("OR (EXISTS ( SELECT 1");
    expect(q, "…bound to the caller's tenant").toContain("(s.tenant_id = private.auth_tenant_id())");
    expect(q, "…and joined on the child's own parent").toContain(`(s.id = ${t}.supplier_id)`);
    expect(q, "…testing the PARENT's category").toContain("(s.category <> 'hotel'::text)");
    expect(q, "never the spelling that opens on an unreadable parent").not.toContain("NOT EXISTS");
  });

  it("supplier keeps its own-category escape hatch, so non-hotel suppliers were not narrowed", () => {
    expect(writeOf("supplier").qual).toContain("(category <> 'hotel'::text)");
    expect(writeOf("supplier").qual, "supplier tests itself, not a parent")
      .not.toContain("s.supplier_id");
  });
});

/* ═══════════ §3 — READS WERE NOT TOUCHED ═══════════ */

describe("HOTEL-RLS-POLICYSPEC-01 §3 — every role still reads the whole catalogue in its scope", () => {
  it.each([...HOTEL_CATALOGUE_WRITE_TABLES])("%s_select is byte-unchanged", (t) => {
    expect(selectOf(t).qual).toBe(LIVE_SELECT);
    expect(selectOf(t).withCheck, "a SELECT policy has no WITH CHECK").toBeNull();
    expect(classifyQual(selectOf(t).qual!)).toBe("can_see");
    expect(CORE_SUBTREE_EXPECTATIONS.find((e) => e.table === t)!.select).toBe("can_see");
  });

  it("the four read rules are identical to each other and to the untouched allotment family", () => {
    const reads = [...HOTEL_CATALOGUE_WRITE_TABLES].map((t) => selectOf(t).qual);
    expect(new Set(reads).size, "one rule, four tables").toBe(1);
    expect(selectOf("allotment").qual, "…and the same rule a table 0083 never touched still has")
      .toBe(LIVE_SELECT);
  });
});

/* ═══════════ §4 — ALLOTMENT IS CARRIED FORWARD, NOT FIXED ═══════════ */

describe("HOTEL-RLS-POLICYSPEC-01 §4 — this slice claims nothing it did not do", () => {
  it("the carried-forward list is exactly allotment and allotment_movement", () => {
    expect([...HOTEL_RLS_CARRIED_FORWARD_OLD_SHAPE]).toEqual(["allotment", "allotment_movement"]);
    for (const t of HOTEL_RLS_CARRIED_FORWARD_OLD_SHAPE)
      expect([...HOTEL_CATALOGUE_WRITE_TABLES] as string[], `${t} is not a hotel catalogue table`)
        .not.toContain(t);
  });

  it.each([...HOTEL_RLS_CARRIED_FORWARD_OLD_SHAPE])("%s_write still has the OLD office-only predicate", (t) => {
    // M4: "fixing" allotment here would be a DB claim this slice never made and never verified.
    expect(writeOf(t).qual, "unchanged since 0053").toBe(LIVE_OLD_OFFICE_ONLY_WRITE);
    expect(writeOf(t).withCheck).toBe(LIVE_OLD_OFFICE_ONLY_WRITE);
    expect(classifyQual(writeOf(t).qual!)).toBe("can_manage");
    expect(writeOf(t).qual, "no role gate — that is the gap being carried forward")
      .not.toContain("auth_role");
    expect(CORE_SUBTREE_EXPECTATIONS.find((e) => e.table === t)!.write).toBe("can_manage");
  });

  it("the six other harmonized-0053 tables were not swept up either", () => {
    for (const t of ["partner", "partner_contact", "program_template", "program_template_version"])
      expect(classifyQual(writeOf(t).qual!), `${t} keeps plain office scope`).toBe("can_manage");
  });
});

/** HOTEL-AUDIT-01 took 0084 after this slice shipped. Naming it here is the REGISTER idiom the
 *  repo uses instead of pinning an absolute ceiling: an UNREGISTERED file still fails. */
const HOTEL_AUDIT_MIGRATION = "0084_hotel_catalogue_audit.sql";
/* ═══════════ §5 — NO MIGRATION OF ITS OWN ═══════════ */

describe("HOTEL-RLS-POLICYSPEC-01 §5 — a spec-only slice adds no SQL", () => {
  it("0083 is committed, and every file above it is registered to its owning slice", () => {
    expect(migrations(), "the applied migration is committed").toContain(HOTEL_CATALOGUE_WRITE_MIGRATION);
    // The REGISTER idiom: name every file above 0082 rather than pin an absolute count, so a
    // later slice that adds its own migration declares itself here instead of silently passing.
    // HOTEL-AUDIT-01 is the first to do so.
    expect(migrations().filter((f) => Number(f.slice(0, 4)) > 82), "0083 here, 0084 HOTEL-AUDIT-01")
      .toEqual([HOTEL_CATALOGUE_WRITE_MIGRATION, HOTEL_AUDIT_MIGRATION]);
  });

  it("0084 is HOTEL-AUDIT-01, nothing is above it, and no number repeats", () => {
    // M6: a rogue migration would make a spec change into a database change wearing its clothes.
    expect(migrations().filter((f) => f.startsWith("0084")), "0084 is HOTEL-AUDIT-01")
      .toEqual([HOTEL_AUDIT_MIGRATION]);
    expect(migrations().filter((f) => f.startsWith("0085")), "nothing above 0084").toEqual([]);
    const nums = migrations().map((f) => Number(f.slice(0, 4)));
    expect(nums.every((n) => Number.isInteger(n)), "every file is numbered").toBe(true);
    expect(new Set(nums).size, "no duplicate prefix").toBe(nums.length);
    expect(Math.max(...nums), "0084 is the ceiling").toBe(84);
  });

  it("the 0083 file itself was not edited by this slice — it stays a policy-only migration", () => {
    const sql = read(MIG_DIR, HOTEL_CATALOGUE_WRITE_MIGRATION)
      .replace(/--[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const forbidden of ["create table", "alter table", "insert into", "delete from", "grant ", "revoke "])
      expect(`0083 contains "${forbidden}": ${sql.toLowerCase().includes(forbidden)}`)
        .toBe(`0083 contains "${forbidden}": false`);
    expect(sql).toContain("begin;");
    expect(sql).toContain("commit;");
  });
});

/* ═══════════ §6 — ONE POLICY, ONE TRUTH ═══════════ */

const SPEC_SRC = read(HERE, "policySpec.ts");
const MIG_GUARD_SRC = read(HERE, "hotelCatalogueWriteRlsHotelRls01.test.ts");

describe("HOTEL-RLS-POLICYSPEC-01 §6 — the temporary duplicate is retired, not merely renamed", () => {
  it("policySpec no longer carries the hotel predicates in migration-SOURCE form", () => {
    // M5: leaving the source-form section beside the freshly corrected live-form baseline would
    // give one policy two spellings in one file — and the next reader no way to tell which the
    // database actually runs. Note 0059's ContributionPolicySpec legitimately KEEPS its source
    // form: that migration has never been re-captured, so it is not a duplicate of anything.
    for (const gone of [
      "HotelCataloguePolicySpec", "HOTEL_CATALOGUE_WRITE_POLICIES",
      "H_ROLE_QUOTED", "H_PARENT_NOT_HOTEL", "''admin''", "''hotel''",
      "COMMITTED BUT NOT APPLIED",
    ]) expect(`policySpec.ts still contains "${gone}": ${SPEC_SRC.includes(gone)}`)
      .toBe(`policySpec.ts still contains "${gone}": false`);
  });

  it("policySpec says, in words, that the baseline is the applied one", () => {
    expect(SPEC_SRC, "the section header was rewritten, not deleted")
      .toContain("APPLIED TO PRODUCTION 26 August 2026");
    expect(SPEC_SRC, "and the header records which rows were re-captured")
      .toContain("re-read verbatim from production pg_policies on 26 August 2026");
  });

  it("the source-form fragments were MOVED to the migration guard, not thrown away", () => {
    for (const kept of ["H_ROLE_QUOTED", "H_PARENT_NOT_HOTEL", "''admin''", "''hotel''"])
      expect(`the 0083 file guard still owns "${kept}": ${MIG_GUARD_SRC.includes(kept)}`)
        .toBe(`the 0083 file guard still owns "${kept}": true`);
    expect(MIG_GUARD_SRC, "and it no longer imports them from the baseline")
      .not.toContain("H_TENANT, H_OFFICE, H_ROLE, H_ROLE_QUOTED, H_PARENT_NOT_HOTEL,");
  });
});

/* ═══════════ §7 — THE BASELINE IS STILL SPEC-ONLY, NEVER SHIPPED CODE ═══════════ */

const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    return e.isDirectory() ? walk(p) : /\.tsx?$/.test(e.name) ? [p] : [];
  });

const IMPORTERS = walk(SRC)
  .map((p) => ({ file: p.replace(/\\/g, "/").split("/").pop()!, src: readFileSync(p, "utf8"), path: p.replace(/\\/g, "/") }))
  .filter((f) => /from\s+["'][^"']*policySpec["']/.test(f.src));

describe("HOTEL-RLS-POLICYSPEC-01 §7 — nothing runtime imports the policy baseline", () => {
  it("non-vacuity: the walk really found this file's own neighbours", () => {
    expect(walk(SRC).length, "the source tree was actually walked").toBeGreaterThan(50);
    expect(IMPORTERS.length, "…and importers were found").toBeGreaterThan(0);
  });

  it("the importer register is exactly these files — a new one must declare itself here", () => {
    expect(IMPORTERS.map((f) => f.file).sort()).toEqual([
      "hotelCatalogueWriteRlsHotelRls01.test.ts",
      "hotelRlsPolicySpecPostApplyHotelRlsSpec01.test.ts",
      "itineraryContributionSpec.test.ts",
      "moneyWriteSpec.test.ts",
      "moneyWriteSpec.ts",
      "policySpec.test.ts",
    ]);
  });

  it("every importer is a test, or imports TYPES only — and none of them ships from src/app", () => {
    for (const f of IMPORTERS) {
      const isTest = /\.test\.tsx?$/.test(f.file);
      const typeOnly = /import\s+type\s*\{[^}]*\}\s*from\s*["'][^"']*policySpec["']/.test(f.src);
      expect(`${f.file} is a test or type-only importer: ${isTest || typeOnly}`)
        .toBe(`${f.file} is a test or type-only importer: true`);
      expect(`${f.file} ships from src/app: ${f.path.includes("/src/app/")}`)
        .toBe(`${f.file} ships from src/app: false`);
    }
    // the one non-test importer is the design-freeze spec, and it takes a type and nothing else
    const money = IMPORTERS.find((f) => f.file === "moneyWriteSpec.ts")!;
    expect(money.src).toContain('import type { PolicyClass } from "./policySpec";');
  });
});
