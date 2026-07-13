// CORE-3A B2 — server-actions contract (static source pin). Runtime execution needs Next/Supabase
// context, so we pin the source: it is a "use server" module that calls ONLY the approved atomic RPCs
// (never raw multi-step table writes), resolves the signed-in user (never service-role), reuses the B1
// domain model, returns a structured discriminated result, revalidates, and imports no cost-line/rooming/UI.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = readFileSync(resolve(HERE, "./assignmentActions.ts"), "utf8");
const has = (re: RegExp) => expect(SRC).toMatch(re);

const ACTIONS = [
  "assignReservationSupplier", "updateReservationSupplierAssignment", "confirmReservationSupplierAssignment",
  "unconfirmReservationSupplierAssignment", "cancelReservationSupplierAssignment",
  "markReservationSupplierCategoryComplete", "markReservationSupplierCategoryNA",
  "reopenReservationSupplierCategory", "updateReservationSupplierCategoryNote",
];

describe("CORE-3A B2 — assignment server actions contract", () => {
  it("is a 'use server' module", () => expect(SRC.trimStart()).toMatch(/^"use server";/));
  it("exports the nine async server actions", () => {
    for (const a of ACTIONS) has(new RegExp(`export async function ${a}\\b`));
  });
  it("calls only the approved atomic RPCs (no raw multi-step table writes)", () => {
    has(/supabase\.rpc\("core3a_/);
    expect(SRC).not.toMatch(/\.from\(["']reservation_supplier_(category|assignment)["']\)/);
  });
  it("resolves the signed-in user via actionContext (never service-role/admin client)", () => {
    has(/@\/lib\/supabase\/actionContext/);
    expect(SRC).not.toMatch(/supabase\/admin/);
    expect(SRC).not.toMatch(/service_role/);
  });
  it("reuses the B1 domain model for category validation", () => {
    has(/@\/lib\/reservation\/supplierAssignment/);
    has(/isSupplierAssignmentCategory/);
  });
  it("returns a structured discriminated result and revalidates the reservation page", () => {
    has(/ok: true/);
    has(/ok: false/);
    has(/code:/);
    has(/revalidatePath\(`\/reservations\/\$\{/);
  });
  it("never accepts client-supplied identity/audit/status (DB derives them)", () => {
    expect(SRC).not.toMatch(/p_tenant_id|p_office_id|p_created_by|p_confirmed_by|p_status\b/);
  });
  it("imports no cost-line / rooming / document coupling and never redirects", () => {
    expect(SRC).not.toMatch(/reservation_cost|costActions/);
    expect(SRC).not.toMatch(/from ["'][^"']*rooming/);
    expect(SRC).not.toMatch(/\bredirect\(/);
  });
  it("contains no production ref or secret", () => {
    expect(SRC).not.toMatch(/\.supabase\.co|postgres:\/\/|eyJ[A-Za-z0-9_-]{6}/);
  });
});
