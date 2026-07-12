// CORE-3A B2 — supplier-assignment persistence contract (static source pin of migration 0065).
// The live staging apply, atomicity and role-impersonation security are proven separately in the B2
// report; here we pin that the migration source encodes the locked security + operation contract.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "../..");
const MIG = readFileSync(resolve(SRC, "../supabase/migrations/0065_supplier_assignment_operations.sql"), "utf8");
const has = (re: RegExp) => expect(MIG).toMatch(re);

const RPCS = [
  "core3a_assign_supplier", "core3a_update_assignment", "core3a_confirm_assignment",
  "core3a_unconfirm_assignment", "core3a_cancel_assignment", "core3a_mark_category_complete",
  "core3a_mark_category_na", "core3a_reopen_category", "core3a_update_category_note",
];

describe("CORE-3A B2 — persistence/migration 0065 contract", () => {
  it("defines all nine atomic RPCs in public", () => {
    for (const fn of RPCS) has(new RegExp(`create or replace function public\\.${fn}\\(`));
  });
  it("grants EXECUTE only to authenticated (revoked from public + anon)", () => {
    for (const fn of RPCS) {
      has(new RegExp(`revoke all on function public\\.${fn}\\([^)]*\\) from public, anon;`));
      has(new RegExp(`grant execute on function public\\.${fn}\\([^)]*\\) to authenticated;`));
    }
  });
  it("keeps the atomic RPCs SECURITY INVOKER (only the 2 capability guards are DEFINER)", () => {
    expect((MIG.match(/security definer/g) ?? []).length).toBe(2);
  });
  it("pins search_path on every new function (advisor-safe)", () => {
    expect((MIG.match(/set search_path to 'public'/g) ?? []).length).toBeGreaterThanOrEqual(RPCS.length + 2);
  });
  it("enforces the role-transition matrix in un-bypassable capability triggers", () => {
    has(/create trigger core3a_assignment_capability before insert or update on public\.reservation_supplier_assignment/);
    has(/create trigger core3a_category_capability before insert or update on public\.reservation_supplier_category/);
    has(/not in \('master','admin'\)/);
    has(/ROLE_NOT_ALLOWED/);
  });
  it("removes hard delete from the authenticated API", () => {
    has(/revoke delete on public\.reservation_supplier_category from authenticated, anon/);
    has(/revoke delete on public\.reservation_supplier_assignment from authenticated, anon/);
  });
  it("blocks reactivation of a cancelled row and clears confirm audit on cancel", () => {
    has(/ASSIGNMENT_ALREADY_CANCELLED/);
    has(/status='cancelled', confirmed_by=null, confirmed_at=null/);
  });
  it("assign is atomic: upserts the category AND inserts the assignment", () => {
    const assign = MIG.slice(MIG.indexOf("function public.core3a_assign_supplier"));
    expect(assign).toMatch(/insert into public\.reservation_supplier_category/);
    expect(assign).toMatch(/insert into public\.reservation_supplier_assignment/);
  });
  it("exposes stable machine-readable error codes", () => {
    for (const c of ["ROLE_NOT_ALLOWED", "OFFICE_NOT_ALLOWED", "RESERVATION_ARCHIVED", "DUPLICATE_ACTIVE_TARGET", "CATEGORY_IS_NA", "UNCONFIRMED_ASSIGNMENTS_EXIST", "NO_ACTIVE_ASSIGNMENTS", "ASSIGNMENT_NOT_CONFIRMED"]) {
      expect(MIG).toContain(c);
    }
  });
  it("derives audit from auth.uid() and never uses service-role or 0064 edits", () => {
    has(/confirmed_by=auth\.uid\(\)/);
    has(/completed_by=auth\.uid\(\)/);
    expect(MIG).not.toMatch(/service_role/);
    expect(MIG).not.toMatch(/alter table public\.reservation_supplier/);
  });
  it("documents a rollback block", () => has(/ROLLBACK BLOCK/));
});
