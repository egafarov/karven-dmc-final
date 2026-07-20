// S4b / LEG-011 — pure auto-notes engine tests (derivation, fingerprint, 3-way merge, converters).
import { describe, it, expect } from "vitest";
import {
  computeAutoHash, deriveAutoNotes, isUneditedAuto, computeAutoNoteApplicationPlan,
  autoNoteToPlanItemInput, summarizeAutoNotePlan, OVERNIGHT_TEMPLATE, RETURN_TEMPLATE,
  AUTO_NOTE_START_MIN, type AutoNoteItemView, type DerivedAutoNote,
} from "./itineraryAutoNotes";
import { normalizePlanItemForPersistence } from "./programmeItemPersistence";

// A catalogue/service item carrying a city on a given day.
const svc = (dayNo: number, city: string, startMin = 540): AutoNoteItemView =>
  ({ dayNo, city, startMin, title: `Visit ${city}`, type: "activity", sourceKind: "landmark", origin: "manual", autoHash: null });
const autoNote = (dayNo: number, title: string): AutoNoteItemView =>
  ({ dayNo, title, type: "note", sourceKind: "custom", origin: "auto", autoHash: computeAutoHash(title), city: null, startMin: 600 });
const manualNote = (dayNo: number, title: string): AutoNoteItemView =>
  ({ dayNo, title, type: "note", sourceKind: "custom", origin: "manual", autoHash: null, city: null, startMin: 600 });

describe("computeAutoHash", () => {
  it("is deterministic and whitespace-insensitive", () => {
    expect(computeAutoHash("Overnight in Baku")).toBe(computeAutoHash("  Overnight   in Baku "));
  });
  it("changes when the visible text changes", () => {
    expect(computeAutoHash("Overnight in Baku")).not.toBe(computeAutoHash("Overnight in Ganja"));
  });
  it("is a fixed-width 16-char lowercase hex fingerprint", () => {
    expect(computeAutoHash("Return to Tbilisi")).toMatch(/^[0-9a-f]{16}$/);
  });
});

describe("deriveAutoNotes", () => {
  it("returns nothing for an empty plan", () => {
    expect(deriveAutoNotes([])).toEqual([]);
  });
  it("single-day plan yields only a Return note (no overnight)", () => {
    const out = deriveAutoNotes([svc(1, "Baku")]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ dayNo: 1, role: "return", title: "Return to Baku" });
  });
  it("multi-day: Overnight for every day before the last, Return on the last", () => {
    const out = deriveAutoNotes([svc(1, "Baku"), svc(2, "Sheki"), svc(3, "Baku")]);
    expect(out.map((n) => [n.dayNo, n.role, n.title])).toEqual([
      [1, "overnight", "Overnight in Baku"],
      [2, "overnight", "Overnight in Sheki"],
      [3, "return", "Return to Baku"],
    ]);
  });
  it("uses the city of the LAST item of the day (by start_min then order)", () => {
    const out = deriveAutoNotes([svc(1, "Baku", 540), svc(1, "Ganja", 600), svc(2, "Tbilisi")]);
    expect(out[0].title).toBe("Overnight in Ganja"); // 600 > 540
    expect(out[1].title).toBe("Return to Tbilisi");
  });
  it("never fabricates: a day with no city yields no note but does not shift the others", () => {
    const noCity: AutoNoteItemView = { dayNo: 2, title: "Free day", type: "note", sourceKind: "custom", origin: "manual", city: "" };
    const out = deriveAutoNotes([svc(1, "Baku"), noCity, svc(3, "Baku")]);
    expect(out.map((n) => n.dayNo)).toEqual([1, 3]);
    expect(out.find((n) => n.dayNo === 3)?.role).toBe("return");
  });
  it("carries a fingerprint that matches computeAutoHash(title) and reuses the owner presets", () => {
    const out = deriveAutoNotes([svc(1, "Baku"), svc(2, "Baku")]);
    expect(out[0].hash).toBe(computeAutoHash(out[0].title));
    expect(OVERNIGHT_TEMPLATE).toContain("{city}");
    expect(RETURN_TEMPLATE).toContain("{city}");
  });
  it("last day has no derivable city: no Return note is emitted (conservative, no fabrication)", () => {
    const noCityLast: AutoNoteItemView = { dayNo: 3, title: "Airport transfer", type: "transfer", sourceKind: "custom", origin: "manual", city: "" };
    const out = deriveAutoNotes([svc(1, "Baku"), svc(2, "Sheki"), noCityLast]);
    expect(out.map((n) => [n.dayNo, n.role])).toEqual([[1, "overnight"], [2, "overnight"]]);
    expect(out.some((n) => n.role === "return")).toBe(false);
  });
});

describe("isUneditedAuto (edit detection)", () => {
  it("true when an auto row's current title still matches its stored fingerprint", () => {
    expect(isUneditedAuto(autoNote(2, "Overnight in Baku"))).toBe(true);
  });
  it("false when the auto row's title was hand-edited (fingerprint no longer matches)", () => {
    const edited: AutoNoteItemView = { ...autoNote(2, "Overnight in Baku"), title: "Overnight in Baku (late arrival)" };
    expect(isUneditedAuto(edited)).toBe(false);
  });
  it("false for a manual row, a non-note auto row, and a missing fingerprint", () => {
    expect(isUneditedAuto(manualNote(2, "Overnight in Baku"))).toBe(false);
    expect(isUneditedAuto({ dayNo: 1, title: "x", type: "activity", origin: "auto", autoHash: computeAutoHash("x") })).toBe(false);
    expect(isUneditedAuto({ ...autoNote(2, "Overnight in Baku"), autoHash: null })).toBe(false);
  });
});

describe("computeAutoNoteApplicationPlan (3-way merge)", () => {
  // Merge is unit-tested with EXPLICIT desired arrays so each decision-table branch is isolated from
  // derivation. dO = desired overnight, dR = desired return.
  const dO = (dayNo: number, city: string): DerivedAutoNote => {
    const title = `Overnight in ${city}`; return { dayNo, role: "overnight", title, hash: computeAutoHash(title) };
  };
  const dR = (dayNo: number, city: string): DerivedAutoNote => {
    const title = `Return to ${city}`; return { dayNo, role: "return", title, hash: computeAutoHash(title) };
  };

  it("fresh plan: every desired note is an insert, no conflicts", () => {
    const plan = computeAutoNoteApplicationPlan([svc(1, "Baku"), svc(2, "Tbilisi")], [dO(1, "Baku"), dR(2, "Tbilisi")]);
    expect(plan.toInsert.map((n) => n.title)).toEqual(["Overnight in Baku", "Return to Tbilisi"]);
    expect(plan.conflicts).toHaveLength(0);
    expect(plan.toRefresh).toHaveLength(0);
  });
  it("unedited auto identical to desired => unchanged (no churn)", () => {
    const plan = computeAutoNoteApplicationPlan([autoNote(1, "Overnight in Baku")], [dO(1, "Baku")]);
    expect(plan.unchanged).toBe(1);
    expect(plan.toInsert).toHaveLength(0);
    expect(plan.toRefresh).toHaveLength(0);
  });
  it("unedited auto whose city changed => refresh (system-owned content updates)", () => {
    const plan = computeAutoNoteApplicationPlan([autoNote(1, "Overnight in Baku")], [dO(1, "Ganja")]);
    expect(plan.toRefresh).toHaveLength(1);
    expect(plan.toRefresh[0].to.title).toBe("Overnight in Ganja");
    expect(plan.conflicts).toHaveLength(0);
  });
  it("HUMAN-EDITED auto is a conflict and is NEVER overwritten or duplicated", () => {
    const edited: AutoNoteItemView = { ...autoNote(1, "Overnight in Baku"), title: "Overnight in Baku — VIP hotel" };
    const plan = computeAutoNoteApplicationPlan([edited], [dO(1, "Ganja")]);
    expect(plan.conflicts).toHaveLength(1);
    expect(plan.conflicts[0].reason).toBe("edited-auto");
    expect(plan.toRefresh).toHaveLength(0);
    expect(plan.toInsert).toHaveLength(0); // slot held by the protected human edit
  });
  it("a manual note already saying the same thing suppresses the insert", () => {
    const plan = computeAutoNoteApplicationPlan([manualNote(1, "Overnight in Baku")], [dO(1, "Baku")]);
    expect(plan.toInsert).toHaveLength(0);
    expect(plan.unchanged).toBe(1);
  });
  it("desired gone but an unedited auto remains => remove (orphaned system row)", () => {
    const plan = computeAutoNoteApplicationPlan([autoNote(2, "Overnight in Sheki")], []);
    expect(plan.toRemove).toHaveLength(1);
    expect(plan.conflicts).toHaveLength(0);
  });
  it("desired gone but a human-edited auto remains => conflict (orphan-edited), never removed", () => {
    const edited: AutoNoteItemView = { ...autoNote(2, "Overnight in Sheki"), title: "Overnight in Sheki (family)" };
    const plan = computeAutoNoteApplicationPlan([edited], []);
    expect(plan.conflicts).toHaveLength(1);
    expect(plan.conflicts[0].reason).toBe("orphan-edited-auto");
    expect(plan.toRemove).toHaveLength(0);
  });
  it("two unedited autos on one day => first is canonical, the stray duplicate is removed", () => {
    const plan = computeAutoNoteApplicationPlan(
      [autoNote(1, "Overnight in Baku"), autoNote(1, "Overnight in Baku")], [dO(1, "Baku")]);
    expect(plan.unchanged).toBe(1);
    expect(plan.toRemove).toHaveLength(1);
  });
  it("an origin='auto' row with a missing fingerprint is human-owned (conflict, never refreshed/removed)", () => {
    const noHash: AutoNoteItemView = { ...autoNote(1, "Overnight in Baku"), autoHash: null };
    const plan = computeAutoNoteApplicationPlan([noHash], [dO(1, "Ganja")]);
    expect(plan.conflicts).toHaveLength(1);
    expect(plan.toRefresh).toHaveLength(0);
    expect(plan.toRemove).toHaveLength(0);
  });
  it("same day with BOTH unedited and edited auto: unedited refreshes, edited stays a protected conflict", () => {
    const unedited = autoNote(1, "Overnight in Baku");
    const edited: AutoNoteItemView = { ...autoNote(1, "Overnight in Baku"), title: "Overnight in Baku (VIP)" };
    const plan = computeAutoNoteApplicationPlan([unedited, edited], [dO(1, "Ganja")]);
    expect(plan.conflicts).toHaveLength(1);
    expect(plan.conflicts[0].reason).toBe("edited-auto");
    expect(plan.toRefresh).toHaveLength(1);
    expect(plan.toRefresh[0].to.title).toBe("Overnight in Ganja");
    expect(plan.toRemove).toHaveLength(0); // the edited row is never removed
  });
});

describe("autoNoteToPlanItemInput + persistence round-trip", () => {
  it("maps a derived note to supplier-less origin='auto' persistence input", () => {
    const [note] = deriveAutoNotes([svc(1, "Baku"), svc(2, "Baku")]); // day1 overnight
    const input = autoNoteToPlanItemInput(note);
    expect(input).toMatchObject({ type: "note", sourceKind: "custom", sourceId: null, fee: 0, origin: "auto" });
    expect(input.autoHash).toBe(note.hash);
    expect(input.startMin).toBe(AUTO_NOTE_START_MIN); // sorts to end-of-day
  });
  it("survives normalizePlanItemForPersistence and stays edit-detectable end-to-end", () => {
    const [note] = deriveAutoNotes([svc(1, "Baku"), svc(2, "Baku")]);
    const res = normalizePlanItemForPersistence(autoNoteToPlanItemInput(note));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.row.origin).toBe("auto");
    expect(res.row.auto_hash).toBe(note.hash);
    const persisted: AutoNoteItemView = {
      dayNo: res.row.day_no, title: res.row.title, type: res.row.type,
      sourceKind: res.row.source_kind, origin: res.row.origin, autoHash: res.row.auto_hash,
    };
    expect(isUneditedAuto(persisted)).toBe(true);
    expect(isUneditedAuto({ ...persisted, title: `${res.row.title} (edited)` })).toBe(false);
  });
});

describe("summarizeAutoNotePlan", () => {
  it("counts actions and flags changes without conflicts", () => {
    const plan = computeAutoNoteApplicationPlan(
      [autoNote(1, "Overnight in Baku")],
      [
        { dayNo: 1, role: "overnight", title: "Overnight in Ganja", hash: computeAutoHash("Overnight in Ganja") },
        { dayNo: 2, role: "return", title: "Return to Tbilisi", hash: computeAutoHash("Return to Tbilisi") },
      ]);
    const s = summarizeAutoNotePlan(plan);
    expect(s.refresh).toBe(1);
    expect(s.insert).toBe(1);
    expect(s.hasChanges).toBe(true);
    expect(s.hasConflicts).toBe(false);
  });
});
