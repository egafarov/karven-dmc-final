import { describe, it, expect } from "vitest";
import {
  computeUiAutoNotePlan, applySafeAutoNotes, keepMineAutoNote, adoptAutoNote, type UiAutoNoteItem,
} from "./autoNotesUi";
import { deriveAutoNotes, computeAutoHash, AUTO_ORIGIN, MANUAL_ORIGIN, type AutoNotePlanItemInput } from "./itineraryAutoNotes";
import { NOTE_TYPE, CUSTOM_SOURCE_KIND } from "./programmeItems";

let seq = 0;
const uid = () => `id${seq++}`;
const activity = (dayNo: number, city: string): UiAutoNoteItem =>
  ({ lid: uid(), dayNo, city, title: `Visit ${city || "?"}`, type: "activity", sourceKind: "landmark", startMin: 600 });
/** an auto note whose stored fingerprint is that of `hashTitle` (so title===hashTitle => unedited). */
const autoNote = (dayNo: number, title: string, hashTitle: string, lid = uid()): UiAutoNoteItem =>
  ({ lid, dayNo, title, type: NOTE_TYPE, sourceKind: CUSTOM_SOURCE_KIND, origin: AUTO_ORIGIN, autoHash: computeAutoHash(hashTitle), startMin: 1439 });
const makeInserted = (pi: AutoNotePlanItemInput): UiAutoNoteItem => ({ ...pi, lid: uid() });
const dTitle = (list: UiAutoNoteItem[], day: number) => deriveAutoNotes(list).find((d) => d.dayNo === day)!.title;

describe("computeUiAutoNotePlan", () => {
  it("derives overnight notes for earlier days and a return note for the last day", () => {
    const list = [activity(1, "Baku"), activity(2, "Sheki"), activity(3, "Baku")];
    const { plan, derived } = computeUiAutoNotePlan(list);
    expect(plan.toInsert.length).toBe(3);
    expect(plan.conflicts.length).toBe(0);
    expect(derived.filter((d) => d.role === "overnight").length).toBe(2);
    expect(derived.filter((d) => d.role === "return").length).toBe(1);
  });

  it("flags the return-note hint when the last day has no city, and NEVER fabricates a return note", () => {
    const list = [activity(1, "Baku"), activity(2, "")]; // day 2 has no derivable city
    const { derived, returnHint } = computeUiAutoNotePlan(list);
    expect(derived.length).toBeGreaterThan(0);
    expect(derived.some((d) => d.role === "return")).toBe(false);
    expect(returnHint).toBe(true);
  });

  it("does NOT show the hint when the last day has a city", () => {
    expect(computeUiAutoNotePlan([activity(1, "Baku"), activity(2, "Ganja")]).returnHint).toBe(false);
  });
});

describe("applySafeAutoNotes — safe buckets only", () => {
  it("inserts the derived notes for a plan with no existing auto notes", () => {
    const list = [activity(1, "Baku"), activity(2, "Ganja")];
    const after = applySafeAutoNotes(list, makeInserted);
    const notes = after.filter((x) => x.origin === AUTO_ORIGIN);
    expect(notes.length).toBe(2);
    expect(after.length).toBe(list.length + 2);
  });

  it("refreshes an unedited auto note when the day's city changes", () => {
    const oldTitle = dTitle([activity(1, "Baku"), activity(2, "Ganja")], 1);
    const note = autoNote(1, oldTitle, oldTitle, "keep");
    const list = [activity(1, "Sheki"), activity(2, "Ganja"), note];
    const newTitle = dTitle(list, 1);
    const after = applySafeAutoNotes(list, makeInserted);
    const refreshed = after.find((x) => x.lid === "keep")!;
    expect(refreshed.title).toBe(newTitle);
    expect(newTitle).not.toBe(oldTitle);
  });

  it("removes an orphaned unedited auto note when the day loses its city", () => {
    const t = dTitle([activity(1, "Baku"), activity(2, "Ganja")], 1);
    const note = autoNote(1, t, t, "orph");
    const list = [activity(1, ""), activity(2, "Ganja"), note];
    const after = applySafeAutoNotes(list, makeInserted);
    expect(after.find((x) => x.lid === "orph")).toBeUndefined();
  });

  it("NEVER overwrites a human-edited auto note (it stays a conflict, untouched by safe apply)", () => {
    const canonical = dTitle([activity(1, "Baku"), activity(2, "Ganja")], 1);
    const edited = autoNote(1, canonical + " — custom text", canonical, "mine"); // title edited, hash of canonical
    const list = [activity(1, "Baku"), activity(2, "Ganja"), edited];
    const { plan } = computeUiAutoNotePlan(list);
    expect(plan.conflicts.length).toBe(1);
    expect(plan.toRefresh.some((r) => (r.from as UiAutoNoteItem).lid === "mine")).toBe(false);
    expect(plan.toRemove.some((r) => (r as UiAutoNoteItem).lid === "mine")).toBe(false);
    const after = applySafeAutoNotes(list, makeInserted);
    const still = after.find((x) => x.lid === "mine")!;
    expect(still.title).toBe(canonical + " — custom text");
    expect(still.origin).toBe(AUTO_ORIGIN);
  });
});

describe("conflict resolution", () => {
  it("keepMine converts the edited note to a manual note (no longer flagged)", () => {
    const canonical = dTitle([activity(1, "Baku"), activity(2, "Ganja")], 1);
    const edited = autoNote(1, canonical + " x", canonical, "c");
    const [row] = keepMineAutoNote([edited], "c");
    expect(row.origin).toBe(MANUAL_ORIGIN);
    expect(row.autoHash).toBeNull();
  });

  it("useAuto restamps the note with the derived title + a pristine auto fingerprint", () => {
    const canonical = dTitle([activity(1, "Baku"), activity(2, "Ganja")], 1);
    const edited = autoNote(1, canonical + " x", canonical, "c");
    const desired = { dayNo: 1, role: "overnight" as const, title: canonical, hash: computeAutoHash(canonical) };
    const [row] = adoptAutoNote([edited], "c", desired);
    expect(row.title).toBe(canonical);
    expect(row.origin).toBe(AUTO_ORIGIN);
    expect(row.autoHash).toBe(computeAutoHash(canonical));
  });
});
