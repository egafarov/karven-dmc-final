// CORE-3A B0 — supplier-assignment migration contract (static source pin; no DB).
// Per repo convention we assert the migration SOURCE encodes the locked B0 invariants (the live
// staging apply + integrity are verified separately in the B0 report). Pins migration 0064.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "../.."); // src/lib/reservation -> src
const SQL = readFileSync(resolve(SRC, "../supabase/migrations/0064_reservation_supplier_assignment.sql"), "utf8");
const has = (re: RegExp) => expect(SQL).toMatch(re);

describe("CORE-3A B0 — supplier assignment migration contract", () => {
  it("creates both tables", () => {
    has(/create table if not exists public\.reservation_supplier_category/);
    has(/create table if not exists public\.reservation_supplier_assignment/);
  });

  it("locks exactly the four readiness categories", () => {
    for (const c of ["hotel", "transport", "guide", "restaurant"]) expect(SQL).toContain(`'${c}'`);
    expect(SQL).not.toMatch(/category in \([^)]*'entrance'/);
    expect(SQL).not.toMatch(/category in \([^)]*'optional'/);
    expect(SQL).not.toMatch(/category in \([^)]*'landmark'/);
  });

  it("locks the category and assignment status vocabularies", () => {
    has(/status in \('not_started','in_progress','complete','na'\)/);
    has(/status in \('assigned','confirmed','cancelled'\)/);
  });

  it("uses category-specific catalogue FKs (no generic/polymorphic id)", () => {
    has(/hotel_supplier_id uuid references public\.supplier\(id\)/);
    has(/restaurant_id uuid references public\.restaurant\(id\)/);
    has(/restaurant_menu_id uuid references public\.restaurant_menu\(id\)/);
    has(/guide_id uuid references public\.guide\(id\)/);
    has(/transport_company_id uuid references public\.transport_company\(id\)/);
    expect(SQL).not.toMatch(/target_type/);
  });

  it("is per-reservation only — no segment/country/day/service columns in B0", () => {
    expect(SQL).not.toMatch(/\bsegment_id\b/);
    expect(SQL).not.toMatch(/\bcountry\b/);
    expect(SQL).not.toMatch(/\bday_id\b/);
    expect(SQL).not.toMatch(/\bservice_id\b/);
    expect(SQL).not.toMatch(/\bitinerary_item_id\b/);
  });

  it("keeps operational assignment separate from the cost ledger", () => {
    expect(SQL).not.toMatch(/cost_line_id/);
    expect(SQL).not.toMatch(/\bamount\b/);
    expect(SQL).not.toMatch(/\bcurrency\b/);
  });

  it("enforces one-target, menu-only-restaurant and unique(reservation,category)", () => {
    has(/constraint rsa_one_target check/);
    has(/constraint rsa_menu_only_restaurant check/);
    has(/unique \(reservation_id, category\)/);
  });

  it("prevents active duplicate targets via partial unique indexes", () => {
    has(/rsa_active_hotel_uix[\s\S]*where status <> 'cancelled'/);
    has(/rsa_active_restaurant_uix/);
    has(/rsa_active_guide_uix/);
    has(/rsa_active_transport_uix/);
  });

  it("derives scope from the reservation and enforces N/A both directions", () => {
    has(/new\.tenant_id := r\.tenant_id/);
    has(/new\.office_id := r\.office_id/);
    has(/cannot set category % to N\/A while active assignments exist/);
    has(/cannot add an active assignment/);
  });

  it("validates hotel-is-hotel and menu-belongs-to-restaurant in the trigger", () => {
    has(/category=hotel/);
    has(/restaurant_menu_id must belong to restaurant_id and the same tenant/);
    has(/no category-state row for reservation/);
  });

  it("enables RLS, scopes by office, and denies Finance writes", () => {
    has(/alter table public\.reservation_supplier_category enable row level security/);
    has(/alter table public\.reservation_supplier_assignment enable row level security/);
    has(/auth_can_see_office/);
    has(/auth_can_manage_office/);
    has(/auth_role\(\) <> 'finance'/);
  });

  it("locks archived reservations and documents no-backfill + rollback", () => {
    has(/block_archived_edit\(\)/);
    has(/NO backfill/i);
    has(/ROLLBACK BLOCK/);
  });

  it("pins new functions with an explicit search_path (advisor-safe)", () => {
    expect((SQL.match(/set search_path to 'public'/g) ?? []).length).toBeGreaterThanOrEqual(2);
  });
});
