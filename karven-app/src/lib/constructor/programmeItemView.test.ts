// P2-CORE-2C B3 — pure authoring/view helper tests.
import { describe, it, expect } from "vitest";
import {
  CUSTOM_CHOICE, mealPickerOptions, notePickerOptions, notePresetNeedsCity,
  buildTypicalMeal, buildProgrammeNote, itemDisplayKind, isSemanticContent, KIND_LABEL,
} from "./programmeItemView";
import { MEAL_PRESETS, NOTE_PRESETS } from "./programmeItems";

describe("programmeItemView — pickers derive from B1", () => {
  it("meal picker options mirror B1 MEAL_PRESETS", () => {
    expect(mealPickerOptions().map((o) => o.id)).toEqual(MEAL_PRESETS.map((p) => p.id));
    expect(mealPickerOptions().map((o) => o.label)).toEqual(MEAL_PRESETS.map((p) => p.label));
  });
  it("note picker options mirror B1 NOTE_PRESETS and flag {city} presets", () => {
    expect(notePickerOptions().map((o) => o.id)).toEqual(NOTE_PRESETS.map((p) => p.id));
    expect(notePresetNeedsCity("overnight_in_city")).toBe(true);
    expect(notePresetNeedsCity("free_time")).toBe(false);
  });
});

describe("programmeItemView — build typical meal", () => {
  it("preset produces the B1 custom+meal+null shape", () => {
    const r = buildTypicalMeal("local_dinner");
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.draft.source_kind).toBe("custom");
      expect(r.draft.type).toBe("meal");
      expect(r.draft.source_id).toBeNull();
      expect(r.draft.fee).toBe(0);
      expect(r.draft.currency).toBe("USD");
      expect(r.draft.title).toBe("Local dinner");
    }
  });
  it("custom free text works; empty custom text returns a friendly user error (no reason codes)", () => {
    expect(buildTypicalMeal(CUSTOM_CHOICE, "Street food").ok).toBe(true);
    const bad = buildTypicalMeal(CUSTOM_CHOICE, "   ");
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.error).toBe("Please enter some text.");
      expect(bad.error).not.toMatch(/_|invalid|reason|Error/);
    }
  });
  it("over-limit custom text returns a friendly length message", () => {
    const bad = buildTypicalMeal(CUSTOM_CHOICE, "a".repeat(161));
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error).toMatch(/too long/i);
  });
});

describe("programmeItemView — build programme note", () => {
  it("plain preset produces custom+note+null", () => {
    const r = buildProgrammeNote("free_time");
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.draft.type).toBe("note");
      expect(r.draft.source_kind).toBe("custom");
      expect(r.draft.source_id).toBeNull();
      expect(r.draft.title).toBe("Free time");
    }
  });
  it("city preset requires a city, then resolves it without leaving {city}", () => {
    const missing = buildProgrammeNote("overnight_in_city");
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.error).toMatch(/city/i);
    const okr = buildProgrammeNote("overnight_in_city", { city: "  Baku " });
    expect(okr.ok).toBe(true);
    if (okr.ok) {
      expect(okr.draft.title).toBe("Overnight in Baku");
      expect(okr.draft.title).not.toContain("{city}");
    }
  });
  it("custom free text works", () => {
    const r = buildProgrammeNote(CUSTOM_CHOICE, { customText: "Return to Baku by coach" });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.draft.title).toBe("Return to Baku by coach");
  });
});

describe("programmeItemView — reopen classification (text labels, not colour)", () => {
  it("labels the two new kinds and services by text (camelCase and snake_case)", () => {
    expect(itemDisplayKind({ sourceKind: "custom", type: "meal", sourceId: null }).label).toBe("Typical meal");
    expect(itemDisplayKind({ sourceKind: "custom", type: "note", sourceId: null }).label).toBe("Programme note");
    expect(itemDisplayKind({ sourceKind: "restaurant", type: "meal", sourceId: "r1" }).label).toBe("Service");
    expect(itemDisplayKind({ source_kind: "custom", type: "note", source_id: null }).label).toBe("Programme note");
  });
  it("a real restaurant is never a typical meal; legacy custom activity is a service", () => {
    expect(itemDisplayKind({ sourceKind: "restaurant", type: "meal", sourceId: "r1" }).kind).toBe("service");
    expect(itemDisplayKind({ sourceKind: "custom", type: "activity", sourceId: null }).kind).toBe("service");
    expect(isSemanticContent({ sourceKind: "custom", type: "meal", sourceId: null })).toBe(true);
    expect(isSemanticContent({ sourceKind: "custom", type: "note", sourceId: null })).toBe(true);
    expect(isSemanticContent({ sourceKind: "landmark", type: "museum", sourceId: "l1" })).toBe(false);
  });
  it("classification is deterministic regardless of title length", () => {
    const short = itemDisplayKind({ sourceKind: "custom", type: "note", sourceId: null });
    const long = itemDisplayKind({ sourceKind: "custom", type: "note", sourceId: null, title: "x".repeat(300) } as Record<string, unknown>);
    expect(long).toEqual(short);
    expect(KIND_LABEL.programme_note).toBe("Programme note");
  });
});
