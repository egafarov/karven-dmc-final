// P2-CORE-2C B2 — pure persistence-normalizer tests.
import { describe, it, expect } from "vitest";
import { normalizePlanItemForPersistence, PLAN_ITEM_TYPES, type PlanItemInputLike } from "./programmeItemPersistence";

const ok = (input: PlanItemInputLike) => {
  const r = normalizePlanItemForPersistence(input);
  if (!r.ok) throw new Error(`expected ok, got failure: ${r.reason}`);
  return r.row;
};
const fail = (input: PlanItemInputLike): string | null => {
  const r = normalizePlanItemForPersistence(input);
  return r.ok ? null : r.reason;
};
const note = (over: Partial<PlanItemInputLike> = {}): PlanItemInputLike =>
  ({ dayNo: 1, sourceKind: "custom", type: "note", sourceId: null, fee: 0, title: "Free time", ...over });
const meal = (over: Partial<PlanItemInputLike> = {}): PlanItemInputLike =>
  ({ dayNo: 1, sourceKind: "custom", type: "meal", sourceId: null, fee: 0, title: "Local dinner", ...over });

describe("programmeItemPersistence — programme note allowlist & normalization", () => {
  it("valid custom + note + null source + zero fee persists as note", () => {
    const r = ok(note());
    expect(r.type).toBe("note");
    expect(r.source_kind).toBe("custom");
    expect(r.source_id).toBeNull();
    expect(r.fee).toBe(0);
  });
  it("'note' is in the server allowlist and never becomes 'activity'", () => {
    expect(PLAN_ITEM_TYPES).toContain("note");
    expect(ok(note()).type).toBe("note");
    expect(ok(note({ title: "  Overnight  in   Baku " })).type).toBe("note");
  });
  it("note title uses B1 normalization (collapse + trim)", () => {
    expect(ok(note({ title: "  Free   time  " })).title).toBe("Free time");
  });
  it("whitespace-only note title fails", () => {
    expect(fail(note({ title: "   " }))).toBe("invalid_programme_note_title");
  });
  it("over-limit note title fails", () => {
    expect(fail(note({ title: "a".repeat(161) }))).toBe("invalid_programme_note_title");
  });
  it("note with a landmark/restaurant source kind fails (never reinterpreted as activity)", () => {
    expect(fail(note({ sourceKind: "landmark" }))).toBe("note_requires_custom_source_kind");
    expect(fail(note({ sourceKind: "restaurant" }))).toBe("note_requires_custom_source_kind");
  });
  it("note with a non-null source id fails", () => {
    expect(fail(note({ sourceId: "11111111-1111-1111-1111-111111111111" }))).toBe("programme_note_must_have_null_source");
  });
  it("note with a non-zero fee fails", () => {
    expect(fail(note({ fee: 5 }))).toBe("programme_note_must_be_zero_fee");
  });
  it("final note payload currency is USD (even if a currency was supplied)", () => {
    expect(ok(note()).currency).toBe("USD");
    expect(ok(note({ currency: "EUR" })).currency).toBe("USD");
  });
  it("does not mutate the input", () => {
    const input = note({ title: "  Free  time " });
    const before = JSON.stringify(input);
    normalizePlanItemForPersistence(input);
    expect(JSON.stringify(input)).toBe(before);
  });
});

describe("programmeItemPersistence — typical meal", () => {
  it("valid custom + meal + null source + zero fee persists as a typical meal", () => {
    const r = ok(meal());
    expect(r.type).toBe("meal");
    expect(r.source_kind).toBe("custom");
    expect(r.source_id).toBeNull();
    expect(r.fee).toBe(0);
    expect(r.currency).toBe("USD");
  });
  it("typical-meal title uses B1 normalization", () => {
    expect(ok(meal({ title: "  Local   dinner " })).title).toBe("Local dinner");
  });
  it("custom meal with a non-null source id fails", () => {
    expect(fail(meal({ sourceId: "22222222-2222-2222-2222-222222222222" }))).toBe("typical_meal_must_have_null_source");
  });
  it("custom meal with a non-zero fee fails", () => {
    expect(fail(meal({ fee: 10 }))).toBe("typical_meal_must_be_zero_fee");
  });
  it("does not mutate the input", () => {
    const input = meal({ title: "  Gala  dinner " });
    const before = JSON.stringify(input);
    normalizePlanItemForPersistence(input);
    expect(JSON.stringify(input)).toBe(before);
  });
});

describe("programmeItemPersistence — existing service compatibility", () => {
  it("a real restaurant meal stays a restaurant row and is NOT zero-priced", () => {
    const r = ok({ dayNo: 2, sourceKind: "restaurant", sourceId: "rest-uuid", title: "Nizami Restaurant", type: "meal", fee: 45, currency: "EUR" });
    expect(r.source_kind).toBe("restaurant");
    expect(r.type).toBe("meal");
    expect(r.source_id).toBe("rest-uuid");
    expect(r.fee).toBe(45);          // not zeroed
    expect(r.currency).toBe("EUR");  // not forced to USD
  });
  it("landmark rows keep their mapping", () => {
    const r = ok({ dayNo: 1, sourceKind: "landmark", sourceId: "lm-uuid", title: "Maiden Tower", type: "museum", fee: 12, currency: "USD" });
    expect(r.source_kind).toBe("landmark");
    expect(r.type).toBe("museum");
    expect(r.source_id).toBe("lm-uuid");
    expect(r.fee).toBe(12);
  });
  it("transfer rows keep their mapping (custom + transfer stays service)", () => {
    const r = ok({ dayNo: 1, sourceKind: "custom", sourceId: null, title: "Airport transfer", type: "transfer", fee: 0 });
    expect(r.source_kind).toBe("custom");
    expect(r.type).toBe("transfer");
    expect(r.source_id).toBeNull();
  });
  it("legacy custom activity stays activity (service)", () => {
    const r = ok({ dayNo: 1, sourceKind: "custom", title: "Walking tour", type: "activity", fee: 0 });
    expect(r.type).toBe("activity");
    expect(r.source_kind).toBe("custom");
  });
  it("custom museum stays museum (service)", () => {
    expect(ok({ dayNo: 1, sourceKind: "custom", title: "Museum visit", type: "museum" }).type).toBe("museum");
  });
  it("unknown type falls back to activity (existing rule); note is recognized", () => {
    expect(ok({ dayNo: 1, sourceKind: "custom", title: "x", type: "mystery" }).type).toBe("activity");
    expect(ok({ dayNo: 1, sourceKind: "custom", title: "x", type: "note", sourceId: null, fee: 0 }).type).toBe("note");
  });
  it("unknown source kind falls back to custom (existing rule)", () => {
    expect(ok({ dayNo: 1, sourceKind: "weird", title: "x", type: "activity" }).source_kind).toBe("custom");
  });
});

describe("programmeItemPersistence — full payload preservation", () => {
  it("preserves day_no, start_min, duration, city, closed_days, and the generic note field", () => {
    const r = ok({ dayNo: 3, sourceKind: "landmark", sourceId: "u", title: "Gobustan", type: "activity",
      startMin: 600, durationMin: 120, city: "Baku", closedDays: [1, 2], note: "Bring water", fee: 8, currency: "USD" });
    expect(r.day_no).toBe(3);
    expect(r.start_min).toBe(600);
    expect(r.duration_min).toBe(120);
    expect(r.city).toBe("Baku");
    expect(r.closed_days).toEqual([1, 2]);
    expect(r.note).toBe("Bring water");
  });
  it("a programme note may still carry a generic note/description column value", () => {
    const r = ok(note({ note: "meet at lobby" }));
    expect(r.type).toBe("note");
    expect(r.note).toBe("meet at lobby");
  });
  it("introduces no date / hotel / quotation / tenant fields (exact row key set incl. 0072 provenance)", () => {
    expect(Object.keys(ok(meal())).sort()).toEqual(
      ["auto_hash", "city", "closed_days", "currency", "day_no", "duration_min", "fee", "note", "origin", "source_id", "source_kind", "start_min", "title", "type"],
    );
  });
});

describe("programmeItemPersistence — provenance origin/auto_hash (migration 0072)", () => {
  it("defaults to origin='manual' with no auto_hash when unspecified (notes and service rows)", () => {
    expect(ok(note())).toMatchObject({ origin: "manual", auto_hash: null });
    expect(ok({ dayNo: 1, sourceKind: "landmark", sourceId: "lm", title: "Maiden Tower", type: "museum", fee: 5 }))
      .toMatchObject({ origin: "manual", auto_hash: null });
  });
  it("carries origin='auto' + auto_hash through for a system-derived note", () => {
    const r = ok(note({ origin: "auto", autoHash: "abc123" }));
    expect(r.origin).toBe("auto");
    expect(r.auto_hash).toBe("abc123");
  });
  it("an unknown origin falls back to 'manual' (allowlist)", () => {
    expect(ok(note({ origin: "weird", autoHash: "x" })).origin).toBe("manual");
  });
  it("origin='auto' is only honored on a custom note — a service row is coerced back to 'manual'", () => {
    const r = ok({ dayNo: 1, sourceKind: "landmark", sourceId: "lm", title: "Maiden Tower", type: "museum", fee: 5, origin: "auto", autoHash: "deadbeef" });
    expect(r.origin).toBe("manual");
    expect(r.auto_hash).toBeNull();
  });
  it("a 'manual' row never keeps an auto_hash even if one is supplied", () => {
    expect(ok(note({ origin: "manual", autoHash: "should-drop" })).auto_hash).toBeNull();
  });
  it("auto_hash is trimmed→null when blank and capped at 64 chars", () => {
    expect(ok(note({ origin: "auto", autoHash: "   " })).auto_hash).toBeNull();
    expect(ok(note({ origin: "auto", autoHash: "a".repeat(80) })).auto_hash?.length).toBe(64);
  });
});

describe("programmeItemPersistence — action integration (used verbatim by savePlanItems)", () => {
  // NOTE: constructor/actions.ts has no injectable Supabase seam (the client comes from actionContext()),
  // and B2 must not refactor to mock it. savePlanItems builds each insert row as
  // `{ tenant_id, plan_id, ...normalizePlanItemForPersistence(item).row }` and THROWS on a {ok:false}
  // result before calling insert — so these normalizer assertions are the exact insert payload / gate.
  it("savePlanItems sends type='note' to the insert layer", () => {
    expect(ok(note()).type).toBe("note");
  });
  it("an invalid note fails, so savePlanItems throws before insert", () => {
    expect(normalizePlanItemForPersistence(note({ fee: 3 })).ok).toBe(false);
    expect(normalizePlanItemForPersistence(note({ sourceKind: "restaurant" })).ok).toBe(false);
  });
  it("a typical meal sends source_id=null and fee=0", () => {
    const r = ok(meal());
    expect(r.source_id).toBeNull();
    expect(r.fee).toBe(0);
  });
  it("a restaurant row is unchanged in the insert payload", () => {
    const r = ok({ dayNo: 1, sourceKind: "restaurant", sourceId: "r1", title: "R", type: "meal", fee: 30, currency: "USD" });
    expect(r).toMatchObject({ source_kind: "restaurant", type: "meal", source_id: "r1", fee: 30 });
  });
});
