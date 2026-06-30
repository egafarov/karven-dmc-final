import { describe, it, expect } from "vitest";
import { museumChecks, addDays, type ProgramDayLite, type ClosedMap } from "./museumcheck";

// 2026-06-29 is a Monday (UTC). So day0=Mon, day1=Tue, day2=Wed, day3=Thu.
const START = "2026-06-29";

const prog = (rows: string[][]): ProgramDayLite[] =>
  rows.map((names) => ({ items: names.map((n) => ({ cat: "land", name: n })) }));

describe("addDays", () => {
  it("adds UTC days", () => expect(addDays("2026-06-29", 3)).toBe("2026-07-02"));
});

describe("museumChecks", () => {
  const closed: ClosedMap = { "shirvanshahs palace": [1], "sheki khan palace": [1, 2] }; // closed Mon / Mon+Tue

  it("flags a landmark closed on its scheduled weekday", () => {
    const w = museumChecks(prog([["Shirvanshahs Palace"]]), closed, START); // day0 = Monday
    expect(w.length).toBe(1);
    expect(w[0].name).toBe("Shirvanshahs Palace");
    expect(w[0].weekday).toBe("Mon");
  });

  it("suggests the nearest open day", () => {
    // day0 Mon (closed), day1 Tue (open) → suggest day1
    const w = museumChecks(prog([["Shirvanshahs Palace"], ["Maiden Tower"]]), closed, START);
    expect(w[0].suggestDayIndex).toBe(1);
    expect(w[0].suggestDate).toBe("2026-06-30");
  });

  it("no warning when open on that day", () => {
    const w = museumChecks(prog([["Maiden Tower"]]), closed, START); // not in closed map
    expect(w).toEqual([]);
  });

  it("no suggestion when closed every scheduled day", () => {
    // Sheki closed Mon+Tue; programme only Mon & Tue → no open day
    const w = museumChecks(prog([["Sheki Khan Palace"], ["Sheki Khan Palace"]]), closed, START);
    expect(w.length).toBe(2);
    expect(w[0].suggestDayIndex).toBeNull();
  });

  it("ignores non-landmark items and is case-insensitive", () => {
    const p: ProgramDayLite[] = [{ items: [{ cat: "meal", name: "Shirvanshahs Palace" }, { cat: "land", name: "SHIRVANSHAHS PALACE" }] }];
    const w = museumChecks(p, closed, START);
    expect(w.length).toBe(1); // meal ignored, land matched case-insensitively
  });

  it("returns [] without a start date", () => expect(museumChecks(prog([["X"]]), closed, null)).toEqual([]));
});
