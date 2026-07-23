// Direct Reservations PR-3 — client-safe document projection tests.
import { describe, it, expect } from "vitest";
import { docServiceList } from "./docServices";

describe("docServiceList — client-safe document projection (PR-3)", () => {
  const rows = [
    { name: "Gala dinner", category: "gala", service_date: "2026-08-11", status: "active" },
    { name: "Airport transfer", category: "transport", service_date: "2026-08-10", status: "active" },
    { name: "Cancelled thing", category: "other", service_date: "2026-08-09", status: "cancelled" },
    { name: "Undated permit", category: "permit", service_date: null, status: "active" },
  ];
  it("active only, dated first ascending, undated last; category → human label", () => {
    expect(docServiceList(rows)).toEqual([
      { name: "Airport transfer", date: "2026-08-10", category: "Transport" },
      { name: "Gala dinner", date: "2026-08-11", category: "Gala / Event dinner" },
      { name: "Undated permit", date: null, category: "Permits / Fees" },
    ]);
  });
  it("projection exposes ONLY name/date/category — money keys cannot pass through", () => {
    const smuggled = { ...rows[0], sell_unit_price: 30, cost_unit_price: 60, supplier_id: "x" };
    const out = docServiceList([smuggled]);
    expect(Object.keys(out[0]).sort()).toEqual(["category", "date", "name"]);
  });
  it("same-date and undated lines keep the OPERATOR'S entry order (stable sort — MICE sequence)", () => {
    const twin = [
      { name: "B walk", category: "other", service_date: "2026-08-10", status: "active" },
      { name: "A ride", category: "other", service_date: "2026-08-10", status: "active" },
      { name: "Z setup", category: "av_equipment", service_date: null, status: "active" },
      { name: "A strike", category: "av_equipment", service_date: null, status: "active" },
    ];
    expect(docServiceList(twin).map((x) => x.name)).toEqual(["B walk", "A ride", "Z setup", "A strike"]);
    expect(docServiceList([])).toEqual([]);
  });
});
