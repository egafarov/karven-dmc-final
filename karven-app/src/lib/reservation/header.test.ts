import { describe, it, expect } from "vitest";
import {
  routeFromProgram, routeFromStays, paxSummary, serviceConfirmSummary, archiveCountdown,
  paymentStatus, tourPhaseLabel, mergeHeaderIntoSnapshot, headerFieldsFromSnapshot,
  capText, HEADER_TEXT_MAX,
} from "./header";

describe("routeFromProgram", () => {
  const program = [
    { title: "Day 1 — Baku" },
    { title: "Day 2 — Baku" },
    { title: "Day 3 — Gabala" },
    { title: "Day 4" },
    { title: "Day 5 - Sheki" },
  ];
  it("derives distinct consecutive places from day titles", () => {
    expect(routeFromProgram(program)).toBe("Baku → Gabala → Sheki");
  });
  it("override takes precedence", () => {
    expect(routeFromProgram(program, "Baku → Shahdag → Baku")).toBe("Baku → Shahdag → Baku");
  });
  it("empty / malformed programme → empty string", () => {
    expect(routeFromProgram(undefined)).toBe("");
    expect(routeFromProgram([])).toBe("");
    expect(routeFromProgram([{ title: "Day 1" }, { title: "Day 2" }])).toBe("");
    expect(routeFromProgram("nonsense")).toBe("");
  });
});

/* ---- E3 — routeFromStays (stays-city fallback, spec P1_E1 §B) ---- */

describe("routeFromStays", () => {
  const cities = { h1: "Baku", h2: "Gabala", h3: "Sheki", hNoCity: "" };

  it("derives cities in stay order; caller uses it ONLY when programme route is empty (bare Day N)", () => {
    // fallback contract at the call site: routeFromProgram first, stays only when ""
    expect(routeFromProgram([{ title: "Day 1" }, { title: "Day 2" }])).toBe(""); // trigger case
    expect(routeFromStays([{ hotelId: "h1" }, { hotelId: "h2" }, { hotelId: "h3" }], cities)).toBe("Baku → Gabala → Sheki");
  });

  it("meaningful programme route stays authoritative (routeFromProgram unchanged)", () => {
    expect(routeFromProgram([{ title: "Day 1 — Baku" }, { title: "Day 2 — Gabala" }])).toBe("Baku → Gabala");
    expect(routeFromProgram([{ title: "Day 1 — Baku" }], "Manual Route")).toBe("Manual Route"); // override precedence intact
  });

  it("consecutive same-city stays dedupe case-insensitively", () => {
    expect(routeFromStays([{ hotelId: "h1" }, { hotelId: "h1" }, { hotelId: "h2" }], { h1: "Baku", h2: "gabala" })).toBe("Baku → gabala");
    expect(routeFromStays([{ hotelId: "a" }, { hotelId: "b" }], { a: "BAKU", b: "baku" })).toBe("BAKU");
  });

  it("non-consecutive returns are preserved (Baku → Gabala → Baku)", () => {
    expect(routeFromStays([{ hotelId: "h1" }, { hotelId: "h2" }, { hotelId: "h1" }], cities)).toBe("Baku → Gabala → Baku");
  });

  it("manual stays / missing hotelId / missing catalogue city are skipped — hotel names never leak", () => {
    expect(routeFromStays([{ hotelId: "" }, { hotelId: undefined }, { hotelId: "hNoCity" }, { hotelId: "unknown" }, { hotelId: "h2" }], cities)).toBe("Gabala");
  });

  it("empty/invalid stays → empty string (screen keeps its dash fallback)", () => {
    expect(routeFromStays([], cities)).toBe("");
    expect(routeFromStays(undefined, cities)).toBe("");
    expect(routeFromStays(null, cities)).toBe("");
  });

  it(`long routes are capped with the shared capText (${HEADER_TEXT_MAX})`, () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ hotelId: `h${i}` }));
    const map = Object.fromEntries(many.map((s, i) => [s.hotelId, `City${i}LongName`]));
    const out = routeFromStays(many, map);
    expect(out.length).toBeLessThanOrEqual(HEADER_TEXT_MAX); // capped via shared capText
    expect(out.startsWith("City0LongName → City1LongName")).toBe(true);
    expect(capText("  x  ")).toBe("x"); // shared cap helper contract stays intact
  });

  it("pure & idempotent: same inputs same output, inputs not mutated", () => {
    const stays = [{ hotelId: "h1" }, { hotelId: "h2" }];
    const frozen = JSON.stringify(stays);
    const a = routeFromStays(stays, cities);
    const b = routeFromStays(stays, cities);
    expect(a).toBe(b);
    expect(JSON.stringify(stays)).toBe(frozen);
  });
});

describe("paxSummary", () => {
  it("uses the largest results tier + leaders as FOC", () => {
    const s = { results: [{ pax: 15 }, { pax: 23 }], leaders: [{ cost: null }] };
    const p = paxSummary(s, 0);
    expect(p.pax).toBe(23);
    expect(p.foc).toBe(1);
    expect(p.label).toBe("23+1 FOC");
  });
  it("adds names-entered progress when travelers exist", () => {
    const s = { results: [{ pax: 8 }], leaders: [] };
    expect(paxSummary(s, 8).label).toBe("8 · names 8/8");
  });
  it("falls back to travelers count, then —", () => {
    expect(paxSummary({}, 5).label).toBe("5");
    expect(paxSummary(null, 0).label).toBe("—");
  });
});

describe("serviceConfirmSummary", () => {
  it("counts confirmed vs non-cancelled", () => {
    const r = serviceConfirmSummary([
      { status: "confirmed" }, { status: "pending" }, { status: "confirmed" },
      { status: "cancelled" }, { status: "pending" },
    ]);
    expect(r).toEqual({ confirmed: 2, total: 4, label: "2/4 confirmed" });
  });
  it("all cancelled / empty → —", () => {
    expect(serviceConfirmSummary([{ status: "cancelled" }]).label).toBe("—");
    expect(serviceConfirmSummary([]).label).toBe("—");
  });
});

describe("archiveCountdown", () => {
  it("archived reservation", () => {
    expect(archiveCountdown("archived", "2026-06-01", "2026-07-02").state).toBe("archived");
  });
  it("completed → end + 14 days countdown", () => {
    const a = archiveCountdown("completed", "2026-06-25", "2026-07-02");
    expect(a.state).toBe("scheduled");
    expect(a.date).toBe("2026-07-09");
    expect(a.daysLeft).toBe(7);
    expect(a.label).toBe("auto-archives in 7d (2026-07-09)");
  });
  it("completed past due → archiving due", () => {
    expect(archiveCountdown("completed", "2026-06-01", "2026-07-02").label).toBe("archiving due");
  });
  it("live statuses → none", () => {
    expect(archiveCountdown("confirmed", "2026-11-11", "2026-07-02").state).toBe("none");
    expect(archiveCountdown("completed", null, "2026-07-02").state).toBe("none");
  });
});

describe("paymentStatus (AR only)", () => {
  it("no invoice", () => expect(paymentStatus(0, 0, false)).toEqual({ state: "none", due: 0, label: "No invoice" }));
  it("unpaid", () => {
    const p = paymentStatus(1000, 0, true);
    expect(p.state).toBe("unpaid"); expect(p.due).toBe(1000);
  });
  it("partial", () => {
    const p = paymentStatus(1000, 400, true);
    expect(p.state).toBe("partial"); expect(p.due).toBe(600);
  });
  it("paid", () => expect(paymentStatus(1000, 1000, true).state).toBe("paid"));
  it("overpaid clamps due to 0", () => {
    const p = paymentStatus(1000, 1200, true);
    expect(p.state).toBe("paid"); expect(p.due).toBe(0);
  });
});

describe("tourPhaseLabel", () => {
  it("before / during / after / today", () => {
    expect(tourPhaseLabel("2026-11-08", "2026-11-11", "2026-07-02")).toBe("departs in 129d");
    expect(tourPhaseLabel("2026-11-08", "2026-11-11", "2026-11-09")).toBe("day 2 of tour");
    expect(tourPhaseLabel("2026-11-08", "2026-11-11", "2026-11-20")).toBe("ended 9d ago");
    expect(tourPhaseLabel("2026-07-02", null, "2026-07-02")).toBe("departs today");
    expect(tourPhaseLabel(null, null, "2026-07-02")).toBe("");
  });
});

describe("mergeHeaderIntoSnapshot — snapshot safety", () => {
  const snap = {
    fx: { USD: 1, AZN: 1.7 },
    results: [{ pax: 8, sell: 1450 }],
    program: [{ title: "Day 1 — Baku", items: [] }],
    stays: [{ hotelId: "h1", hotelName: "Wyndham", nights: 3 }],
    tiers: [{ pax: 8, veh: "bus", pct: 25, pp: 0 }],
    leaders: [{ cost: null }],
    lines: [], overrides: { a: 1 },
  };
  it("merges route + flights and preserves EVERY existing key untouched", () => {
    const out = mergeHeaderIntoSnapshot(snap, { route: "Baku → Sheki", flightsArrival: "J2 023 10:40", flightsDeparture: "J2 024 18:15" });
    expect(out.route).toBe("Baku → Sheki");
    expect(out.flights).toEqual({ arrival: "J2 023 10:40", departure: "J2 024 18:15" });
    for (const k of Object.keys(snap)) expect(out[k]).toEqual((snap as Record<string, unknown>)[k]);
    // original object not mutated
    expect((snap as Record<string, unknown>).route).toBeUndefined();
  });
  it("partial patch keeps the other flight leg", () => {
    const a = mergeHeaderIntoSnapshot(snap, { flightsArrival: "J2 023" });
    const b = mergeHeaderIntoSnapshot(a, { flightsDeparture: "J2 024" });
    expect(b.flights).toEqual({ arrival: "J2 023", departure: "J2 024" });
  });
  it("empty string clears a field; empty flights object is removed", () => {
    const withAll = mergeHeaderIntoSnapshot(snap, { route: "X", flightsArrival: "A", flightsDeparture: "D" });
    const cleared = mergeHeaderIntoSnapshot(withAll, { route: "", flightsArrival: "", flightsDeparture: "" });
    expect(cleared.route).toBeUndefined();
    expect(cleared.flights).toBeUndefined();
    expect(cleared.fx).toEqual(snap.fx);
  });
  it("tolerates null / non-object snapshots", () => {
    expect(mergeHeaderIntoSnapshot(null, { route: "R" })).toEqual({ route: "R" });
    expect(mergeHeaderIntoSnapshot("junk", { route: "R" })).toEqual({ route: "R" });
  });
});

describe("capText / length caps and trimming", () => {
  it("trims and caps to HEADER_TEXT_MAX", () => {
    expect(capText("  hello  ")).toBe("hello");
    expect(capText("x".repeat(500)).length).toBe(HEADER_TEXT_MAX);
    expect(capText(null)).toBe("");
  });
  it("merge applies caps to route and flights", () => {
    const out = mergeHeaderIntoSnapshot({}, { route: " " + "r".repeat(500), flightsArrival: "a".repeat(500) });
    expect((out.route as string).length).toBe(HEADER_TEXT_MAX);
    expect(((out.flights as { arrival: string }).arrival).length).toBe(HEADER_TEXT_MAX);
  });
});

describe("headerFieldsFromSnapshot", () => {
  it("reads stored fields tolerantly", () => {
    expect(headerFieldsFromSnapshot({ route: "R", flights: { arrival: "A", departure: "D" } }))
      .toEqual({ route: "R", arrival: "A", departure: "D" });
    expect(headerFieldsFromSnapshot(null)).toEqual({ route: "", arrival: "", departure: "" });
    expect(headerFieldsFromSnapshot({ flights: "junk" })).toEqual({ route: "", arrival: "", departure: "" });
  });
});

describe("security — no finance fields in helper outputs", () => {
  const FORBIDDEN = ["profit", "margin", "cost", "commission", "pl", "ap", "settlement"];
  const outputs: Record<string, unknown>[] = [
    paxSummary({ results: [{ pax: 8 }], leaders: [] }, 8) as unknown as Record<string, unknown>,
    serviceConfirmSummary([{ status: "confirmed" }]) as unknown as Record<string, unknown>,
    archiveCountdown("completed", "2026-06-25", "2026-07-02") as unknown as Record<string, unknown>,
    paymentStatus(1000, 400, true) as unknown as Record<string, unknown>,
    mergeHeaderIntoSnapshot({}, { route: "R" }),
    headerFieldsFromSnapshot({}) as unknown as Record<string, unknown>,
  ];
  it("no helper output object carries profit/cost/margin/commission/P&L/AP keys", () => {
    for (const o of outputs) {
      for (const k of Object.keys(o)) {
        expect(FORBIDDEN.includes(k.toLowerCase()), `forbidden key ${k}`).toBe(false);
      }
    }
  });
});
