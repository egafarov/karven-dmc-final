import { describe, it, expect } from "vitest";
import { seedProgram, usageCount, cleanProgram, programHasContent, type ProgramDay } from "./program";

describe("seedProgram", () => {
  it("seeds nights+1 titled days", () => {
    const p = seedProgram(3);
    expect(p.length).toBe(3);
    expect(p[0].title).toBe("Day 1");
    expect(p[2].title).toBe("Day 3");
    expect(p[0].items).toEqual([]);
  });
  it("never seeds fewer than 1", () => expect(seedProgram(0).length).toBe(1));
});

describe("usageCount", () => {
  const days: ProgramDay[] = [
    { title: "Day 1", items: [{ cat: "land", name: "Maiden Tower" }, { cat: "meal", name: "Lunch" }] },
    { title: "Day 2", items: [{ cat: "land", name: "Maiden Tower" }] },
  ];
  it("counts repeats across days", () => expect(usageCount(days, "Maiden Tower")).toBe(2));
  it("zero when absent", () => expect(usageCount(days, "Gobustan")).toBe(0));
});

describe("cleanProgram", () => {
  it("keeps valid items, drops empty names, defaults bad cat to custom", () => {
    const out = cleanProgram([
      { title: "Day 1", items: [{ cat: "land", name: "Old City", desc: "Walk" }, { cat: "bogus", name: "X" }, { name: "" }] },
      { items: [{ cat: "meal", name: "Dinner" }] },
    ]);
    expect(out.length).toBe(2);
    expect(out[0].items.length).toBe(2);            // empty-name dropped
    expect(out[0].items[0]).toEqual({ cat: "land", name: "Old City", desc: "Walk" });
    expect(out[0].items[1].cat).toBe("custom");     // bad cat → custom
    expect(out[1].title).toBe("Day");               // missing title default
  });
  it("returns [] for non-array", () => expect(cleanProgram(null)).toEqual([]));
});

describe("programHasContent", () => {
  it("false when all days empty", () => expect(programHasContent(seedProgram(3))).toBe(false));
  it("true when an item exists", () => expect(programHasContent([{ title: "Day 1", items: [{ cat: "land", name: "X" }] }])).toBe(true));
});

describe("cleanProgram — CORE-2C note category", () => {
  it("preserves note as its own category (never coerced to custom)", () => {
    const out = cleanProgram([{ title: "Day 1", items: [{ cat: "note", name: "Free time" }, { cat: "meal", name: "Local dinner" }] }]);
    expect(out[0].items[0].cat).toBe("note");
    expect(out[0].items[1].cat).toBe("meal");
  });
  it("still coerces unknown categories to custom while old categories are unchanged", () => {
    const out = cleanProgram([{ title: "Day 1", items: [{ cat: "land", name: "A" }, { cat: "weird", name: "B" }] }]);
    expect(out[0].items[0].cat).toBe("land");
    expect(out[0].items[1].cat).toBe("custom");
  });
});
