// HOTEL-RLS-01 — THE HOTEL CATALOGUE'S WRITE ROLE, ENFORCED BY THE DATABASE.
//
// WHAT THIS SLICE CLOSES. PR #190 narrowed hotel catalogue editing to Admin, Master and
// Supervisor in the APPLICATION. The database kept the 0053 predicate, whose only role content is
// `private.auth_can_manage_office`, and that helper's 0066 body admits master, finance, supervisor
// AND regular for their own office. So Finance and Regular could still INSERT, UPDATE and DELETE
// hotel rows, rates, stop-sales and contacts by any route that is not the screen — PostgREST, a
// script, anything. Migration 0083 adds the missing role term to the four write policies.
//
// EVIDENCE CLASS, AND WHAT THIS FILE CANNOT DO. vitest runs in a node environment with NO database
// connection, and this slice is forbidden to apply anything to production. So every claim here is
// SOURCE-DERIVED from the committed migration, read COMMENT-STRIPPED, and cross-checked against
// the checked-in spec in policySpec.ts — the same shape F3.1D used for 0059. Claims about the pure
// role list are EXECUTED against the shipped module. NOTHING in this file contacts a database.
//
// WHAT CHANGED AFTER THE APPLY (HOTEL-RLS-POLICYSPEC-01). 0083 is now applied to production — DB
// head 20260826185133, 26 August 2026 — and policySpec.POLICIES records the four predicates in
// verbatim pg_policies form. The migration-SOURCE fragments this file used to import from
// policySpec were retired there and now live HERE, where they belong: this file's question is
// "does the committed FILE say the right thing", which is still worth asking after the apply and
// is a DIFFERENT question from "what does the database run today". Nothing below reads a
// database, and nothing below re-verifies the live policies — that check belongs to
// hotelRlsPolicySpecPostApplyHotelRlsSpec01.test.ts and to the apply report.
//
// WHY COMMENT-STRIPPED MATTERS MORE THAN USUAL HERE. 0083's header carries a ROLLBACK BLOCK that
// quotes the OLD, un-narrowed policy verbatim. A test that searched the raw file would find the
// pre-fix predicate and could conclude the fix was never made — or worse, pass a check for the old
// form. Every assertion below reads `SQL`, which is the executable text only.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  HOTEL_CATALOGUE_WRITE_MIGRATION, HOTEL_CATALOGUE_WRITE_ROLES, HOTEL_CATALOGUE_WRITE_TABLES,
  HOTEL_CATALOGUE_WRITE_POLICY_NAMES, HOTEL_CATALOGUE_READ_POLICIES,
} from "./policySpec";
import { HOTEL_CATALOGUE_EDIT_ROLES, canEditHotelCatalogue } from "../hotel/editAccess";
import { ALL_ROLES } from "../auth/capabilities";

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, "..", "..", "..");
const MIG_DIR = join(APP, "supabase", "migrations");
const migrations = (): string[] => readdirSync(MIG_DIR).filter((f) => f.endsWith(".sql")).sort();
const readMig = (f: string): string => readFileSync(join(MIG_DIR, f), "utf8").replace(/\r\n/g, "\n");

/** Executable SQL only: line comments and block comments removed. */
const stripSql = (s: string): string => s.replace(/--[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");

const RAW = readMig(HOTEL_CATALOGUE_WRITE_MIGRATION);
const SQL = stripSql(RAW);
const count = (hay: string, needle: string): number => hay.split(needle).length - 1;
/** The `format()` call that builds the three child policies is written as a chain of adjacent SQL
 *  literals joined by `||`, so a predicate is split across several source lines. Folding those
 *  joins reconstructs the ONE string the database will actually be handed, which is the only form
 *  in which a whole predicate can honestly be asserted as a continuous phrase. */
const FOLDED = SQL.replace(/'\s*\|\|\s*'/g, "");

/* ── Migration-SOURCE fragments, moved here from policySpec by HOTEL-RLS-POLICYSPEC-01 ───────
 *  These say what the 0083 FILE contains, in the file's own escaping. policySpec now says what
 *  the DATABASE runs, in pg_policies rendering. Two forms of two different facts: keeping the
 *  source form next to the guard that reads the source is what stops them being mistaken for
 *  one truth stated twice. */
const H_TENANT = "tenant_id = private.auth_tenant_id()";
const H_OFFICE = "private.auth_can_manage_office(office_id)";
const H_ROLE = "private.auth_role() in ('admin','master','supervisor')";
/** The same term as it appears inside the format() string that builds the three child policies,
 *  where every SQL quote is doubled. Same rule, one escaping level deeper. */
const H_ROLE_QUOTED = "private.auth_role() in (''admin'',''master'',''supervisor'')";
/** The parent-supplier probe used by the three child tables — deny-by-default: a Finance or
 *  Regular writer must PROVE the parent is NOT a hotel, so an unreadable or missing parent
 *  denies rather than admits. */
const H_PARENT_NOT_HOTEL =
  "exists (select 1 from public.supplier s where s.id = supplier_id "
  + "and s.tenant_id = private.auth_tenant_id() and s.category <> ''hotel'')";

interface HotelCataloguePolicySpec {
  readonly table: string;
  readonly policy: string;
  /** is the row's hotel-ness decided on the row itself, or on its parent supplier? */
  readonly hotelTest: "own_category" | "parent_category";
  /** fragments that MUST appear in the policy's 0083 SOURCE text */
  readonly mustContain: readonly string[];
}

const HOTEL_CATALOGUE_WRITE_POLICIES: readonly HotelCataloguePolicySpec[] = [
  { table: "supplier", policy: "supplier_write", hotelTest: "own_category",
    mustContain: [H_TENANT, H_OFFICE, H_ROLE, "category <> 'hotel'"] },
  { table: "hotel_rate", policy: "hotel_rate_write", hotelTest: "parent_category",
    mustContain: [H_TENANT, H_OFFICE, H_ROLE_QUOTED, H_PARENT_NOT_HOTEL] },
  { table: "stop_sale", policy: "stop_sale_write", hotelTest: "parent_category",
    mustContain: [H_TENANT, H_OFFICE, H_ROLE_QUOTED, H_PARENT_NOT_HOTEL] },
  { table: "supplier_contact", policy: "supplier_contact_write", hotelTest: "parent_category",
    mustContain: [H_TENANT, H_OFFICE, H_ROLE_QUOTED, H_PARENT_NOT_HOTEL] },
];

/** HOTEL-AUDIT-01 took 0084 after this slice shipped. Naming it here is the REGISTER idiom the
 *  repo uses instead of pinning an absolute ceiling: an UNREGISTERED file still fails. */
const HOTEL_AUDIT_MIGRATION = "0084_hotel_catalogue_audit.sql";
/* ═══════════ §1 — THE MIGRATION IS EXACTLY 0083, AND EXACTLY ONE FILE ═══════════ */


describe("HOTEL-RLS-01 §1 — one migration, numbered 0083", () => {
  it("the file exists, is named 0083, and 0084 belongs to a different slice", () => {
    expect(migrations(), "the file is committed").toContain(HOTEL_CATALOGUE_WRITE_MIGRATION);
    expect(HOTEL_CATALOGUE_WRITE_MIGRATION.startsWith("0083_"), "numbered 0083").toBe(true);
    // HOTEL-AUDIT-01 took 0084 later. The absence check became a register: 0084 exists, it is
    // named, and it is NOT this slice's file. An unregistered 0085 would still fail below.
    expect(migrations().filter((f) => f.startsWith("0084")), "0084 is HOTEL-AUDIT-01")
      .toEqual([HOTEL_AUDIT_MIGRATION]);
    expect(HOTEL_AUDIT_MIGRATION, "and it is not this slice").not.toBe(HOTEL_CATALOGUE_WRITE_MIGRATION);
    expect(migrations().filter((f) => f.startsWith("0085")), "nothing above 0084").toEqual([]);
  });

  it("HOTEL-RLS-01 owns exactly one file above 0082, and every other one is registered", () => {
    expect(migrations().filter((f) => Number(f.slice(0, 4)) > 82))
      .toEqual([HOTEL_CATALOGUE_WRITE_MIGRATION, HOTEL_AUDIT_MIGRATION]);
  });

  it("the numbering has no duplicates and 0084 is the ceiling", () => {
    const nums = migrations().map((f) => Number(f.slice(0, 4)));
    expect(new Set(nums).size, "no duplicate prefix").toBe(nums.length);
    expect(Math.max(...nums), "0084 — HOTEL-AUDIT-01").toBe(84);
  });

  it("non-vacuity: the file was really read, and stripping left executable SQL behind", () => {
    expect(RAW.length, "the raw file").toBeGreaterThan(3000);
    expect(SQL.length, "the executable half").toBeGreaterThan(800);
    expect(SQL, "…and it is a transaction").toContain("begin;");
    expect(SQL, "…that commits").toContain("commit;");
  });

  it("the ROLLBACK BLOCK quotes the OLD predicate — and it is a COMMENT, not executable", () => {
    // The trap this file is built to avoid. The old, un-narrowed form appears in the header so a
    // reader can restore it; it must never appear in the SQL the database would run.
    const old = "for all using (tenant_id = private.auth_tenant_id() and private.auth_can_manage_office(office_id)) with check";
    expect(RAW, "the rollback instructions really do quote it").toContain(old);
    expect(SQL, "…and stripping removed it").not.toContain(old);
  });
});

/* ═══════════ §2 — THE ROLE TERM: ADMIN, MASTER, SUPERVISOR, AND NOBODY ELSE ═══════════ */

describe("HOTEL-RLS-01 §2 — Finance and Regular are denied at the database", () => {
  it("EXECUTED: the database's role list is the SAME list the application holds", () => {
    // The whole point of two layers is that they say one thing. If a later slice widens either
    // side alone, this fails — which is the only way that drift gets noticed at all.
    expect([...HOTEL_CATALOGUE_WRITE_ROLES]).toEqual([...HOTEL_CATALOGUE_EDIT_ROLES]);
    expect([...HOTEL_CATALOGUE_WRITE_ROLES]).toEqual(["admin", "master", "supervisor"]);
    expect(ALL_ROLES.filter((r) => canEditHotelCatalogue(r)).sort()).toEqual(["admin", "master", "supervisor"]);
  });

  it("[source] the role term names exactly the three, in both escaping levels", () => {
    expect(H_ROLE, "the direct form").toBe("private.auth_role() in ('admin','master','supervisor')");
    expect(H_ROLE_QUOTED, "the format()-string form").toBe("private.auth_role() in (''admin'',''master'',''supervisor'')");
    expect(count(SQL, H_ROLE), "supplier_write: USING and WITH CHECK").toBe(2);
    expect(count(SQL, H_ROLE_QUOTED), "the child loop: USING and WITH CHECK, once each").toBe(2);
  });

  it("[source] finance and regular appear NOWHERE in the executable SQL", () => {
    // Not a stylistic check. If either string appeared in a policy this migration writes, the
    // narrowing would be incomplete and this whole slice would be theatre.
    for (const denied of ["finance", "regular"])
      expect(`0083 executable SQL mentions ${denied}: ${SQL.includes(denied)}`)
        .toBe(`0083 executable SQL mentions ${denied}: false`);
  });

  it("[source] every write policy carries the role term — none was left behind", () => {
    for (const p of HOTEL_CATALOGUE_WRITE_POLICIES) {
      const hasRole = SQL.includes(H_ROLE) || SQL.includes(H_ROLE_QUOTED);
      expect(`${p.policy} is created by a file that carries a role term: ${hasRole}`)
        .toBe(`${p.policy} is created by a file that carries a role term: true`);
      for (const fragment of p.mustContain)
        expect(FOLDED, `[source] ${p.policy} must contain: ${fragment}`).toContain(fragment);
    }
  });
});

/* ═══════════ §3 — TENANT AND OFFICE SCOPE DID NOT MOVE ═══════════ */

describe("HOTEL-RLS-01 §3 — the migration only ADDS a term; it widens nothing", () => {
  it("[source] every policy still carries the tenant term, in USING and in WITH CHECK", () => {
    // Four policies, two clauses each = eight — except the three children are built by ONE
    // format() call, so the source carries the term twice for them and twice for supplier.
    expect(count(SQL, H_TENANT), "supplier x2, child loop x2, plus the parent probe x2").toBe(6);
    expect(SQL, "no policy may drop the tenant bound").toContain(H_TENANT);
  });

  it("[source] the office term is the SAME helper, with the SAME argument, as before", () => {
    expect(H_OFFICE).toBe("private.auth_can_manage_office(office_id)");
    expect(count(SQL, H_OFFICE), "supplier x2 and the child loop x2").toBe(4);
  });

  it("[source] no wider office helper was smuggled into a WRITE policy", () => {
    // auth_can_see_office is the READ helper and it is strictly wider than the write one
    // (it grants finance the whole subtree). It must not appear in this file at all.
    for (const wider of ["auth_can_see_office", "office_subtree_ids", "auth_accessible_office_ids"])
      expect(`0083 uses ${wider}: ${SQL.includes(wider)}`).toBe(`0083 uses ${wider}: false`);
  });

  it("[source] the parent probe re-asserts the tenant, so it cannot reach across one", () => {
    expect(H_PARENT_NOT_HOTEL, "the probe binds the parent to the caller's tenant")
      .toContain("s.tenant_id = private.auth_tenant_id()");
    expect(FOLDED, "…and it is the probe the file actually uses").toContain(H_PARENT_NOT_HOTEL);
  });

  it("[source] no role may write outside its office: the role term is ANDed, never ORed, with office", () => {
    // The dangerous typo this catches: `or private.auth_role() in (...)` would let an Admin or
    // Supervisor write ANY office's hotel rows. The office term must bind every branch.
    expect(SQL, "the role term is a conjunct").toContain(`and (${"category <> 'hotel'"} or ${H_ROLE})`);
    expect(SQL, "…and never an alternative to the office check")
      .not.toContain(`private.auth_can_manage_office(office_id) or`);
  });
});

/* ═══════════ §4 — READS ARE UNTOUCHED ═══════════ */

describe("HOTEL-RLS-01 §4 — every role still reads the whole hotel catalogue in its scope", () => {
  it("[source] the migration names no SELECT policy and creates no SELECT policy", () => {
    for (const sel of HOTEL_CATALOGUE_READ_POLICIES)
      expect(`0083 touches ${sel}: ${SQL.includes(sel)}`).toBe(`0083 touches ${sel}: false`);
    expect(SQL, "no read policy is created").not.toContain("for select");
  });

  it("[source] the only policies dropped are the four write policies", () => {
    const dropped = [...SQL.matchAll(/drop policy if exists (\w+)/g)].map((m) => m[1]);
    const viaFormat = [...SQL.matchAll(/'(\w+_write)'/g)].map((m) => m[1]);
    expect([...new Set([...dropped, ...viaFormat])].sort(), "four writes, named literally")
      .toEqual(["hotel_rate_write", "stop_sale_write", "supplier_contact_write", "supplier_write"]);
    expect(dropped, "supplier is dropped directly; the other three go through the loop")
      .toEqual(["supplier_write"]);
  });

  it("the four write policy names are exactly the ones production already runs", () => {
    // Names preserved on purpose: this is a predicate change, not a rename, so pg_policies keeps
    // the same rows and policySpec's drift detection keeps its anchors.
    expect(HOTEL_CATALOGUE_WRITE_POLICIES.map((p) => p.policy).sort())
      .toEqual(["hotel_rate_write", "stop_sale_write", "supplier_contact_write", "supplier_write"]);
    // HOTEL-RLS-POLICYSPEC-01: the applied baseline names the same four, so the source-form spec
    // here and the live-form record in policySpec cannot drift apart unnoticed.
    expect([...HOTEL_CATALOGUE_WRITE_POLICY_NAMES].sort())
      .toEqual(HOTEL_CATALOGUE_WRITE_POLICIES.map((p) => p.policy).sort());
    expect([...HOTEL_CATALOGUE_WRITE_TABLES].sort())
      .toEqual(["hotel_rate", "stop_sale", "supplier", "supplier_contact"]);
  });
});

/* ═══════════ §5 — NON-HOTEL SUPPLIERS WERE NOT NARROWED ═══════════ */

describe("HOTEL-RLS-01 §5 — `supplier` is shared, so the role term is category-aware", () => {
  it("[source] supplier_write fires the role term ONLY on hotel rows", () => {
    // The supplier table's CHECK admits six categories (0006). Narrowing all of them would have
    // silently restricted the payable-supplier flows this slice was never asked to touch.
    expect(SQL, "the escape hatch for every other category").toContain("category <> 'hotel'");
    expect(count(SQL, "category <> 'hotel'"), "USING and WITH CHECK").toBe(2);
  });

  it("[source] the three child tables ask their PARENT's category, not their own", () => {
    for (const p of HOTEL_CATALOGUE_WRITE_POLICIES.filter((x) => x.hotelTest === "parent_category"))
      expect(p.mustContain, `${p.policy} probes the parent`).toContain(H_PARENT_NOT_HOTEL);
    expect(SQL, "the probe joins on the child's own supplier_id").toContain("s.id = supplier_id");
    expect(count(FOLDED, H_PARENT_NOT_HOTEL), "the loop writes it into USING and WITH CHECK").toBe(2);
  });

  it("[source] the probe is DENY-BY-DEFAULT — an unreadable parent closes the door", () => {
    // The direction is the whole safety property. `exists(... category <> 'hotel')` requires a
    // Finance writer to PROVE the parent is not a hotel: a parent that is a hotel, that is in
    // another tenant, or that cannot be seen at all yields false and the write is refused.
    // The negative spelling would have done the opposite, so it must not appear.
    expect(SQL, "the positive, prove-it form").toContain("or exists (select 1 from public.supplier s");
    expect(SQL, "…and never the form that opens on an unreadable parent").not.toContain("not exists");
    expect(H_PARENT_NOT_HOTEL, "the spec agrees with the file").toContain("s.category <> ''hotel''");
  });
});

/* ═══════════ §6 — THE BLAST RADIUS: POLICIES, AND NOTHING ELSE ═══════════ */

describe("HOTEL-RLS-01 §6 — no schema, no data, no grant, no function", () => {
  it("[source] the migration creates and alters nothing but policies", () => {
    for (const forbidden of [
      "create table", "alter table", "drop table", "create index", "drop index",
      "create or replace function", "create function", "drop function",
      "create trigger", "drop trigger", "grant ", "revoke ", "alter role",
      "insert into", "update ", "delete from", "truncate", "alter policy",
    ]) expect(`0083 contains "${forbidden}": ${SQL.toLowerCase().includes(forbidden)}`)
      .toBe(`0083 contains "${forbidden}": false`);
  });

  it("[source] it is idempotent in the house style: drop-if-exists before every create", () => {
    expect(count(SQL, "drop policy if exists"), "one direct + one in the loop").toBe(2);
    expect(count(SQL, "create policy"), "one direct + one in the loop").toBe(2);
    expect(SQL, "the loop covers the remaining three tables").toContain("for t in");
  });

  it("[source] no unrelated table is mentioned at all", () => {
    // "office" is deliberately NOT on this list: `office_id` and `auth_can_manage_office` are the
    // scope terms this migration must keep, so its presence is the point rather than a leak.
    const others = ["partner", "reservation", "quotation", "invoice", "payment", "profile",
      "allotment", "landmark", "restaurant", "guide", "transport", "optional", "blackout"];
    for (const t of others)
      expect(`0083 mentions ${t}: ${SQL.includes(t)}`).toBe(`0083 mentions ${t}: false`);
  });

  it("this test contacts no database, and claims no application of 0083", () => {
    const self = readFileSync(join(HERE, "hotelCatalogueWriteRlsHotelRls01.test.ts"), "utf8");
    // The needles are ASSEMBLED at runtime. Written out whole they would appear in this very
    // file, and the guard would then find itself and fail while proving nothing — the
    // self-referential trap this repo has hit before.
    const forbidden = [["create", "Client"], ["@sup", "abase"], ["service", "_role"],
      ["apply_", "migration"], ["execute", "_sql"]].map(([a, b]) => a + b);
    for (const needle of forbidden)
      expect(`this spec uses ${needle}: ${self.includes(needle)}`)
        .toBe(`this spec uses ${needle}: false`);
    // …and the source-form spec still describes exactly the four write policies 0083 rewrote.
    expect(HOTEL_CATALOGUE_WRITE_POLICIES.length, "four write policies specified").toBe(4);
  });
});
