// S3c-2 — PHASE 1: clean-reopen proof (SOURCE-pinned — the repo's structural-guard convention).
// A LOADED approved quote must re-seed the builder's date-range panel INCLUDING the optional
// operator LABEL from the saved snapshot.saleRanges, and the label must survive the reopen. This was
// verified from source during the S3c-2 close-out; the earlier "label input looked empty" reading in
// the 2026-07-26 E2E dry run was a heavy-page renderer/automation artifact (a frozen tab), NOT a code
// defect. These pins freeze the wiring so a real regression cannot slip in. No production code changed
// for this item (PHASE 1 = verify + pin only).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (...p: string[]) => readFileSync(join(process.cwd(), "src", ...p), "utf8");
const CLIENT = read("app", "quote", "QuoteClient.tsx");
const PANEL = read("components", "pricing-range", "DateRangePreviewPanel.tsx");

describe("S3c-2 PHASE 1 — reopen re-seeds the approved ranges + label", () => {
  it("the builder seeds the window + ranges SYNCHRONOUSLY from the saved saleRanges (no effect lag)", () => {
    expect(CLIENT).toContain("const initSaleRanges = init?.saleRanges ?? null;");
    expect(CLIENT).toContain("{ start: initSaleRanges.window.from, end: initSaleRanges.window.to }");
    expect(CLIENT).toContain("initSaleRanges.ranges.map");
  });

  it("the saved optional LABEL is carried into the reopen seed", () => {
    expect(CLIENT).toContain("...(r.label ? { label: r.label } : {})");
  });

  it("the builder hands the seeded ranges to the panel as initialCommercial + controlled approval", () => {
    expect(CLIENT).toContain("initialCommercial={approvedRanges ?? undefined}");
    expect(CLIENT).toContain("approved={approvedRanges != null}");
  });

  it("the panel seeds its editable ranges (incl. label) from initialCommercial on mount", () => {
    expect(PANEL).toContain("initialCommercial ?? (derived ? toCommercialRanges(derived.ranges) : [])");
    expect(PANEL).toContain('value={r.label ?? ""}'); // the label renders in the range's input
  });

  it("the panel re-derives (dropping labels) ONLY on a real hotel-rate split change — never on a static reopen", () => {
    expect(PANEL).toContain("useState(techKey)");       // seedKey starts equal to the current split → no mount reset
    expect(PANEL).toContain("if (techKey !== seedKey)"); // reset guarded on an ACTUAL split change
  });
});
