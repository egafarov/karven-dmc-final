// P2-CORE-1 — reservation truth contract tests (mirror of migration 0061 + owner rules).
import { describe, it, expect } from "vitest";
import {
  ROOM_MIX_KEYS, ROOMING_STATUSES, SALES_STAGES, SALES_STAGE_LABEL,
  emptyRoomMix, coerceRoomMix, roomMixTotal, isRoomingStatus, isSalesStage,
  durationNights, durationLabel, tierOptionsFromSnapshot, buildTruthOnConvert,
  paxDisplay, PAX_NOT_SELECTED, appendBlockLog, coerceBlockLog, BLOCK_LOG_MAX,
  validateTruthPatch, nonNegIntOrNull,
} from "./truth";
import { RESERVATION_STATUSES } from "../quote/status";

const SNAP = {
  results: [{ pax: 40 }, { pax: 35 }, { pax: 30 }, { pax: 10, label: "Sprinter" }, { pax: 10, label: "Midi-bus" }],
  leaders: [{ name: "TL" }],
};

describe("CORE-1 — room mix", () => {
  it("keys are exactly the owner-approved categories (TRPL separate from DBL+EXB)", () => {
    expect([...ROOM_MIX_KEYS]).toEqual(["SNGL", "DBL", "TWN", "DBL_EXB", "TRPL", "Other"]);
  });
  it("emptyRoomMix is all zeros; coerce tolerates junk and fills missing keys", () => {
    expect(roomMixTotal(emptyRoomMix())).toBe(0);
    expect(coerceRoomMix(undefined)).toEqual(emptyRoomMix());
    expect(coerceRoomMix({ TWN: 20, junk: 5 })).toEqual({ ...emptyRoomMix(), TWN: 20 });
  });
  it("rejects negative / fractional counts", () => {
    expect(() => coerceRoomMix({ DBL: -1 })).toThrow();
    expect(() => coerceRoomMix({ TRPL: 1.5 })).toThrow();
  });
});

describe("CORE-1 — enums", () => {
  it("rooming statuses match migration CHECK", () => {
    expect([...ROOMING_STATUSES]).toEqual(["not_received", "partial", "received", "sent_to_hotel"]);
    expect(isRoomingStatus("received")).toBe(true);
    expect(isRoomingStatus("done")).toBe(false);
  });
  it("sales stages match migration CHECK and owner labels", () => {
    expect([...SALES_STAGES]).toEqual([
      "quote_sent", "partner_interested", "rooms_held_on_sale", "adjusting", "rooming_received", "sales_closed",
    ]);
    expect(SALES_STAGE_LABEL.rooms_held_on_sale).toBe("Rooms held / on sale");
    expect(isSalesStage("adjusting")).toBe(true);
    expect(isSalesStage("won")).toBe(false);
  });
  it("existing reservation status machine is untouched by CORE-1 (0074 later added 'draft' additively)", () => {
    expect([...RESERVATION_STATUSES]).toEqual(["draft", "option", "confirmed", "in_operation", "completed", "cancelled", "archived"]);
  });
});

describe("CORE-1 — DURATION is nights, not days", () => {
  it("17→20 Jul = 3 nights (the owner's Day-01 example)", () => {
    expect(durationNights("2026-07-17", "2026-07-20")).toBe(3);
    expect(durationLabel("2026-07-17", "2026-07-20")).toBe("3 nights");
  });
  it("17→21 Jul = 4 nights; same-day = 0 nights; 1 night singular", () => {
    expect(durationNights("2026-07-17", "2026-07-21")).toBe(4);
    expect(durationNights("2026-07-17", "2026-07-17")).toBe(0);
    expect(durationLabel("2026-07-17", "2026-07-18")).toBe("1 night");
  });
  it("missing or inverted dates → null / — (never presents days as nights)", () => {
    expect(durationNights("2026-07-17", null)).toBeNull();
    expect(durationNights(null, "2026-07-20")).toBeNull();
    expect(durationNights("2026-07-20", "2026-07-17")).toBeNull();
    expect(durationLabel("2026-07-20", null)).toBe("—");
  });
});

describe("CORE-1 — tier options & conversion (never auto-select)", () => {
  it("lists tiers in snapshot order with FOC and optional labels", () => {
    const opts = tierOptionsFromSnapshot(SNAP);
    expect(opts).toHaveLength(5);
    expect(opts[0]).toEqual({ index: 0, pax: 40, foc: 1, label: "40+1 FOC" });
    expect(opts[3].label).toBe("10+1 FOC · Sprinter");
    expect(opts[4].label).toBe("10+1 FOC · Midi-bus");
  });
  it("conversion WITHOUT a tier selects NOTHING (all null — no silent first tier)", () => {
    const t = buildTruthOnConvert(SNAP, null);
    expect(t.selected_tier_label).toBeNull();
    expect(t.selected_tier_pax).toBeNull();
    expect(t.expected_pax).toBeNull();
    const u = buildTruthOnConvert(SNAP, undefined);
    expect(u.selected_tier_label).toBeNull();
  });
  it("conversion WITH a tier populates selected + defaults expected (editable later)", () => {
    const t = buildTruthOnConvert(SNAP, 1);
    expect(t.selected_tier_label).toBe("35+1 FOC");
    expect(t.selected_tier_pax).toBe(35);
    expect(t.selected_tier_foc).toBe(1);
    expect(t.expected_pax).toBe(35);
    expect(t.expected_foc).toBe(1);
  });
  it("invalid tier index is rejected server-side", () => {
    expect(() => buildTruthOnConvert(SNAP, 99)).toThrow();
    expect(() => buildTruthOnConvert({}, 0)).toThrow();
  });
});

describe("CORE-1 — pax display fallback: actual → expected → tier → placeholder", () => {
  it("actual wins over everything", () => {
    const d = paxDisplay({ actualPax: 33, actualFoc: 1, expectedPax: 35, selectedTierLabel: "40+1 FOC" });
    expect(d).toEqual({ label: "33+1 FOC", source: "actual" });
  });
  it("expected is clearly marked", () => {
    const d = paxDisplay({ expectedPax: 35, expectedFoc: 1, selectedTierLabel: "40+1 FOC" });
    expect(d.source).toBe("expected");
    expect(d.label).toBe("35+1 FOC (expected)");
  });
  it("selected tier is only a quoted reference", () => {
    const d = paxDisplay({ selectedTierLabel: "40+1 FOC" });
    expect(d).toEqual({ label: "40+1 FOC (quoted)", source: "tier" });
  });
  it("nothing set → visible placeholder, NEVER a guessed tier", () => {
    expect(paxDisplay({})).toEqual({ label: PAX_NOT_SELECTED, source: "none" });
  });
  it("names counter appends only for numeric pax sources", () => {
    expect(paxDisplay({ actualPax: 33, actualFoc: 1 }, 8).label).toBe("33+1 FOC · names 8/33");
    expect(paxDisplay({ expectedPax: 35 }, 8).label).toBe("35 (expected) · names 8/35");
    expect(paxDisplay({ selectedTierLabel: "40+1 FOC" }, 8).label).toBe("40+1 FOC (quoted)");
  });
});

describe("CORE-1 — block log (append-only, capped)", () => {
  it("appends with timestamp/author and never rewrites existing entries", () => {
    const l1 = appendBlockLog([], "held 20 TWN", "master", "2026-07-09T10:00:00Z");
    const l2 = appendBlockLog(l1, "partner asked +5", "master", "2026-07-10T09:00:00Z");
    expect(l2).toHaveLength(2);
    expect(l2[0].note).toBe("held 20 TWN");
    expect(l2[1].note).toBe("partner asked +5");
  });
  it("empty note is a no-op; junk log coerces to []", () => {
    expect(appendBlockLog([], "   ", "x", "2026-07-09")).toEqual([]);
    expect(coerceBlockLog("junk")).toEqual([]);
  });
  it(`caps at ${BLOCK_LOG_MAX} keeping the newest`, () => {
    let log: unknown = [];
    for (let i = 0; i < BLOCK_LOG_MAX + 5; i++) log = appendBlockLog(log, `n${i}`, "u", "2026-07-09");
    const arr = coerceBlockLog(log);
    expect(arr).toHaveLength(BLOCK_LOG_MAX);
    expect(arr[arr.length - 1].note).toBe(`n${BLOCK_LOG_MAX + 4}`);
  });
});

describe("CORE-1 — patch validation", () => {
  it("accepts a full valid patch and normalizes text", () => {
    const p = validateTruthPatch({
      expected_pax: "35", expected_foc: 1, expected_pax_note: "  partner aims 35 ",
      rooming_status: "partial", sales_stage: "adjusting",
      room_mix: { TWN: 20 }, held_rooms_summary: "20 TWN · Hilton Baku",
      actual_pax: null, end_date: "2026-07-21",
    });
    expect(p.expected_pax).toBe(35);
    expect(p.expected_pax_note).toBe("partner aims 35");
    expect(p.room_mix).toEqual({ ...emptyRoomMix(), TWN: 20 });
    expect(p.end_date).toBe("2026-07-21");
  });
  it("rejects negatives, bad enums and bad dates", () => {
    expect(() => validateTruthPatch({ expected_pax: -3 })).toThrow();
    expect(() => nonNegIntOrNull(2.5, "x")).toThrow();
    expect(() => validateTruthPatch({ rooming_status: "later" })).toThrow();
    expect(() => validateTruthPatch({ sales_stage: "won" })).toThrow();
    expect(() => validateTruthPatch({ end_date: "21/07/2026" })).toThrow();
  });
  it("unknown keys are dropped (no accidental column writes)", () => {
    const p = validateTruthPatch({ status: "completed", snapshot: {}, expected_pax: 10 } as Record<string, unknown>);
    expect(p).toEqual({ expected_pax: 10 });
  });
});
