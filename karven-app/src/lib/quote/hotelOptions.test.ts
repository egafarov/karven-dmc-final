import { describe, it, expect } from "vitest";
import {
  coerceAlts, coerceOrSimilar, optionNames, printsOrSimilar, anyOrSimilar,
  staysHaveAlts, applyPicksToSnapshot, findDuplicateOptions, MAX_ALTS, ALT_NAME_MAX,
} from "./hotelOptions";
import { parseSnapshot } from "./snapshot";
import { buildQuoteHotels, type Stay } from "./build";

/* ---------------- coercion ---------------- */

describe("coerceAlts", () => {
  it("keeps valid alts (catalogue or typed), max 2, names trimmed + capped", () => {
    const alts = coerceAlts([
      { hotelId: "h2", hotelName: "  Hilton Baku  " },
      { hotelName: "x".repeat(500) },
      { hotelId: "h4", hotelName: "Dropped — over the cap" },
    ]);
    expect(alts.length).toBe(MAX_ALTS);
    expect(alts[0]).toEqual({ hotelId: "h2", hotelName: "Hilton Baku" });
    expect(alts[1].hotelId).toBeUndefined();
    expect(alts[1].hotelName.length).toBe(ALT_NAME_MAX);
  });
  it("drops junk entries and tolerates junk input", () => {
    expect(coerceAlts([{ hotelName: "" }, null, 42, { foo: "bar" }])).toEqual([]);
    expect(coerceAlts("junk")).toEqual([]);
    expect(coerceAlts(undefined)).toEqual([]);
  });
});

describe("coerceOrSimilar", () => {
  it("defaults to true; only explicit false disables", () => {
    expect(coerceOrSimilar(undefined)).toBe(true);
    expect(coerceOrSimilar(null)).toBe(true);
    expect(coerceOrSimilar("no")).toBe(true);
    expect(coerceOrSimilar(true)).toBe(true);
    expect(coerceOrSimilar(false)).toBe(false);
  });
});

/* ---------------- snapshot round-trip (critical back-compat) ---------------- */

describe("parseSnapshot carries alts/orSimilar through the editor round-trip", () => {
  const base = { tiers: [{ pax: 20, veh: "bus", pct: 12, pp: 0 }] };
  it("preserves options on save → reopen (coerceStay no longer drops them)", () => {
    const s = parseSnapshot({
      ...base,
      stays: [{ hotelId: "h1", hotelName: "Wyndham Baku", nights: 3, alts: [{ hotelId: "h2", hotelName: "Hilton Baku" }, { hotelName: "Marriott Baku" }], orSimilar: false }],
    })!;
    expect(s.stays[0].alts).toEqual([{ hotelId: "h2", hotelName: "Hilton Baku" }, { hotelName: "Marriott Baku" }]);
    expect(s.stays[0].orSimilar).toBe(false);
    // a second round-trip (reopen → save → reopen) must be stable
    const s2 = parseSnapshot({ ...base, stays: s.stays })!;
    expect(s2.stays[0].alts).toEqual(s.stays[0].alts);
    expect(s2.stays[0].orSimilar).toBe(false);
  });
  it("old snapshots (no options) default to [] / true — unchanged behavior", () => {
    const s = parseSnapshot({ ...base, stays: [{ hotelId: "h", hotelName: "H", nights: 3 }] })!;
    expect(s.stays[0].alts).toEqual([]);
    expect(s.stays[0].orSimilar).toBe(true);
  });
  it(">2 alts truncated; junk alts removed", () => {
    const s = parseSnapshot({
      ...base,
      stays: [{ hotelName: "H", alts: [{ hotelName: "A" }, "junk", { hotelName: "B" }, { hotelName: "C" }] }],
    })!;
    expect(s.stays[0].alts.map((a) => a.hotelName)).toEqual(["A", "B"]);
  });
});

/* ---------------- pricing regression (D1: lead drives the price) ---------------- */

describe("pricing regression — alternates never reach the engine", () => {
  const ctx = { market: "group" as const, ratesByHotel: {}, stopsByHotel: {} };
  const lead: Stay = { hotelId: "", hotelName: "Wyndham Baku", checkIn: "2026-08-01", nights: 2, manual: { cur: "USD", single: 100, suppl: 20, exb: 30 } };
  it("a stay with alts produces the identical engine input as the same stay without alts", () => {
    const plain = buildQuoteHotels([lead], ctx);
    const withAlts = buildQuoteHotels([{ ...lead, ...( { alts: [{ hotelName: "Hilton" }], orSimilar: true } as object) } as Stay], ctx);
    expect(withAlts.hotels).toEqual(plain.hotels);
    expect(withAlts.nights).toEqual(plain.nights);
    expect(withAlts.warnings).toEqual(plain.warnings); // alternates add no rate warnings
  });
});

/* ---------------- Sales Itinerary formatting (names only) ---------------- */

describe("optionNames / printsOrSimilar / anyOrSimilar", () => {
  it("one hotel", () => {
    const st = { hotelName: "Wyndham Baku" };
    expect(optionNames(st)).toBe("Wyndham Baku");
    expect(printsOrSimilar(st)).toBe(true);
  });
  it("three options joined lead-first", () => {
    const st = { hotelName: "Wyndham Baku", alts: [{ hotelId: "h2", hotelName: "Hilton Baku" }, { hotelName: "Marriott Baku" }] };
    expect(optionNames(st)).toBe("Wyndham Baku / Hilton Baku / Marriott Baku");
  });
  it("orSimilar=false suppresses the suffix for that stay", () => {
    expect(printsOrSimilar({ hotelName: "H", orSimilar: false })).toBe(false);
  });
  it("remark renders only when at least one stay prints 'or similar'", () => {
    expect(anyOrSimilar([{ hotelName: "A", orSimilar: false }, { hotelName: "B", orSimilar: false }])).toBe(false);
    expect(anyOrSimilar([{ hotelName: "A", orSimilar: false }, { hotelName: "B" }])).toBe(true);
    expect(anyOrSimilar([])).toBe(false);
  });
  it("security: outputs are hotel-name strings/booleans only — no finance keys exist", () => {
    const st = { hotelName: "W", alts: [{ hotelName: "H" }] };
    expect(typeof optionNames(st)).toBe("string");
    for (const bad of ["cost", "net", "margin", "profit", "sell"]) {
      expect(optionNames(st).toLowerCase()).not.toContain(bad);
      expect(Object.keys(st.alts[0])).not.toContain(bad);
    }
  });
});

/* ---------------- conversion picks ---------------- */

describe("applyPicksToSnapshot", () => {
  const snapshot = {
    fx: { USD: 1 },
    results: [{ pax: 20, sell: 900 }],
    stays: [
      { hotelId: "h1", hotelName: "Wyndham Baku", nights: 2, alts: [{ hotelId: "h2", hotelName: "Hilton Baku" }, { hotelName: "Typed Palace" }], orSimilar: true },
      { hotelId: "h9", hotelName: "Macara Sheki", nights: 1 },
    ],
    tiers: [{ pax: 20, veh: "bus", pct: 12, pp: 0 }],
  };

  it("no picks → lead everywhere; confirmedHotel marker set; other keys preserved", () => {
    const out = applyPicksToSnapshot(snapshot);
    const stays = out.stays as Record<string, unknown>[];
    expect(stays[0].hotelName).toBe("Wyndham Baku");
    expect(stays[0].confirmedHotel).toBe(true);
    expect(stays[1].hotelName).toBe("Macara Sheki");
    expect(out.fx).toEqual(snapshot.fx);
    expect(out.results).toEqual(snapshot.results);
    expect(out.tiers).toEqual(snapshot.tiers);
  });

  it("picking an alternate swaps identity; former lead retained in alts (full history)", () => {
    const out = applyPicksToSnapshot(snapshot, { 0: 1 });
    const s0 = (out.stays as Record<string, unknown>[])[0];
    expect(s0.hotelId).toBe("h2");
    expect(s0.hotelName).toBe("Hilton Baku");
    expect(s0.alts).toEqual([{ hotelId: "h1", hotelName: "Wyndham Baku" }, { hotelName: "Typed Palace" }]);
    expect(s0.confirmedHotel).toBe(true);
    expect(s0.nights).toBe(2); // frozen quoted terms unchanged (D1)
  });

  it("picking a typed-name alternate gives an off-catalogue identity", () => {
    const out = applyPicksToSnapshot(snapshot, { 0: 2 });
    const s0 = (out.stays as Record<string, unknown>[])[0];
    expect(s0.hotelId).toBe("");
    expect(s0.hotelName).toBe("Typed Palace");
  });

  it("invalid pick indexes are rejected", () => {
    expect(() => applyPicksToSnapshot(snapshot, { 0: 3 })).toThrow(/Invalid hotel pick/);
    expect(() => applyPicksToSnapshot(snapshot, { 1: 1 })).toThrow(/Invalid hotel pick/); // stay 2 has no alts
    expect(() => applyPicksToSnapshot(snapshot, { 0: -1 })).toThrow(/Invalid hotel pick/);
    expect(() => applyPicksToSnapshot(snapshot, { 0: 1.5 })).toThrow(/Invalid hotel pick/);
  });

  it("never mutates the input snapshot (quotation row stays untouched)", () => {
    const frozen = structuredClone(snapshot);
    applyPicksToSnapshot(snapshot, { 0: 2 });
    expect(snapshot).toEqual(frozen);
  });

  it("staysHaveAlts detects alternates; false for old quotes", () => {
    expect(staysHaveAlts(snapshot.stays)).toBe(true);
    expect(staysHaveAlts([{ hotelName: "H" }])).toBe(false);
    expect(staysHaveAlts(undefined)).toBe(false);
  });
});

/* ---------------- E2 — duplicate-option guard (WARN only) ---------------- */

describe("findDuplicateOptions", () => {
  const MSG = (name: string) => `Duplicate hotel option: “${name}” is listed more than once.`;

  it("lead ↔ alternate duplicate by hotelId", () => {
    expect(findDuplicateOptions({ hotelId: "h1", hotelName: "Wyndham Baku", alts: [{ hotelId: "h1", hotelName: "Wyndham Baku" }] }))
      .toEqual([MSG("Wyndham Baku")]);
  });

  it("alternate ↔ alternate duplicate by hotelId", () => {
    expect(findDuplicateOptions({ hotelId: "lead", hotelName: "Lead Hotel", alts: [{ hotelId: "h2", hotelName: "Hilton Baku" }, { hotelId: "h2", hotelName: "Hilton Baku" }] }))
      .toEqual([MSG("Hilton Baku")]);
  });

  it("duplicate by name with trim + case-insensitive normalization (manual names)", () => {
    expect(findDuplicateOptions({ hotelName: "  hilton baku ", alts: [{ hotelName: "HILTON Baku" }] }))
      .toEqual([MSG("hilton baku")]);
  });

  it("both sides with DIFFERENT hotelIds are not duplicates even if names match (frozen pair rule)", () => {
    expect(findDuplicateOptions({ hotelId: "h1", hotelName: "Hilton", alts: [{ hotelId: "h2", hotelName: "Hilton" }] })).toEqual([]);
  });

  it("blank hotelName never participates (fresh blank alternate row is ignored)", () => {
    expect(findDuplicateOptions({ hotelId: "h1", hotelName: "Wyndham", alts: [{ hotelName: "" }, { hotelName: "   " }] })).toEqual([]);
  });

  it("scope is a SINGLE stay only — cross-stay duplicates are the caller's non-issue by design", () => {
    // helper takes one stay; two stays with the same hotel simply produce [] each
    expect(findDuplicateOptions({ hotelId: "h1", hotelName: "Wyndham", alts: [] })).toEqual([]);
  });

  it("no duplicates ⇒ empty array", () => {
    expect(findDuplicateOptions({ hotelId: "h1", hotelName: "A", alts: [{ hotelId: "h2", hotelName: "B" }, { hotelName: "C" }] })).toEqual([]);
  });

  it("multiple distinct duplicates ⇒ stable one-message-per-name output in first-seen order", () => {
    const out = findDuplicateOptions({
      hotelId: "h1", hotelName: "Alpha",
      alts: [{ hotelId: "h1", hotelName: "Alpha" }, { hotelName: "Alpha" }],
    });
    expect(out).toEqual([MSG("Alpha")]); // dedup: one message per duplicated name
    const two = findDuplicateOptions({ hotelName: "Alpha", alts: [{ hotelName: "alpha" }, { hotelName: "Alpha" }] });
    expect(two).toEqual([MSG("Alpha")]);
  });

  it("pin: blank alternate row is dropped by coerceAlts — it can never reach snapshot/doc/conversion", () => {
    expect(coerceAlts([{ hotelName: "" }])).toEqual([]);
    expect(optionNames({ hotelName: "Lead", alts: [{ hotelName: "" } as { hotelName: string }] })).toBe("Lead");
  });
});
