// CORE-2B B1.3 — Server persistence decisions. Exercises the REAL decision seam
// (deriveNewQuoteDuration / deriveVersionDuration) that app/quote/actions.ts calls, using
// the actual B1.1 primitives — not a re-test of B1.1 arithmetic and not a mirror.
import { describe, it, expect } from "vitest";
import { DurationError } from "./duration";
import {
  deriveNewQuoteDuration,
  deriveVersionDuration,
  resolveNewQuoteOrigin,
  normalizeSnapshotDuration,
  programmeDayCountFromSnapshot,
  stayNightsFromSnapshot,
  type QuoteDurationInput,
  type QuoteDurationSourceRow,
} from "./persistDuration";

/** N programme days (the authoritative source of duration). */
const prog = (n: number) => Array.from({ length: n }, (_, i) => ({ title: `Day ${i + 1}`, items: [] as unknown[] }));
/** A single-quote snapshot: programme + hotel stays + pricing-ish fields. */
const snap = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  startDate: "2026-07-10", market: "group",
  stays: [] as unknown[], tiers: [] as unknown[], lines: [] as unknown[],
  ...over,
});

describe("deriveNewQuoteDuration — new quotation", () => {
  it("programme_explicit_conflict_programme_wins_on_modern_save", () => {
    const d = deriveNewQuoteDuration({
      startDate: "2026-07-10", endDate: "2099-01-01", // stored nights + hostile endDate both present
      snapshot: snap({ program: prog(6), tourDuration: { nights: 99, source: "manual" } }),
    });
    expect(d.tourDuration).toEqual({ nights: 5, source: "manual" }); // programme (6→5), NOT 99
    expect(d.endDate).toBe("2026-07-15");                            // arrival + 5, NOT the hostile endDate
  });

  it("server_ignores_hostile_client_end_date", () => {
    const d = deriveNewQuoteDuration({ startDate: "2026-07-10", endDate: "2099-01-01", snapshot: snap({ program: prog(4) }) });
    expect(d.endDate).toBe("2026-07-13");                            // arrival + 3 programme nights
    expect(d.tourDuration).toEqual({ nights: 3, source: "manual" });
  });

  it("server_does_not_trust_client_datesTouched", () => {
    const base = { startDate: "2026-07-10", snapshot: snap({ program: prog(4) }) };
    const withFlag = { ...base, datesTouched: true } as unknown as QuoteDurationInput;
    const withoutFlag = { ...base, datesTouched: false } as unknown as QuoteDurationInput;
    // No such field on the contract; the outcome is driven only by programme + arrival.
    expect(deriveNewQuoteDuration(withFlag)).toEqual(deriveNewQuoteDuration(withoutFlag));
    expect(deriveNewQuoteDuration(withFlag).endDate).toBe("2026-07-13");
  });

  it("one_day_programme_save_rejected", () => {
    const call = () => deriveNewQuoteDuration({ startDate: "2026-07-10", snapshot: snap({ program: prog(1) }) });
    expect(call).toThrow(DurationError);       // 1 day = 0 nights → rejected, no silent clamp
    expect(call).toThrow(/invalid_duration/);  // stable B1.1 code
  });

  it("duration_over_30_allowed", () => {
    const d = deriveNewQuoteDuration({ startDate: "2026-07-10", snapshot: snap({ program: prog(32) }) });
    expect(d.tourDuration).toEqual({ nights: 31, source: "manual" }); // no cap
    expect(d.endDate).toBe("2026-08-10");
    expect(d.notices.map((n) => n.code)).toContain("long_duration");  // warns, does not reject
  });

  it("new_manual_provenance defaults to manual; templateId → template", () => {
    expect(deriveNewQuoteDuration({ startDate: "2026-07-10", snapshot: snap({ program: prog(3) }) }).tourDuration)
      .toEqual({ nights: 2, source: "manual" });
    expect(deriveNewQuoteDuration({ startDate: "2026-07-10", templateId: "tpl-1", snapshot: snap({ program: prog(3) }) }).tourDuration)
      .toEqual({ nights: 2, source: "template" });
  });

  it("multi_country_no_programme_no_startDate stays backward-compatible (passthrough)", () => {
    // MultiQuoteClient sends { multi:true, … } with no program / startDate / endDate.
    const d = deriveNewQuoteDuration({ snapshot: { multi: true, segments: [], results: [] } });
    expect(d).toEqual({ startDate: null, endDate: null, tourDuration: null, notices: [] });
  });
});

describe("deriveVersionDuration — legacy source", () => {
  const legacySrc = (): QuoteDurationSourceRow =>
    ({ start_date: "2026-03-01", end_date: "2026-03-10", snapshot: snap({ program: prog(5) }) }); // span 9 ≠ programme 4

  it("legacy_untouched_preserves_dates_exactly", () => {
    const d = deriveVersionDuration({ startDate: "2026-03-01", endDate: "2099-01-01", snapshot: snap({ program: prog(5) }) }, legacySrc());
    expect(d.startDate).toBe("2026-03-01");
    expect(d.endDate).toBe("2026-03-10");                          // preserved; hostile endDate ignored
    expect(d.tourDuration).toEqual({ nights: 9, source: "legacy" }); // stored span
  });

  it("legacy_hotel_only_edit_preserves_dates_exactly", () => {
    const src: QuoteDurationSourceRow = { start_date: "2026-03-01", end_date: "2026-03-10", snapshot: snap({ program: prog(5), stays: [{ nights: 3 }] }) };
    const d = deriveVersionDuration({ startDate: "2026-03-01", snapshot: snap({ program: prog(5), stays: [{ nights: 5 }, { nights: 2 }] }) }, src);
    expect(d.startDate).toBe("2026-03-01");
    expect(d.endDate).toBe("2026-03-10");                          // hotel change must NOT move departure
    expect(d.tourDuration?.source).toBe("legacy");
  });

  it("legacy_programme_edit_normalizes_departure", () => {
    const d = deriveVersionDuration({ startDate: "2026-03-01", snapshot: snap({ program: prog(7) }) }, legacySrc()); // 7→6 nights
    expect(d.endDate).toBe("2026-03-07");                          // arrival + 6
    expect(d.tourDuration).toEqual({ nights: 6, source: "manual" }); // legacy → manual
  });

  it("legacy_arrival_edit_normalizes_departure", () => {
    const d = deriveVersionDuration({ startDate: "2026-03-05", snapshot: snap({ program: prog(5) }) }, legacySrc()); // programme 4 nights
    expect(d.startDate).toBe("2026-03-05");
    expect(d.endDate).toBe("2026-03-09");                          // new arrival + 4
    expect(d.tourDuration).toEqual({ nights: 4, source: "manual" });
  });

  it("legacy_programme_date_mismatch_warns_without_rewrite", () => {
    const untouched = deriveVersionDuration({ startDate: "2026-03-01", snapshot: snap({ program: prog(5) }) }, legacySrc());
    expect(untouched.endDate).toBe("2026-03-10");                  // preserved, NOT rewritten to +4
    expect(untouched.tourDuration).toEqual({ nights: 9, source: "legacy" });
    expect(untouched.notices.map((n) => n.code)).toContain("programme_days_mismatch"); // warned
    const edited = deriveVersionDuration({ startDate: "2026-03-01", snapshot: snap({ program: prog(6) }) }, legacySrc());
    expect(edited.endDate).toBe("2026-03-06");                     // only an edit normalizes (arrival + 5)
    expect(edited.tourDuration).toEqual({ nights: 5, source: "manual" });
  });

  it("legacy_sourced_version_still_preserves_on_repeat_hotel_only_edit", () => {
    // A version already stamped {source:"legacy"} must STILL preserve on a further hotel-only edit.
    const src: QuoteDurationSourceRow = { start_date: "2026-03-01", end_date: "2026-03-10", snapshot: snap({ program: prog(5), tourDuration: { nights: 9, source: "legacy" } }) };
    const d = deriveVersionDuration({ startDate: "2026-03-01", snapshot: snap({ program: prog(5), stays: [{ nights: 1 }] }) }, src);
    expect(d.endDate).toBe("2026-03-10");                          // not rewritten to +4
    expect(d.tourDuration).toEqual({ nights: 9, source: "legacy" });
  });
});

describe("deriveVersionDuration — modern source (explicit tourDuration)", () => {
  const modernSrc = (source: "manual" | "template" | "constructor", nights = 4): QuoteDurationSourceRow =>
    ({ start_date: "2026-03-01", end_date: "2026-03-05", snapshot: snap({ program: prog(5), tourDuration: { nights, source } }) });

  it("hotel_night_change_does_not_move_departure (modern, programme unchanged)", () => {
    const d = deriveVersionDuration(
      { startDate: "2026-03-01", snapshot: snap({ program: prog(5), stays: [{ nights: 9 }] }) },
      modernSrc("manual"),
    );
    expect(d.endDate).toBe("2026-03-05");                 // programme unchanged → departure unmoved
    expect(d.tourDuration).toEqual({ nights: 4, source: "manual" });
  });

  it("modern_source_programme_wins_over_stored_nights", () => {
    const d = deriveVersionDuration(
      { startDate: "2026-03-01", snapshot: snap({ program: prog(8) }) },
      modernSrc("manual", 99),
    );
    expect(d.tourDuration).toEqual({ nights: 7, source: "manual" }); // programme 8 → 7, NOT 99
    expect(d.endDate).toBe("2026-03-08");
  });

  it("modern_template_provenance_retained_on_edit", () => {
    const d = deriveVersionDuration({ startDate: "2026-03-01", snapshot: snap({ program: prog(8) }) }, modernSrc("template"));
    expect(d.tourDuration).toEqual({ nights: 7, source: "template" }); // programme sets nights; provenance kept
  });

  it("modern_constructor_provenance_retained_on_edit", () => {
    const d = deriveVersionDuration({ startDate: "2026-03-05", snapshot: snap({ program: prog(5) }) }, modernSrc("constructor"));
    expect(d.tourDuration?.source).toBe("constructor");
  });

  it("one_day_programme_version_save_rejected", () => {
    const call = () => deriveVersionDuration({ startDate: "2026-03-01", snapshot: snap({ program: prog(1) }) }, modernSrc("manual"));
    expect(call).toThrow(DurationError);
    expect(call).toThrow(/invalid_duration/);
  });

  it("source_row_is_not_mutated", () => {
    const srcSnap = snap({ program: prog(5), tourDuration: { nights: 4, source: "manual" } });
    const src: QuoteDurationSourceRow = Object.freeze({ start_date: "2026-03-01", end_date: "2026-03-05", snapshot: srcSnap });
    expect(() => deriveVersionDuration({ startDate: "2026-03-02", snapshot: snap({ program: prog(7) }) }, src)).not.toThrow();
    expect((srcSnap as Record<string, unknown>).tourDuration).toEqual({ nights: 4, source: "manual" }); // src untouched
  });
});

describe("persisted fields — exact values saveQuotation/saveQuotationVersion insert", () => {
  // actions.ts composes deriveNewQuoteDuration/deriveVersionDuration with normalizeSnapshotDuration
  // and inserts { start_date, end_date, snapshot }; the snapshot is then wrapped by withQuoteNumber
  // (which only adds quoteNumber). These assert that composed persisted shape directly.
  const persistNew = (input: QuoteDurationInput) => {
    const d = deriveNewQuoteDuration(input);
    return { start_date: d.startDate, end_date: d.endDate, snapshot: normalizeSnapshotDuration(input.snapshot, d.tourDuration) };
  };
  const persistVersion = (input: QuoteDurationInput, src: QuoteDurationSourceRow) => {
    const d = deriveVersionDuration(input, src);
    return { start_date: d.startDate, end_date: d.endDate, snapshot: normalizeSnapshotDuration(input.snapshot, d.tourDuration) };
  };

  it("saveQuotation persists server-derived dates + canonical tourDuration; hostile endDate excluded", () => {
    const results = [{ pax: 10, sell: 1234.5 }];
    const stays = [{ hotelName: "Hotel A", nights: 3 }];
    const row = persistNew({ startDate: "2026-07-10", endDate: "2099-01-01", snapshot: snap({ program: prog(4), results, stays }) });
    expect(row.start_date).toBe("2026-07-10");
    expect(row.end_date).toBe("2026-07-13");              // arrival + 3; hostile endDate never reaches the row
    expect(row.snapshot.tourDuration).toEqual({ nights: 3, source: "manual" });
    expect(row.snapshot.results).toEqual(results);        // pricing fields untouched
    expect(row.snapshot.stays).toEqual(stays);
  });

  it("legacy hotel-only version persists preserved source dates + legacy tourDuration", () => {
    const src: QuoteDurationSourceRow = { start_date: "2026-03-01", end_date: "2026-03-10", snapshot: snap({ program: prog(5), stays: [{ nights: 3 }] }) };
    const row = persistVersion({ startDate: "2026-03-01", endDate: "2099-01-01", snapshot: snap({ program: prog(5), stays: [{ nights: 5 }] }) }, src);
    expect(row.start_date).toBe("2026-03-01");
    expect(row.end_date).toBe("2026-03-10");              // preserved exactly
    expect(row.snapshot.tourDuration).toEqual({ nights: 9, source: "legacy" });
  });

  it("modern version persists programme-derived dates", () => {
    const src: QuoteDurationSourceRow = { start_date: "2026-03-01", end_date: "2026-03-05", snapshot: snap({ program: prog(5), tourDuration: { nights: 4, source: "manual" } }) };
    const row = persistVersion({ startDate: "2026-03-01", snapshot: snap({ program: prog(8) }) }, src);
    expect(row.end_date).toBe("2026-03-08");              // arrival + 7
    expect(row.snapshot.tourDuration).toEqual({ nights: 7, source: "manual" });
  });

  it("multi/no-programme caller persists null dates and no tourDuration (unchanged)", () => {
    const row = persistNew({ snapshot: { multi: true, segments: [], results: [{ pax: 10 }] } });
    expect(row.start_date).toBeNull();
    expect(row.end_date).toBeNull();
    expect(row.snapshot.tourDuration).toBeUndefined();
    expect(row.snapshot.multi).toBe(true);               // rest of snapshot preserved
  });
});

describe("pricing + snapshot-key integrity", () => {
  it("pricing_results_unchanged — stamping duration never mutates pricing fields or input", () => {
    const results = [{ pax: 10, sell: 1234.5 }];
    const stays = [{ hotelName: "Hotel A", nights: 3 }];
    const lines = [{ name: "Guide", price: 100 }];
    const original = snap({ program: prog(4), results, stays, lines });
    const out = normalizeSnapshotDuration(original, { nights: 3, source: "manual" });
    expect(out.results).toEqual(results);
    expect(out.stays).toEqual(stays);          // authoritative duration never replaces hotel stay nights
    expect(out.lines).toEqual(lines);
    expect(out.tourDuration).toEqual({ nights: 3, source: "manual" });
    expect((original as Record<string, unknown>).tourDuration).toBeUndefined(); // input not mutated
    expect(out).not.toBe(original);
  });

  it("programmeDayCountFromSnapshot / stayNightsFromSnapshot read the real snapshot keys", () => {
    expect(programmeDayCountFromSnapshot(snap({ program: prog(4) }))).toBe(4);
    expect(programmeDayCountFromSnapshot({ multi: true })).toBe(0);
    expect(stayNightsFromSnapshot(snap({ stays: [{ nights: 2 }, { nights: 3 }] }))).toBe(5);
    expect(stayNightsFromSnapshot({ multi: true })).toBe(0);
  });
});

describe("CORE-2B B2 — Constructor origin (new-quote provenance)", () => {
  const progSnap = (n: number, over: Record<string, unknown> = {}) => snap({ program: prog(n), ...over });

  it("verified constructor origin stamps source:'constructor', programme-derived dates", () => {
    const d = deriveNewQuoteDuration({ startDate: "2026-07-10", origin: "constructor", snapshot: progSnap(5) });
    expect(d.tourDuration).toEqual({ nights: 4, source: "constructor" });
    expect(d.endDate).toBe("2026-07-14"); // arrival + 4, never a Constructor date
  });

  it("constructor origin wins over a client-injected snapshot tourDuration and templateId", () => {
    const d = deriveNewQuoteDuration({
      startDate: "2026-07-10", origin: "constructor", templateId: "tpl-1",
      snapshot: progSnap(5, { tourDuration: { nights: 99, source: "template" } }),
    });
    expect(d.tourDuration).toEqual({ nights: 4, source: "constructor" }); // not template, not 99
  });

  it("resolveNewQuoteOrigin: verified constructor forces origin=constructor + templateId=null", () => {
    expect(resolveNewQuoteOrigin({ constructorVerified: true, templateId: "tpl-1" }))
      .toEqual({ origin: "constructor", templateId: null });
  });

  it("resolveNewQuoteOrigin: unverified constructor falls back to template, else manual", () => {
    expect(resolveNewQuoteOrigin({ constructorVerified: false, templateId: "tpl-1" }))
      .toEqual({ origin: undefined, templateId: "tpl-1" });
    expect(resolveNewQuoteOrigin({ constructorVerified: false }))
      .toEqual({ origin: undefined, templateId: null });
  });

  it("without origin, template/manual provenance is unchanged", () => {
    expect(deriveNewQuoteDuration({ startDate: "2026-07-10", templateId: "t", snapshot: progSnap(3) }).tourDuration)
      .toEqual({ nights: 2, source: "template" });
    expect(deriveNewQuoteDuration({ startDate: "2026-07-10", snapshot: progSnap(3) }).tourDuration)
      .toEqual({ nights: 2, source: "manual" });
  });

  it("a constructor-origin version edit retains constructor via modern-edit", () => {
    const src: QuoteDurationSourceRow = {
      start_date: "2026-03-01", end_date: "2026-03-05",
      snapshot: snap({ program: prog(5), tourDuration: { nights: 4, source: "constructor" } }),
    };
    const d = deriveVersionDuration({ startDate: "2026-03-01", snapshot: snap({ program: prog(8) }) }, src);
    expect(d.tourDuration).toEqual({ nights: 7, source: "constructor" }); // programme sets nights; provenance kept
  });
});
