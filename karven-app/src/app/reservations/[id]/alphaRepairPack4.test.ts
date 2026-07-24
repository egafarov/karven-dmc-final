// Alpha Repair Pack 4 — catalog & readiness surfacing (NO migration). Pure-unit tests for the one
// new pure helper plus source-pins that lock each RP4 behaviour so it cannot silently regress.
// No DB, no network: the pure model adapter + file reads only. Mirrors the repo source-pin idiom
// (strip comments first, so a pin can never match text that only lives in a comment).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  restaurantPickerSublabel,
  buildSupplierPanelModel,
  type SupplierPanelData,
} from "./supplierAssignmentPanelModel";

const HERE = dirname(fileURLToPath(import.meta.url));
const stripComments = (src: string) => src.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, "");
const read = (rel: string) => stripComments(readFileSync(resolve(HERE, rel), "utf8"));

const RES_PAGE = read("./page.tsx");
const PANEL = read("./SupplierAssignmentPanel.tsx");
const DIRECT = read("./DirectServicesPanel.tsx");
const HOTELS = read("../../hotels/HotelsManager.tsx");
const PARTNER = read("../../partners/[id]/PartnerDetailClient.tsx");
const PAYMENT_CARD = read("../../partners/PaymentCard.tsx");

/* ── §1 — restaurant halal + capacity surfaced where the restaurant is CHOSEN ─────────────────── */
describe("RP4 §1 — restaurant halal + capacity in the reservation supplier picker", () => {
  it("sublabel combines city · ≤capacity · halal, drops missing parts, null when empty", () => {
    expect(restaurantPickerSublabel({ city: "Baku", capacity: 120, halal: "Fully halal" }))
      .toBe("Baku · ≤120 pax · Fully halal");
    expect(restaurantPickerSublabel({ city: "Sheki", capacity: 0, halal: "" })).toBe("Sheki");
    expect(restaurantPickerSublabel({ city: null, capacity: null, halal: "Halal available" }))
      .toBe("Halal available");
    expect(restaurantPickerSublabel({ city: "Baku", capacity: 60 })).toBe("Baku · ≤60 pax");
    expect(restaurantPickerSublabel({ city: null, capacity: null, halal: null })).toBeNull();
    expect(restaurantPickerSublabel({ city: "Not halal test", capacity: null, halal: "Not halal" }))
      .toBe("Not halal test · Not halal"); // "Not halal" is a real signal, never dropped
  });

  it("built restaurant options carry the enriched sublabel while the label stays the plain name", () => {
    const data: SupplierPanelData = {
      hotels: [], menus: [], guides: [], transports: [],
      restaurants: [{ id: "r1", name: "Khan Baghi", city: "Baku", active: true, halal: "Fully halal", capacity: 120 }],
      categoryRows: [{ category: "restaurant", status: "not_started", note: null }],
      assignmentRows: [], roomingReceived: false,
    };
    const model = buildSupplierPanelModel({ data, role: "master", archived: false, cancelled: false });
    const restaurant = model.categories.find((c) => c.category === "restaurant")!;
    const opt = restaurant.options.find((o) => o.id === "r1")!;
    expect(opt.label).toBe("Khan Baghi");
    expect(opt.sublabel).toContain("Fully halal");
    expect(opt.sublabel).toContain("≤120 pax");
  });

  it("the loader selects halal + capacity for the restaurant catalogue (columns exist, no migration)", () => {
    expect(RES_PAGE).toContain('.from("restaurant").select("id, name, city, active, halal, capacity")');
  });
});

/* ── §2 — stop-sale room type is now SETTABLE (was display-only) ───────────────────────────────── */
describe("RP4 §2 — stop-sale room type input", () => {
  it("the stop-sale form exposes a room-type select fed by the hotel's own room_types", () => {
    expect(HOTELS).toContain('aria-label="Room type"');
    expect(HOTELS).toContain("all room types");
    expect(HOTELS).toContain("roomType: e.target.value || null"); // blank → NULL = all rooms (legacy safe)
    expect(HOTELS).toContain("roomTypes={h.room_types ?? []}");
    expect(HOTELS).toContain("roomTypes.map(");
  });
  it("the stop-sale list still distinguishes a specific room type from all rooms", () => {
    expect(HOTELS).toContain('{s.room_type ?? "all rooms"}');
  });
});

/* ── §3 — supplier picker noise already reduced by category + search (pinned, not regressed) ───── */
describe("RP4 §3 — direct-service supplier picker filters by category + search (already OK)", () => {
  it("keeps the category-scoped filter, search box and show-all escape hatch", () => {
    expect(DIRECT).toContain("supplierFilterCategory");
    expect(DIRECT).toContain("showAllSuppliers");
    expect(DIRECT).toContain("supplierSearch");
  });
  // NOTE: true office/country-scoped supplier catalogues need a supplier↔office/country mapping the
  // schema does not carry yet → recorded for Spec Pack S; not implemented in this no-migration pack.
});

/* ── §4 — readiness wording = operational completeness, NOT a pricing/profit check ─────────────── */
describe("RP4 §4 — readiness vs pricing wording", () => {
  it("reworded invoice line + explicit not-a-billing-check caption; ambiguous label removed", () => {
    expect(PANEL).toContain("Operationally ready to invoice");
    expect(PANEL).toContain("Operational completeness only");
    expect(PANEL).toContain("the invoice figures");     // caption clarifies operational ≠ billing
    expect(PANEL).not.toContain("Ready for Invoice:");  // the ambiguous label is gone
  });
});

/* ── §5 — credit limit connected to payment policy by WORDING; visibility unchanged ───────────── */
describe("RP4 §5 — credit-limit placement (wording only)", () => {
  it("adds a caption next to Credit limit pointing at Payment policy", () => {
    expect(PARTNER).toContain("Credit limit");
    expect(PARTNER).toContain("set under Payment policy");
  });
  it("does NOT relocate credit_limit into the role-gated PaymentCard (no visibility/enforcement change)", () => {
    expect(PAYMENT_CARD).not.toContain("credit_limit");
    expect(PAYMENT_CARD).not.toContain("Credit limit");
  });
});

/* ── §6 — direct pricing labelled as manual sale/net, no auto-markup, profit stays gated ───────── */
describe("RP4 §6 — direct pricing markup labels", () => {
  it("states there is no automatic markup and points at the gated P&L card, money-word-free", () => {
    expect(DIRECT).toContain("no automatic markup");
    expect(DIRECT).toContain("shown on the P&amp;L card");
    expect(DIRECT).not.toMatch(/profit|margin/i);   // mirrors the standing direct-panel money-separation guard
  });
});
