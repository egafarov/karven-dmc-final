/**
 * F3.1D — structural tests for the itinerary_contribution security model (0059).
 * Pure unit tests: NO DB, NO staging, NO production. Source of truth is the
 * committed migration file supabase/migrations/0059_itinerary_contribution.sql
 * plus the additive specs in policySpec/moneyWriteSpec. They prove statically:
 *   - 0059 exists and creates EXACTLY 4 policies, all on itinerary_contribution;
 *   - the byte-exact pre-0059 baseline (POLICIES, 101) is untouched;
 *   - quotation_select / reservation_select are NOT expanded;
 *   - the table has NO money columns; days has the array-shape CHECK;
 *   - the recursive normalized money-key guard exists and is wired in;
 *   - the read-view builds ONLY whitelisted keys (no forbidden money keys);
 *   - spec fragments match the migration source (drift guard both ways).
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  POLICIES, classifyQual,
  ITINERARY_CONTRIBUTION_TABLE, ITINERARY_CONTRIBUTION_POLICIES, LIVE_TOTALS_AFTER_0059,
} from "./policySpec";
import { MONEY_TABLES, ITINERARY_CONTRIBUTION_NO_MONEY, CALCULATION_FREEZE } from "./moneyWriteSpec";

const HERE = dirname(fileURLToPath(import.meta.url));
const MIGRATION_PATH = resolve(HERE, "../../../supabase/migrations/0059_itinerary_contribution.sql");
const SQL = readFileSync(MIGRATION_PATH, "utf8");
/** Migration source with comment lines stripped (rollback block lives in comments). */
const CODE = SQL.split("\n").filter((l) => !l.trimStart().startsWith("--")).join("\n");

const normalize = (k: string) => k.toLowerCase().replace(/[^a-z0-9]/g, "");
const isMoneyKey = (k: string) =>
  ITINERARY_CONTRIBUTION_NO_MONEY.guardedMoneyTerms.some((t) => normalize(k).includes(t));

describe("F3.1D — 0059 migration file (local source of truth)", () => {
  it("exists and is the itinerary_contribution migration", () => {
    expect(SQL.length).toBeGreaterThan(1000);
    expect(CODE).toContain("create table public.itinerary_contribution");
  });

  it("creates EXACTLY 4 policies, all on public.itinerary_contribution", () => {
    const created = [...CODE.matchAll(/create policy (\w+) on public\.(\w+)/g)];
    expect(created.length).toBe(4);
    for (const m of created) expect(m[2]).toBe(ITINERARY_CONTRIBUTION_TABLE);
    expect(created.map((m) => m[1]).sort()).toEqual([
      "itinerary_contribution_delete", "itinerary_contribution_insert",
      "itinerary_contribution_select", "itinerary_contribution_update",
    ]);
  });

  it("never ALTERs or DROPs anything in executable DDL (fully additive; rollback is comments-only)", () => {
    expect(CODE).not.toMatch(/\balter policy\b/i);
    expect(CODE).not.toMatch(/\bdrop policy\b/i);
    expect(CODE).not.toMatch(/\bdrop table\b/i);
    // the only ALTER TABLE is enabling RLS on the NEW table
    const alters = [...CODE.matchAll(/alter table ([\w.]+)/gi)];
    expect(alters.length).toBe(1);
    expect(alters[0][1]).toBe("public.itinerary_contribution");
    expect(CODE).toContain("enable row level security");
  });

  it("does not touch quotation_select / reservation_select or any money/report table DDL", () => {
    for (const name of ["quotation_select", "reservation_select"]) expect(CODE).not.toContain(name);
    for (const t of ["payment", "invoice", "reservation_cost", "reservation_commission", "guide_cash"]) {
      expect(CODE).not.toMatch(new RegExp(`create policy \\w+ on public\\.${t}\\b`));
      expect(CODE).not.toMatch(new RegExp(`alter table public\\.${t}\\b`));
    }
  });
});

describe("F3.1D — table has NO money columns; shape CHECK present", () => {
  const tableBlock = CODE.slice(
    CODE.indexOf("create table public.itinerary_contribution"),
    CODE.indexOf("create index itinerary_contribution_object_idx"),
  );
  const columns = [...tableBlock.matchAll(/^\s{2}(\w+) /gm)].map((m) => m[1]).filter((c) => c !== "unique");

  it("column list equals the pinned no-money spec exactly", () => {
    expect(columns.sort()).toEqual([...ITINERARY_CONTRIBUTION_NO_MONEY.expectedColumns].sort());
  });

  it("no column name is money-like under the guard's own normalize+contains rule", () => {
    for (const c of ITINERARY_CONTRIBUTION_NO_MONEY.expectedColumns) expect(isMoneyKey(c)).toBe(false);
  });

  it("days jsonb carries the array-shape CHECK (REV4)", () => {
    expect(tableBlock).toContain(ITINERARY_CONTRIBUTION_NO_MONEY.daysShapeCheck);
  });
});

describe("F3.1D — money-key guard on days jsonb", () => {
  it("the recursive normalized guard function exists in 0059", () => {
    expect(CODE).toContain("create or replace function private.jsonb_has_money_key(j jsonb)");
    expect(CODE).toContain("regexp_replace(lower(coalesce(k, '')), '[^a-z0-9]', '', 'g')"); // REV3 normalize
    expect(CODE).toContain("position(t in norm) > 0"); // equal-or-CONTAINS matching
    expect(CODE).toContain("jsonb_array_elements"); // recursion over arrays too
  });

  it("every pinned money term is in the guard's term array (spec ⇄ source)", () => {
    for (const t of ITINERARY_CONTRIBUTION_NO_MONEY.guardedMoneyTerms) expect(CODE).toContain(`'${t}'`);
  });

  it("the guard trigger calls the money-key guard on INSERT and on content change (≥2 call sites)", () => {
    const calls = [...CODE.matchAll(/private\.jsonb_has_money_key\(new\.days\)/g)];
    expect(calls.length).toBeGreaterThanOrEqual(2);
  });

  it("catches representative camelCase / separator variants (mirrors F3.1C live results)", () => {
    for (const k of ["unitPrice", "totalAmount", "supplierCost", "guide-cash", "Manual_Sell", "segmentSell", "subtotal"])
      expect(isMoneyKey(k)).toBe(true);
    // …while legitimate operational keys stay allowed
    for (const k of ["title", "items", "name", "dayNo", "dayDate", "summary", "hotel", "guide", "transport", "meals", "notes"])
      expect(isMoneyKey(k)).toBe(false);
  });
});

describe("F3.1D — read-view whitelist (static negative money-key scan)", () => {
  const rvBlock = CODE.slice(
    CODE.indexOf("create or replace function public.get_itinerary_readview"),
    CODE.indexOf("revoke all on function public.get_itinerary_readview"),
  );
  // every quoted identifier-like string in the read-view body (built keys + json path args)
  const quoted = [...rvBlock.matchAll(/'([A-Za-z_][A-Za-z0-9_]*)'/g)].map((m) => m[1]);

  it("the read-view exists with the 0039 revoke/grant pattern", () => {
    expect(rvBlock.length).toBeGreaterThan(100);
    expect(CODE).toContain("revoke all on function public.get_itinerary_readview(text, uuid) from public");
    expect(CODE).toContain("grant execute on function public.get_itinerary_readview(text, uuid) to authenticated");
  });

  it("NO forbidden money key appears anywhere in the read-view body", () => {
    expect(quoted.length).toBeGreaterThan(10);
    for (const k of quoted) {
      for (const forbidden of ITINERARY_CONTRIBUTION_NO_MONEY.forbiddenReadviewKeys) {
        expect(normalize(k)).not.toBe(normalize(forbidden));
      }
    }
    // and the stricter guard rule holds for every BUILT key too
    for (const k of quoted) {
      if (k === "quotation" || k === "reservation") continue; // object_type literals, not keys
      expect(isMoneyKey(k)).toBe(false);
    }
  });

  it("the read-view never reads snapshot.results / tiers / manual money paths", () => {
    for (const path of ["'results'", "'tiers'", "'fx'", "'markup'", "'leaders'", "'mSingle'"])
      expect(rvBlock).not.toContain(path);
  });
});

describe("F3.1D — additive policy spec ⇄ migration source cross-check", () => {
  it("spec lists exactly 4 policies with one cmd each", () => {
    expect(ITINERARY_CONTRIBUTION_POLICIES.length).toBe(4);
    expect(ITINERARY_CONTRIBUTION_POLICIES.map((p) => p.cmd).sort()).toEqual(["DELETE", "INSERT", "SELECT", "UPDATE"]);
  });

  it.each(ITINERARY_CONTRIBUTION_POLICIES)("$policy: every pinned fragment appears in its CREATE POLICY statement", ({ policy, mustContain }) => {
    const start = CODE.indexOf(`create policy ${policy} `);
    expect(start).toBeGreaterThan(-1);
    const stmt = CODE.slice(start, CODE.indexOf(";", start));
    for (const fragment of mustContain) expect(stmt).toContain(fragment);
  });

  it("every policy predicate is tenant-anchored and null-safe (coalesce)", () => {
    for (const p of ITINERARY_CONTRIBUTION_POLICIES) {
      expect(p.mustContain).toContain("tenant_id = private.auth_tenant_id()");
      expect(p.mustContain.some((f) => f.startsWith("coalesce("))).toBe(true);
    }
  });

  it("INSERT and DELETE are pinned to status='requested' (owner-initiated, untouched-only delete)", () => {
    for (const cmd of ["INSERT", "DELETE"] as const) {
      const p = ITINERARY_CONTRIBUTION_POLICIES.find((x) => x.cmd === cmd)!;
      expect(p.mustContain).toContain("status = 'requested'");
    }
  });
});

describe("F3.1D — pre-0059 baseline untouched (drift guards)", () => {
  it("the byte-exact POLICIES baseline still has 101 rows and NO itinerary_contribution entry", () => {
    expect(POLICIES.length).toBe(101); // unchanged: verbatim pg-render capture deferred to next staging audit
    expect(POLICIES.some((p) => p.table === ITINERARY_CONTRIBUTION_TABLE)).toBe(false);
    expect(LIVE_TOTALS_AFTER_0059.policies).toBe(101 + 4);
    expect(LIVE_TOTALS_AFTER_0059.pre0059FingerprintMd5).toMatch(/^[0-9a-f]{32}$/);
  });

  it("quotation_select / reservation_select stay plain can_see and reference no F3 objects", () => {
    for (const t of ["quotation", "reservation"]) {
      const sel = POLICIES.find((p) => p.table === t && p.cmd === "SELECT")!;
      expect(classifyQual(sel.qual!)).toBe("can_see");
      expect(sel.qual).not.toContain("itinerary_contribution");
      expect(sel.qual).not.toContain("get_itinerary_readview");
      expect(sel.qual).not.toContain("is_itinerary_object_owner");
    }
  });

  it("itinerary_contribution is NOT a money table and the calculation freeze is intact", () => {
    expect(MONEY_TABLES.some((m) => m.table === ITINERARY_CONTRIBUTION_TABLE)).toBe(false);
    expect(CALCULATION_FREEZE).toContain("authorization-only");
    expect(ITINERARY_CONTRIBUTION_NO_MONEY.forbiddenReadviewKeys.length).toBe(16);
  });
});
