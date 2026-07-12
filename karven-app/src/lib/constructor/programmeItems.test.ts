// P2-CORE-2C B1 — programme content foundation tests (pure).
import { describe, it, expect } from "vitest";
import {
  MEAL_PRESETS, NOTE_PRESETS, listMealPresets, listNotePresets, getMealPreset, getNotePreset,
  normalizeProgrammeText, resolveCityTemplate, PROGRAMME_ITEM_TEXT_MAX,
  makeTypicalMeal, makeTypicalMealFromPreset, makeProgrammeNote, makeProgrammeNoteFromPreset,
  toPersistedFields, classifyPersistedRow, isServiceRow, isTypicalMealRow, isProgrammeNoteRow,
} from "./programmeItems";

describe("programmeItems — presets", () => {
  it("meal preset IDs are unique and non-empty (10 presets)", () => {
    const ids = MEAL_PRESETS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBe(10);
    expect(ids.every((id) => id.length > 0)).toBe(true);
  });
  it("note preset IDs are unique (6 presets)", () => {
    const ids = NOTE_PRESETS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBe(6);
  });
  it("labels/templates are non-empty", () => {
    expect(MEAL_PRESETS.every((p) => p.label.trim().length > 0)).toBe(true);
    expect(NOTE_PRESETS.every((p) => p.label.trim().length > 0)).toBe(true);
  });
  it("preset collections are immutable to callers", () => {
    expect(Object.isFrozen(MEAL_PRESETS)).toBe(true);
    expect(Object.isFrozen(NOTE_PRESETS)).toBe(true);
    expect(Object.isFrozen(MEAL_PRESETS[0])).toBe(true);
    expect(() => (MEAL_PRESETS as unknown as { push: (x: unknown) => void }).push({})).toThrow();
    expect(() => { (MEAL_PRESETS[0] as unknown as { label: string }).label = "x"; }).toThrow();
    expect(MEAL_PRESETS[0].label).toBe("Breakfast");
  });
  it("known presets resolve; unknown presets are rejected", () => {
    expect(getMealPreset("local_dinner").label).toBe("Local dinner");
    expect(getNotePreset("free_time").label).toBe("Free time");
    expect(() => getMealPreset("nope")).toThrow();
    expect(() => getNotePreset("nope")).toThrow();
    expect(() => getMealPreset(undefined)).toThrow();
  });
  it("list accessors expose the frozen canonical sets", () => {
    expect(listMealPresets()).toBe(MEAL_PRESETS);
    expect(listNotePresets()).toBe(NOTE_PRESETS);
  });
});

describe("programmeItems — text normalization", () => {
  it("trims outer whitespace", () => {
    expect(normalizeProgrammeText("  Local dinner  ")).toBe("Local dinner");
  });
  it("collapses repeated internal whitespace (incl. tabs/newlines)", () => {
    expect(normalizeProgrammeText("Local    dinner")).toBe("Local dinner");
    expect(normalizeProgrammeText("Meet\t your\n  guide")).toBe("Meet your guide");
  });
  it("preserves punctuation", () => {
    expect(normalizeProgrammeText("Dinner (halal), set menu!")).toBe("Dinner (halal), set menu!");
  });
  it("preserves Unicode", () => {
    expect(normalizeProgrammeText("  Şəki  晚餐 ")).toBe("Şəki 晚餐");
  });
  it("rejects empty and whitespace-only", () => {
    expect(() => normalizeProgrammeText("")).toThrow();
    expect(() => normalizeProgrammeText("   ")).toThrow();
    expect(() => normalizeProgrammeText("\t\n ")).toThrow();
  });
  it("rejects non-string input", () => {
    expect(() => normalizeProgrammeText(null)).toThrow();
    expect(() => normalizeProgrammeText(123 as unknown)).toThrow();
  });
  it("rejects over-limit text and never truncates", () => {
    expect(() => normalizeProgrammeText("a".repeat(PROGRAMME_ITEM_TEXT_MAX + 1))).toThrow();
    expect(normalizeProgrammeText("a".repeat(PROGRAMME_ITEM_TEXT_MAX)).length).toBe(PROGRAMME_ITEM_TEXT_MAX);
  });
  it("does not mutate the input", () => {
    const input = "  Free   time  ";
    normalizeProgrammeText(input);
    expect(input).toBe("  Free   time  ");
  });
});

describe("programmeItems — typical meals (AQA-026)", () => {
  it("every preset produces custom + meal + null source", () => {
    for (const p of MEAL_PRESETS) {
      const d = makeTypicalMealFromPreset(p.id);
      expect(d.semanticKind).toBe("typical_meal");
      expect(d.source_kind).toBe("custom");
      expect(d.type).toBe("meal");
      expect(d.source_id).toBeNull();
      expect(d.title).toBe(p.label);
    }
  });
  it("free text produces the same persisted semantics", () => {
    const d = makeTypicalMeal("Street food tasting");
    expect(d.semanticKind).toBe("typical_meal");
    expect(d.source_kind).toBe("custom");
    expect(d.type).toBe("meal");
    expect(d.source_id).toBeNull();
    expect(d.title).toBe("Street food tasting");
  });
  it("normalizes the title", () => {
    expect(makeTypicalMeal("  Local   dinner ").title).toBe("Local dinner");
  });
  it("fee is exactly 0 and currency exactly USD", () => {
    const d = makeTypicalMeal("Dinner");
    expect(d.fee).toBe(0);
    expect(d.currency).toBe("USD");
  });
  it("carries no supplier/restaurant identity", () => {
    const d = makeTypicalMealFromPreset("halal_dinner") as Record<string, unknown>;
    expect(d.source_id).toBeNull();
    expect(d.restaurant_id).toBeUndefined();
    expect(d.supplier_id).toBeUndefined();
    expect(d.menu).toBeUndefined();
  });
  it("does not mutate the preset definitions", () => {
    const before = JSON.stringify(MEAL_PRESETS);
    makeTypicalMealFromPreset("dinner");
    expect(JSON.stringify(MEAL_PRESETS)).toBe(before);
  });
});

describe("programmeItems — programme notes (AQA-027)", () => {
  it("plain preset produces custom + note + null source", () => {
    const d = makeProgrammeNoteFromPreset("free_time");
    expect(d.semanticKind).toBe("programme_note");
    expect(d.source_kind).toBe("custom");
    expect(d.type).toBe("note");
    expect(d.source_id).toBeNull();
    expect(d.title).toBe("Free time");
  });
  it("city preset requires a non-empty city", () => {
    expect(() => makeProgrammeNoteFromPreset("overnight_in_city")).toThrow();
    expect(() => makeProgrammeNoteFromPreset("overnight_in_city", "")).toThrow();
    expect(() => makeProgrammeNoteFromPreset("overnight_in_city", "   ")).toThrow();
  });
  it("renders {city}, trimming and collapsing city whitespace", () => {
    expect(makeProgrammeNoteFromPreset("overnight_in_city", "  Baku ").title).toBe("Overnight in Baku");
    expect(makeProgrammeNoteFromPreset("return_to_city", "New   York").title).toBe("Return to New York");
    expect(resolveCityTemplate("Overnight in {city}", "Sheki  City")).toBe("Overnight in Sheki City");
  });
  it("never returns an unresolved {city}", () => {
    for (const p of NOTE_PRESETS.filter((n) => n.requiresCity)) {
      expect(makeProgrammeNoteFromPreset(p.id, "Tbilisi").title.includes("{city}")).toBe(false);
    }
  });
  it("supports custom free text", () => {
    const d = makeProgrammeNote("Return to Baku by coach");
    expect(d.type).toBe("note");
    expect(d.title).toBe("Return to Baku by coach");
  });
  it("fee is exactly 0, currency USD, and no supplier identity", () => {
    const d = makeProgrammeNote("Free afternoon") as Record<string, unknown>;
    expect(d.fee).toBe(0);
    expect(d.currency).toBe("USD");
    expect(d.source_id).toBeNull();
    expect(d.supplier_id).toBeUndefined();
  });
  it("does not mutate the preset definitions", () => {
    const before = JSON.stringify(NOTE_PRESETS);
    makeProgrammeNoteFromPreset("overnight_in_city", "Baku");
    expect(JSON.stringify(NOTE_PRESETS)).toBe(before);
  });
});

describe("programmeItems — persisted-row classification", () => {
  it("landmark / restaurant / transfer / legacy custom activity are service", () => {
    expect(classifyPersistedRow({ source_kind: "landmark", type: "museum", source_id: "u1" })).toBe("service");
    expect(classifyPersistedRow({ source_kind: "restaurant", type: "meal", source_id: "u2" })).toBe("service");
    expect(classifyPersistedRow({ source_kind: "custom", type: "transfer", source_id: null })).toBe("service");
    expect(classifyPersistedRow({ source_kind: "custom", type: "activity", source_id: null })).toBe("service");
    expect(classifyPersistedRow({ source_kind: "custom", type: "museum", source_id: null })).toBe("service");
  });
  it("custom + meal + null -> typical_meal; custom + note + null -> programme_note", () => {
    expect(classifyPersistedRow({ source_kind: "custom", type: "meal", source_id: null })).toBe("typical_meal");
    expect(classifyPersistedRow({ source_kind: "custom", type: "note", source_id: null })).toBe("programme_note");
  });
  it("a real restaurant meal is never a typical meal", () => {
    expect(isTypicalMealRow({ source_kind: "restaurant", type: "meal", source_id: "u2" })).toBe(false);
    expect(isServiceRow({ source_kind: "restaurant", type: "meal", source_id: "u2" })).toBe(true);
  });
  it("custom meal/note WITH a source_id is not typical meal / note (unknown)", () => {
    expect(classifyPersistedRow({ source_kind: "custom", type: "meal", source_id: "u3" })).toBe("unknown");
    expect(classifyPersistedRow({ source_kind: "custom", type: "note", source_id: "u4" })).toBe("unknown");
    expect(isTypicalMealRow({ source_kind: "custom", type: "meal", source_id: "u3" })).toBe(false);
  });
  it("unknown source_kind / unknown type / malformed shape -> unknown", () => {
    expect(classifyPersistedRow({ source_kind: "weird", type: "meal", source_id: null })).toBe("unknown");
    expect(classifyPersistedRow({ source_kind: "custom", type: "weird", source_id: null })).toBe("unknown");
    expect(classifyPersistedRow({} as Record<string, unknown>)).toBe("unknown");
    expect(classifyPersistedRow({ source_kind: 123, type: 456 } as unknown as Record<string, unknown>)).toBe("unknown");
  });
  it("predicates agree with the classifier", () => {
    expect(isProgrammeNoteRow({ source_kind: "custom", type: "note", source_id: null })).toBe(true);
    expect(isServiceRow({ source_kind: "landmark", type: "activity", source_id: "u" })).toBe(true);
    expect(isTypicalMealRow({ source_kind: "custom", type: "meal", source_id: null })).toBe(true);
  });
  it("does not mutate the classified row", () => {
    const r = { source_kind: "custom", type: "note", source_id: null };
    const before = JSON.stringify(r);
    classifyPersistedRow(r);
    expect(JSON.stringify(r)).toBe(before);
  });
});

describe("programmeItems — scope invariants", () => {
  it("persisted contract is exactly title/source_kind/type/source_id/fee/currency", () => {
    const fields = toPersistedFields(makeTypicalMeal("Dinner"));
    expect(Object.keys(fields).sort()).toEqual(["currency", "fee", "source_id", "source_kind", "title", "type"]);
  });
  it("has no date / hotel / pricing-total / tenant-office / quotation / day fields", () => {
    const draft = makeProgrammeNoteFromPreset("overnight_in_city", "Baku") as Record<string, unknown>;
    const fields = toPersistedFields(makeProgrammeNote("x")) as Record<string, unknown>;
    for (const forbidden of ["day_no", "start_date", "end_date", "start_min", "hotel", "hotel_id", "total", "grandTotal", "price", "tenant_id", "office_id", "quotation_id", "quote_id", "plan_id"]) {
      expect(draft[forbidden]).toBeUndefined();
      expect(fields[forbidden]).toBeUndefined();
    }
  });
  it("keeps activity (service) and note (programme_note) explicitly distinct", () => {
    const activity = classifyPersistedRow({ source_kind: "custom", type: "activity", source_id: null });
    const note = classifyPersistedRow({ source_kind: "custom", type: "note", source_id: null });
    expect(activity).toBe("service");
    expect(note).toBe("programme_note");
    expect(activity).not.toBe(note);
  });
  it("factory drafts carry exactly the persisted fields plus semanticKind", () => {
    expect(Object.keys(makeTypicalMeal("Dinner")).sort())
      .toEqual(["currency", "fee", "semanticKind", "source_id", "source_kind", "title", "type"]);
  });
});
