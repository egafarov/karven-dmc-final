// P2-CORE-3A B3 — loader + wiring integration pins (static-source only; no live Supabase, no render).
// Verifies the read-only loader queries, the connected action boundary, the reservation-detail mount,
// and the standing scope guards (no service-role, no production ref/secrets, no segment/day/service/
// country concepts, no cost-line linkage) across the B3 files.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (rel: string) => readFileSync(resolve(HERE, rel), "utf8");
const PAGE = read("./page.tsx");
const RDC = read("./ReservationDetailClient.tsx");
const CONNECTED = read("./SupplierAssignmentPanel.connected.tsx");
const VIEW = read("./SupplierAssignmentPanel.tsx");
const MODEL = read("./supplierAssignmentPanelModel.ts");

const B2_ACTIONS = [
  "assignReservationSupplier", "updateReservationSupplierAssignment", "confirmReservationSupplierAssignment",
  "unconfirmReservationSupplierAssignment", "cancelReservationSupplierAssignment",
  "markReservationSupplierCategoryComplete", "markReservationSupplierCategoryNA",
  "reopenReservationSupplierCategory", "updateReservationSupplierCategoryNote",
];

describe("B3 — read-only loader integration (page.tsx)", () => {
  it("loads both supplier-assignment tables scoped to the reservation, cancelled history included", () => {
    expect(PAGE).toContain('.from("reservation_supplier_category").select("category, status, note").eq("reservation_id", id)');
    expect(PAGE).toContain('.from("reservation_supplier_assignment").select("id, category, status, hotel_supplier_id, restaurant_id, restaurant_menu_id, guide_id, transport_company_id, note").eq("reservation_id", id)');
  });
  it("loads all five catalogues with deterministic ordering and safe (no-money) columns", () => {
    expect(PAGE).toContain('.from("supplier").select("id, name, city, active").eq("category", "hotel").order("name")');
    expect(PAGE).toContain('.from("restaurant").select("id, name, city, active, halal, capacity").order("city").order("name")');
    expect(PAGE).toContain('.from("restaurant_menu").select("id, restaurant_id, name, menu_type, applies, active").order("name")');
    expect(PAGE).toContain('.from("guide").select("id, first_name, last_name, nickname, active")');
    expect(PAGE).toContain('.from("transport_company").select("id, name, city, active").order("name")');
  });
  it("does NOT insert/backfill category rows on view, and composes rooming read-only", () => {
    expect(/reservation_supplier_(category|assignment)"\)\.(insert|upsert|update|delete)/.test(PAGE)).toBe(false);
    expect(PAGE).toContain("isRoomingReceived(r.rooming_status");
    expect(PAGE).toContain("role={role}");
    expect(PAGE).toContain("supplierAssignment={supplierAssignment}");
  });
  it("the assignment select never pulls a money/audit column", () => {
    const sel = PAGE.match(/reservation_supplier_assignment"\)\.select\("([^"]*)"\)/)?.[1] ?? "";
    for (const bad of ["cost", "amount", "currency", "confirmed_by", "created_by", "tenant_id", "office_id"]) {
      expect(sel.includes(bad), `assignment select leaks ${bad}`).toBe(false);
    }
  });
});

describe("B3 — connected action boundary + mount", () => {
  it("the connected wrapper binds exactly the nine B2 actions from ../assignmentActions", () => {
    expect(CONNECTED).toMatch(/from "\.\.\/assignmentActions"/);
    for (const a of B2_ACTIONS) expect(CONNECTED, `connected missing ${a}`).toContain(a);
    expect(CONNECTED).toContain("router.refresh()");           // success-refresh convention
  });
  it("the connected wrapper is the ONLY action-import point; view + adapter import none", () => {
    expect(VIEW.includes("assignmentActions")).toBe(false);
    expect(MODEL.includes("assignmentActions")).toBe(false);
    for (const text of [VIEW, MODEL, CONNECTED]) {
      expect(text.includes(".from("), "direct table access").toBe(false);
      expect(text.includes("@/lib/supabase") || text.includes("createClient"), "supabase client").toBe(false);
    }
  });
  it("ReservationDetailClient mounts the connected panel with role + archived/cancelled + data", () => {
    expect(RDC).toContain('from "./SupplierAssignmentPanel.connected"');
    expect(RDC).toContain("<SupplierAssignmentPanelConnected");
    expect(RDC).toContain('archived={r.status === "archived"}');
    expect(RDC).toContain('cancelled={r.status === "cancelled"}');
    expect(RDC).toContain("data={props.supplierAssignment}");
  });
});

describe("B3 — standing scope + secret guards (new files)", () => {
  const NEW_FILES: ReadonlyArray<readonly [string, string]> = [["view", VIEW], ["adapter", MODEL], ["connected", CONNECTED]];
  it("no service-role, no hardcoded Supabase host/ref, no leaked secret token", () => {
    for (const [name, text] of NEW_FILES) {
      expect(/service[-_]?role/i.test(text), `${name}: service role`).toBe(false);
      expect(/\.supabase\.co|eyJ[A-Za-z0-9_-]{8}|postgres:\/\/|[a-z]{20}\.supabase/.test(text), `${name}: secret-ish`).toBe(false);
    }
  });
  it("no per-segment/day/service/country scope concepts creep into the panel surface", () => {
    for (const [name, text] of NEW_FILES) {
      for (const bad of ["reservation_segment", "segment_id", "itinerary_day", "per-day", "per-segment", "day_id", "service_id"]) {
        expect(text.includes(bad), `${name} references ${bad}`).toBe(false);
      }
    }
  });
  it("no Final-Itinerary / Invoice generation or cost-line modules are imported by the panel", () => {
    for (const [name, text] of NEW_FILES) {
      for (const bad of ["invoice/lines", "reservation/pl", "costsheet", "final-itinerary", "voucher", "reservation_cost"]) {
        expect(text.includes(bad), `${name} imports ${bad}`).toBe(false);
      }
    }
  });
});
