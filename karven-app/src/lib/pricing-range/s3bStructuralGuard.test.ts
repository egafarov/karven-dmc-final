import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// Source-pin the S3b structural guarantees: the feature is PURE + ADDITIVE, it persists NOTHING,
// writes NO snapshot, and it does NOT alter the pricing engine / quote snapshot / reservation
// truth. We check for IMPORTS and WRITE calls (not the bare word "snapshot", which appears in the
// explanatory "we do NOT touch it" comments).

const read = (...p: string[]) => readFileSync(join(process.cwd(), "src", ...p), "utf8");
const SNAP_IMPORT = "lib/quote/snapshot";

describe("S3b structural guard — pure, additive, NO persistence / NO snapshot / NO engine change", () => {
  const libFiles = ["dateRange.ts", "deriveHotelDateRanges.ts", "mergeAdjacent.ts", "buildDerivationInput.ts", "rangeHotelCost.ts"];

  it("the S3b pricing-range lib is PURE — no supabase / snapshot-module / save-action / DB-write", () => {
    for (const f of libFiles) {
      const src = read("lib", "pricing-range", f);
      for (const forbidden of ["supabase", "createClient", SNAP_IMPORT, "saveQuotation", "/actions", ".insert(", ".upsert(", ".delete("]) {
        expect(src, `${f} must not contain "${forbidden}"`).not.toContain(forbidden);
      }
    }
  });

  it("the S3b preview panel writes NOTHING — no supabase / save action / snapshot module", () => {
    const panel = read("components", "pricing-range", "DateRangePreviewPanel.tsx");
    for (const forbidden of ["supabase", "createClient", "saveQuotation", "/actions", SNAP_IMPORT, ".insert(", ".upsert("]) {
      expect(panel, `panel must not contain "${forbidden}"`).not.toContain(forbidden);
    }
  });

  it("the pricing ENGINE is untouched by S3b (no dependency on pricing-range; legacy surface intact)", () => {
    const engine = read("lib", "pricing", "engine.ts");
    expect(engine).not.toContain("pricing-range");
    expect(engine).toContain("export function sellLocal"); // legacy engine surface byte-markers
    expect(engine).toContain("export function netCost");
    expect(engine).toContain("export function hotelAgg");
  });

  it("the quote SNAPSHOT stays independent of the pricing-range derivation lib (S3c-1 persists via lib/quote/saleRanges, NOT pricing-range)", () => {
    const snap = read("lib", "quote", "snapshot.ts");
    expect(snap).not.toContain("pricing-range");        // snapshot never imports the derivation lib
    expect(snap).not.toContain("commercialDateRanges"); // the agreed additive key is `saleRanges`, not this
    expect(snap).toContain("saleRanges");               // S3c-1: additive-optional persisted approval key
  });

  it("the RESERVATION truth layer is untouched by S3b", () => {
    expect(read("lib", "reservation", "truth.ts")).not.toContain("pricing-range");
  });
});
