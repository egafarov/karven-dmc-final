// PFR-HH2 (option B) — WHERE TAB GOES. The decision module, EXECUTED.
//
// This is the pure half of the owner's decision that in KARVEN grid editing Tab means "the next
// FIELD", not "the next segment of the native date picker". The screen finds the tab stops in the
// document and hands them over in document order; this module answers only which one comes next,
// or refuses to answer.
//
// It is deliberately tiny, and each rule in it is a safety rule, not a convenience:
//   · `null` means LEAVE THE BROWSER ALONE. It is the safe answer, never a failure — the call
//     site must not call preventDefault when it gets one.
//   · It NEVER wraps. A keyboard user who has reached the last stop expects to leave the document
//     (into the browser chrome); throwing them back to the header would trap focus in the table,
//     which is a worse accessibility defect than the dropped save this slice exists to fix.
//   · Shift+Tab is a first-class case: an operator correcting the cell BEFORE the one they are in
//     has to be able to get there.
//
// Nothing here writes, and nothing here knows what a date is. That is the point: the review found
// that committing from the Tab key records a date the operator never chose, so this slice moves
// focus and lets the resulting real blur do the one write that already existed.

import { describe, it, expect } from "vitest";
import { TAB_STOP_SELECTOR, nextTabStop } from "./tabStop";

const STOPS = ["a", "b", "c", "d"] as const;

describe("nextTabStop — forwards", () => {
  it("moves to the very next stop in document order", () => {
    expect(nextTabStop(STOPS, "a")).toBe("b");
    expect(nextTabStop(STOPS, "b")).toBe("c");
    expect(nextTabStop(STOPS, "c")).toBe("d");
  });

  it("REFUSES at the end of the document instead of wrapping to the top", () => {
    // If this ever returned "a", Tab would be a loop and a keyboard user could not leave the page.
    expect(nextTabStop(STOPS, "d")).toBeNull();
  });
});

describe("nextTabStop — backwards (Shift+Tab)", () => {
  it("moves to the previous stop", () => {
    expect(nextTabStop(STOPS, "d", true)).toBe("c");
    expect(nextTabStop(STOPS, "b", true)).toBe("a");
  });

  it("REFUSES at the start of the document instead of wrapping to the bottom", () => {
    expect(nextTabStop(STOPS, "a", true)).toBeNull();
  });

  it("forwards is the default, so a missing flag can never silently mean backwards", () => {
    expect(nextTabStop(STOPS, "b")).toBe(nextTabStop(STOPS, "b", false));
    expect(nextTabStop(STOPS, "b", false)).toBe("c");
  });
});

describe("nextTabStop — when it cannot answer, it says so", () => {
  it("a box that is not in the list gets no answer", () => {
    // This is the live case that matters: the call site filters out disabled and invisible nodes,
    // so a box can legitimately be absent. `null` then leaves the browser to do its normal thing.
    expect(nextTabStop(STOPS, "zz")).toBeNull();
    expect(nextTabStop(STOPS, "zz", true)).toBeNull();
  });

  it("an empty page and a page with one stop both get no answer", () => {
    expect(nextTabStop([], "a")).toBeNull();
    expect(nextTabStop(["only"], "only")).toBeNull();
    expect(nextTabStop(["only"], "only", true)).toBeNull();
  });
});

describe("nextTabStop — it compares IDENTITY, which is what DOM nodes have", () => {
  it("two equal-looking elements are two different stops", () => {
    const a = { id: "x" }, b = { id: "x" }, c = { id: "y" };
    const stops = [a, b, c];
    // `b` is not `a` even though they read the same — exactly how the two identical-looking date
    // boxes of two different hold rows behave.
    expect(nextTabStop(stops, a)).toBe(b);
    expect(nextTabStop(stops, b)).toBe(c);
    expect(nextTabStop(stops, { id: "x" }), "a stranger is not a stop").toBeNull();
  });

  it("it hands back the element ITSELF, because the caller has to focus that very node", () => {
    const target = { id: "real" };
    const from = { id: "from" };
    expect(nextTabStop([from, target], from)).toBe(target);
  });

  it("the same node listed twice resolves from its FIRST position", () => {
    // A real document cannot contain one element twice, so this cannot happen on screen. It is
    // pinned so the behaviour is written down rather than discovered, if the call site's filter
    // is ever changed into something that can repeat a node.
    const dup = { id: "d" };
    expect(nextTabStop([dup, "m", dup, "n"], dup)).toBe("m");
  });
});

describe("nextTabStop — it is pure", () => {
  it("never mutates or reorders the list it was given", () => {
    const stops = ["a", "b", "c"];
    const copy = [...stops];
    nextTabStop(stops, "a");
    nextTabStop(stops, "c", true);
    nextTabStop(stops, "nope");
    expect(stops).toEqual(copy);
  });

  it("asked the same question twice, it gives the same answer", () => {
    expect(nextTabStop(STOPS, "b")).toBe(nextTabStop(STOPS, "b"));
    expect(nextTabStop(STOPS, "d")).toBe(nextTabStop(STOPS, "d"));
  });
});

describe("TAB_STOP_SELECTOR — the ordinary focusable set, and nothing invented", () => {
  it("is exactly the everyday list, so Tab lands where the browser would have taken it", () => {
    const parts = TAB_STOP_SELECTOR.split(",").map((s) => s.trim());
    expect(parts).toEqual(["a[href]", "button", "input", "select", "textarea", "[tabindex]"]);
  });

  it("does not sweep the whole document, and does not try to express state in CSS", () => {
    // Disabled / invisible is a live DOM question, and the call site answers it by reading the
    // nodes. Baking it into the selector would look like a rule and behave like a guess.
    expect(TAB_STOP_SELECTOR).not.toContain("*");
    expect(TAB_STOP_SELECTOR).not.toContain(":disabled");
    expect(TAB_STOP_SELECTOR).not.toContain(":visible");
    for (const part of TAB_STOP_SELECTOR.split(",")) expect(part.trim().length).toBeGreaterThan(0);
  });
});
