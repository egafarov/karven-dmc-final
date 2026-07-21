// S4b / LEG-011 — source-pin for the Constructor auto-notes CONFIRMATION UI wiring. The client is a
// large async component, so no render (mirrors autoNotesWiring.test.ts / reservationProfitVisibility.test.ts).
// The apply/merge BEHAVIOUR is unit-tested in lib/constructor/autoNotesUi.test.ts; this file pins that the
// UI is wired to that pure logic SAFELY: safe buckets only, conflicts need explicit per-note choices,
// human edits protected, auto chip + return hint present, and provenance threaded from the server row.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const client = readFileSync(resolve(HERE, "ConstructorClient.tsx"), "utf8");
const panel = readFileSync(resolve(HERE, "AutoNotesPanel.tsx"), "utf8");

describe("ConstructorClient threads provenance + mounts the panel", () => {
  it("surfaces origin/auto_hash from the server row into the editable list", () => {
    expect(client).toMatch(/origin:\s*string;\s*auto_hash:\s*string \| null/); // SrvItem type
    expect(client).toContain('origin: i.origin ?? "manual"');
    expect(client).toContain("autoHash: i.auto_hash ?? null");
  });
  it("renders AutoNotesPanel wired to the list + a dirty-marking applier", () => {
    expect(client).toContain('import AutoNotesPanel from "./AutoNotesPanel"');
    expect(client).toMatch(/<AutoNotesPanel[^>]*list=\{list\}[^>]*onList=\{applyAutoNotes\}/);
    expect(client).toContain("const applyAutoNotes = (next: UiAutoNoteItem[]) => { setList(next as Local[]); setDirty(true); }");
  });
  it("keeps auto notes out of the 06:00-20:00 grid and shows them with an auto chip", () => {
    expect(client).toContain('dayTimeline = dayItems.filter((i) => i.origin !== "auto")');
    expect(client).toContain('dayAutoNotes = dayItems.filter((i) => i.origin === "auto")');
    expect(client).toMatch(/isUneditedAuto\(p\)/);
    expect(client).toContain("auto·edited");
  });
});

describe("AutoNotesPanel applies only safe buckets + explicit conflict choices", () => {
  it("uses the pure engine/ui helpers (no bespoke merge logic in the component)", () => {
    expect(panel).toContain("computeUiAutoNotePlan");
    expect(panel).toContain("applySafeAutoNotes");
  });
  it("bulk-applies ONLY insert/refresh/remove via applySafeAutoNotes — never conflicts", () => {
    expect(panel).toMatch(/onClick=\{applySafe\}/);
    expect(panel).toContain("applySafeAutoNotes(list, makeInserted)");
    expect(panel).toMatch(/plan\.conflicts\.filter/); // conflicts iterated separately, never bulk-applied
  });
  it("offers Keep mine / Use auto / Dismiss per conflict (human edits never silently overwritten)", () => {
    expect(panel).toContain("keepMineAutoNote");
    expect(panel).toContain("adoptAutoNote");
    expect(panel).toContain("Keep mine");
    expect(panel).toContain("Use auto");
    expect(panel).toContain("Dismiss");
  });
  it("shows the advisory return-note hint and never auto-applies silently", () => {
    expect(panel).toContain("returnHint");
    expect(panel).toContain("Save draft"); // applying does not persist; operator saves explicitly
  });
});
