import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

// Source-pin the S3c-1 structural guarantees: persistence of approved commercial date ranges is
// ADDITIVE + APP-ONLY. It adds ONE optional snapshot key (`saleRanges`) through a PURE module,
// enforces owner-office approval in the save actions, changes NO pricing formula, touches NO
// reservation-truth logic, and adds NO database migration.

const read = (...p: string[]) => readFileSync(join(process.cwd(), "src", ...p), "utf8");

describe("S3c-1 structural guard — additive, app-only, owner-office gated, NO migration", () => {
  it("the saleRanges module is PURE — no supabase / save-action / DB-write / React", () => {
    const src = read("lib", "quote", "saleRanges.ts");
    for (const forbidden of ["supabase", "createClient", "/actions", "use server", "use client", ".insert(", ".upsert(", ".delete("]) {
      expect(src, `saleRanges.ts must not contain "${forbidden}"`).not.toContain(forbidden);
    }
  });

  it("the snapshot persists the additive saleRanges key without importing the derivation lib", () => {
    const snap = read("lib", "quote", "snapshot.ts");
    expect(snap).toContain("saleRanges");
    expect(snap).toContain("coerceSaleRanges"); // tolerant additive coercion, like tourDuration
    expect(snap).not.toContain("pricing-range");
  });

  it("the save actions ENFORCE owner-office approval + server-stamped provenance", () => {
    const actions = read("app", "quote", "actions.ts");
    expect(actions).toContain("assertCanApproveSaleRanges"); // Admin/Master-only gate
    expect(actions).toContain("stampSaleRangesApproval");     // server-trusted approvedBy/office/at
  });

  it("the pricing ENGINE is untouched by S3c-1 (no saleRanges; no pricing-range; formulas intact)", () => {
    const engine = read("lib", "pricing", "engine.ts");
    expect(engine).not.toContain("saleRanges");
    expect(engine).not.toContain("pricing-range");
    expect(engine).toContain("export function sellLocal");
    expect(engine).toContain("export function netCost");
  });

  it("the RESERVATION truth layer is untouched by S3c-1 (inherits saleRanges only via snapshot copy)", () => {
    const truth = read("lib", "reservation", "truth.ts");
    expect(truth).not.toContain("saleRanges");
    expect(truth).not.toContain("pricing-range");
  });

  it("S3c-1 adds NO database migration (app-only) — every migration above 0077 is registered", () => {
    const migs = readdirSync(join(process.cwd(), "supabase", "migrations")).filter((f) => f.endsWith(".sql"));
    for (const f of migs) {
      expect(f, `unexpected S3c-1 migration ${f}`).not.toMatch(/s3c|sale[_-]?range|commercial[_-]?range/i);
    }
    // S3c-1 itself stopped at 0077. LATER slices may legitimately add higher-numbered migrations,
    // but each one must be registered here against its owning slice: an UNREGISTERED migration
    // above 0077 still fails this guard, so it keeps exactly the teeth it had as `toBe(77)`.
    const above77 = migs.filter((f) => (parseInt(f.slice(0, 4), 10) || 0) > 77).sort();
    expect(above77, "register the new migration and its owning slice in this guard").toEqual([
      "0078_reservation_hold_lines.sql", // S3e-1 — hotel hold lines. NOT S3c-1.
      "0079_partner_catalogue_lockdown.sql", // PCL-01 — partner catalogue RLS. NOT S3c-1.
      "0080_partner_binding_visibility.sql", // PCL-02 — partner binding visibility. NOT S3c-1.
      "0081_itinerary_readview_anon_revoke.sql", // SEC-01 — anon EXECUTE revoke. NOT S3c-1.
      "0082_old_write_rpcs_anon_revoke.sql", // SEC-02 — anon revoke, four write RPCs. NOT S3c-1.
      "0083_hotel_catalogue_role_write.sql", // HOTEL-RLS-01 — hotel catalogue write RLS. NOT S3c-1.
      "0084_hotel_catalogue_audit.sql", // HOTEL-AUDIT-01 — hotel catalogue audit trail. NOT S3c-1.
    ]);
  });
});
