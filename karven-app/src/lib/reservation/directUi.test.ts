// Direct Reservations PR-2 — pure UI-model tests.
import { describe, it, expect } from "vitest";
import { SERVICE_LINE_CATEGORIES } from "./direct";
import {
  SERVICE_CATEGORY_OPTIONS, categoryLabel, categoryFromLabel, supplierFilterCategory,
  effectiveQty, lineTotal,
  emptyServiceLineDraft, validateServiceLineDraft,
  emptyDirectCreateDraft, validateDirectCreate,
} from "./directUi";

describe("category options — EXACTLY the 0073 CHECK set (list conflict would block PR-2)", () => {
  it("option values equal SERVICE_LINE_CATEGORIES in order", () => {
    expect(SERVICE_CATEGORY_OPTIONS.map((o) => o.value)).toEqual([...SERVICE_LINE_CATEGORIES]);
  });
  it("every option has a human label; unknown value falls back to itself", () => {
    for (const o of SERVICE_CATEGORY_OPTIONS) expect(o.label.length).toBeGreaterThan(2);
    expect(categoryLabel("av_equipment")).toBe("AV / Equipment");
    expect(categoryLabel("spaceship")).toBe("spaceship");
  });
});

describe("supplier-picker filter (UX mapping, distinct from cost accounting)", () => {
  it("core categories map to themselves", () => {
    for (const c of ["hotel", "transport", "guide", "entrance"]) expect(supplierFilterCategory(c)).toBe(c);
  });
  it("restaurant AND gala both suggest restaurant suppliers", () => {
    expect(supplierFilterCategory("restaurant")).toBe("restaurant");
    expect(supplierFilterCategory("gala")).toBe("restaurant");
  });
  it("MICE specials suggest 'other' suppliers", () => {
    for (const c of ["entertainment", "av_equipment", "decor", "photography", "permit", "other"]) {
      expect(supplierFilterCategory(c)).toBe("other");
    }
  });
});

describe("display money math mirrors the RPC", () => {
  it("'total' basis forces qty 1 (typed qty ignored)", () => {
    expect(effectiveQty("total", 20)).toBe(1);
    expect(lineTotal("total", 20, 700)).toBe(700);
  });
  it("'pp' multiplies by qty, cents-first", () => {
    expect(lineTotal("pp", 20, 100)).toBe(2000);
    expect(lineTotal("pp", 3, 33.335)).toBe(100.02); // unit rounds to 33.34 first (RPC parity)
  });
  it("garbage numbers never NaN the total", () => {
    expect(lineTotal("pp", Number.NaN, Number.NaN)).toBe(0);
  });
});

describe("service-line draft validation (friendly mirror of the backend rules)", () => {
  const base = { ...emptyServiceLineDraft(20), name: "Gala dinner", category: "gala" };
  it("pp defaults qty from expected_pax", () => {
    expect(emptyServiceLineDraft(20).sellQty).toBe(20);
    expect(emptyServiceLineDraft(null).sellQty).toBe(1);
  });
  it("valid zero-cost line without supplier passes", () => {
    expect(validateServiceLineDraft({ ...base, sellUnitPrice: 100, costUnitPrice: 0 })).toBeNull();
  });
  it("supplier required exactly when cost total > 0", () => {
    expect(validateServiceLineDraft({ ...base, costBasis: "total", costUnitPrice: 500 }))
      .toBe("Supplier is required when the service has a supplier cost.");
    expect(validateServiceLineDraft({ ...base, costBasis: "total", costUnitPrice: 500, supplierId: "s1" })).toBeNull();
  });
  it("name / category / pp-qty / negative / currency problems are caught", () => {
    expect(validateServiceLineDraft({ ...base, name: " " })).toContain("name is required");
    expect(validateServiceLineDraft({ ...base, category: "spaceship" })).toBe("Unknown service category.");
    expect(validateServiceLineDraft({ ...base, sellBasis: "pp", sellQty: 0 })).toContain("greater than zero");
    expect(validateServiceLineDraft({ ...base, sellUnitPrice: -1 })).toContain("zero or positive");
    expect(validateServiceLineDraft({ ...base, costCurrency: "US" })).toContain("3-letter");
  });
  it("'total' cost with qty 0 typed still validates (qty is forced to 1)", () => {
    expect(validateServiceLineDraft({ ...base, costBasis: "total", costQty: 0, costUnitPrice: 300, supplierId: "s1" })).toBeNull();
  });
});

describe("direct-create draft validation (mirror of createDirectReservation)", () => {
  const ok = { ...emptyDirectCreateDraft(), partnerId: "p1", startDate: "2026-08-01", endDate: "2026-08-03" };
  it("valid draft passes", () => expect(validateDirectCreate(ok)).toBeNull());
  it("partner required", () => expect(validateDirectCreate({ ...ok, partnerId: "" })).toContain("Partner is required"));
  it("dates required and ordered", () => {
    expect(validateDirectCreate({ ...ok, endDate: "" })).toContain("dates are required");
    expect(validateDirectCreate({ ...ok, endDate: "2026-07-31" })).toContain("before the start date");
  });
  it("pax >= 1; sale ccy USD/EUR only", () => {
    expect(validateDirectCreate({ ...ok, pax: 0 })).toContain("at least 1");
    expect(validateDirectCreate({ ...ok, saleCurrency: "AZN" as never })).toContain("USD or EUR");
  });
});

describe("categoryFromLabel — catalog free-text type → category value (quick-pick prefill)", () => {
  it("matches labels and raw values, case-insensitively", () => {
    expect(categoryFromLabel("Transport")).toBe("transport");
    expect(categoryFromLabel("gala / event dinner")).toBe("gala");
    expect(categoryFromLabel("AV / Equipment")).toBe("av_equipment");
    expect(categoryFromLabel("av_equipment")).toBe("av_equipment");
  });
  it("no match / empty / null → null (caller keeps the current selection — never guess)", () => {
    expect(categoryFromLabel("Spaceship")).toBeNull();
    expect(categoryFromLabel("")).toBeNull();
    expect(categoryFromLabel(null)).toBeNull();
    expect(categoryFromLabel(undefined)).toBeNull();
  });
});
