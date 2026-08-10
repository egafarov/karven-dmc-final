// SETTINGS-COMMERCIAL-01 (UI-clarity task, no migration, 2026-08-10) — Settings →
// Quotation commercial defaults. The ladder editor rendered two unlabelled numeric columns
// after Vehicle; their meaning lived only in placeholder text, which disappears the moment
// an operator types a value, so a filled ladder presented two anonymous money fields.
//
// This file pins three things: (a) both money columns carry VISIBLE header text, (b) each
// header sits over the input it names — the column widths are READ OUT of the row source,
// never restated by hand, so an input width change without a header change fails here, and
// (c) nothing else on this money screen moved with the labels: the canonical eight-row
// ladder, the reset path, the save path and the pricing model are all unchanged.
//
// CommercialDefaultsManager is a "use client" component with hooks, so it cannot be
// imported under the node test environment. Same source-pin approach as
// tierVehicleLabelClarity.test / paxTierAuthoringS3.test. Every "the file does / does not
// say X" claim runs against COMMENT-STRIPPED source, so prose in a code comment can never
// stand in for shipped markup.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { GLOBAL_PAX_TIER_LADDER } from "../../lib/pricing/paxTiers";
import { DEFAULT_TIERS } from "../../lib/settings/config";
import { VEH_CAP } from "../../lib/pricing/engine";

const read = (...p: string[]) =>
  readFileSync(join(process.cwd(), "src", ...p), "utf8").replace(/\r\n/g, "\n");

// Built from string sources on purpose: brace-heavy patterns as regex literals trip
// no-useless-escape on some configs, and this repo ships at a zero-new-warning baseline.
const JSX_COMMENT = new RegExp("\\{\\s*/\\*[\\s\\S]*?\\*/\\s*\\}", "g");
const BLOCK_COMMENT = new RegExp("/\\*[\\s\\S]*?\\*/", "g");
const LINE_COMMENT = new RegExp("(^|[^:])//[^\\n]*", "gm");

const stripComments = (src: string) =>
  src.replace(JSX_COMMENT, " ").replace(BLOCK_COMMENT, " ").replace(LINE_COMMENT, "$1");

const RAW = read("app", "settings", "CommercialDefaultsManager.tsx");
const CODE = stripComments(RAW);

// The header row and its cells.
const headerMatch = CODE.match(/<div aria-hidden="true" className="([^"]*)">([\s\S]*?)<\/div>/);
const headerClass = headerMatch?.[1] ?? "";
const headerInner = headerMatch?.[2] ?? "";
const headerCells = [...headerInner.matchAll(/<span className="([^"]*)">([^<]*)<\/span>/g)]
  .map((m) => ({ cls: m[1], text: m[2] }));

// The five per-row controls, in DOM order, each with the width it actually renders at and
// the field its aria-label names. This is the other half of the alignment pin.
const ROW_CONTROL = new RegExp(
  'className=\\{inp \\+ " (w-\\d+)[^"]*"\\}\\s*aria-label=\\{`Tier \\$\\{i \\+ 1\\} ([a-z ]+)`\\}',
  "g",
);
const rowControls = [...CODE.matchAll(ROW_CONTROL)].map((m) => ({ width: m[1], field: m[2] }));

const widthOf = (cls: string) => cls.match(/\bw-\d+\b/)?.[0] ?? "";

const CANONICAL_LADDER = [
  { pax: 40, veh: "bus", pct: 11, pp: 0, note: "Coach" },
  { pax: 35, veh: "bus", pct: 11.5, pp: 0, note: "Coach" },
  { pax: 30, veh: "bus", pct: 12, pp: 0, note: "Coach" },
  { pax: 25, veh: "bus", pct: 13, pp: 0, note: "Coach" },
  { pax: 20, veh: "midi", pct: 14, pp: 0, note: "Midi" },
  { pax: 15, veh: "midi", pct: 15, pp: 0, note: "Midi" },
  { pax: 10, veh: "midi", pct: 16, pp: 0, note: "Midi" },
  { pax: 10, veh: "sprinter", pct: 17, pp: 0, note: "Sprinter" },
];

/* ---- 1. the harness itself is not vacuous ---- */
describe("SETTINGS-COMMERCIAL-01 — source-pin harness", () => {
  it("comment stripping keeps the shipped code intact", () => {
    expect(CODE).toContain("saveCommercialDefaults");
    expect(CODE).toContain("DEFAULT_TIERS");
    expect(CODE.length).toBeGreaterThan(2000);
  });
  it("comment stripping really removes comments (so prose can never satisfy a claim)", () => {
    expect(RAW).toContain("P1-A2/S2");
    expect(CODE).not.toContain("P1-A2/S2");
  });
  it("the header row and all five row controls were located", () => {
    expect(headerMatch).not.toBeNull();
    expect(headerCells).toHaveLength(5);
    expect(rowControls).toHaveLength(5);
  });
});

/* ---- 2. both money columns are labelled, visibly ---- */
describe("SETTINGS-COMMERCIAL-01 — the two markup columns carry visible headers", () => {
  it("the percentage column is labelled Markup %", () => {
    expect(CODE).toContain(">Markup %<");
  });
  it("the fixed per-person column is labelled Markup / PP", () => {
    expect(CODE).toContain(">Markup / PP<");
  });
  it("the header row names every column, in render order", () => {
    expect(headerCells.map((c) => c.text)).toEqual([
      "Label", "Pax", "Vehicle", "Markup %", "Markup / PP",
    ]);
  });
  it("there is exactly one header row (no duplicate emitted per tier)", () => {
    expect(CODE.match(/aria-hidden="true"/g) ?? []).toHaveLength(1);
    expect(CODE.indexOf('aria-hidden="true"')).toBeLessThan(CODE.indexOf("{rows.map("));
  });
});

/* ---- 3. each header actually sits over the input it names ---- */
describe("SETTINGS-COMMERCIAL-01 — headers align with their own columns", () => {
  it("the five row controls are label, pax, vehicle, markup pct, markup pp", () => {
    expect(rowControls.map((c) => c.field)).toEqual([
      "label", "pax", "vehicle", "markup pct", "markup pp",
    ]);
  });
  it("every header cell repeats its own input's width class", () => {
    expect(headerCells.map((c) => widthOf(c.cls))).toEqual(rowControls.map((c) => c.width));
  });
  it("Markup % heads the markup-pct input and Markup / PP heads the markup-pp input", () => {
    expect(headerCells[3].text).toBe("Markup %");
    expect(rowControls[3].field).toBe("markup pct");
    expect(headerCells[4].text).toBe("Markup / PP");
    expect(rowControls[4].field).toBe("markup pp");
  });
});

/* ---- 4. the headers cannot overlap or mislead at narrow widths ---- */
describe("SETTINGS-COMMERCIAL-01 — responsive behaviour", () => {
  it("the header row is hidden by default and shown only from md up", () => {
    expect(headerClass).toContain("hidden");
    expect(headerClass).toContain("md:flex");
  });
  it("it is NOT shown at sm — the editor row already wraps below a ~676px viewport", () => {
    expect(headerClass).not.toContain("sm:flex");
  });
  it("header cells are fixed width and never wrap, so columns cannot drift", () => {
    expect(headerCells.every((c) => /\bshrink-0\b/.test(c.cls))).toBe(true);
    expect(headerCells[3].cls).toContain("whitespace-nowrap");
    expect(headerCells[4].cls).toContain("whitespace-nowrap");
  });
  it("headers render at the MEASURED 10px, not 11px", () => {
    // Measured in headless Chromium across the common UI fallbacks: at 11px the longest
    // header ("Markup %") is 70.3px inside a 72px content box — 1.7px of slack, i.e. it
    // overflows into the next header on any machine with a slightly wider font. 10px
    // leaves 8.1px. This is a correctness pin, not a style preference.
    expect(headerClass).toContain("text-[10px]");
    expect(headerClass).not.toContain("text-[11px]");
  });
  it("the header row is inert — no handlers, no computed content", () => {
    expect(headerInner).not.toContain("onChange");
    expect(headerInner).not.toContain("{");
  });
});

/* ---- 5. no value moved with the labels ---- */
describe("SETTINGS-COMMERCIAL-01 — default ladder unchanged", () => {
  it("the canonical global ladder still holds exactly these eight rows, in this order", () => {
    expect(GLOBAL_PAX_TIER_LADDER).toEqual(CANONICAL_LADDER);
  });
  it("Settings still seeds from that very ladder object", () => {
    expect(DEFAULT_TIERS).toBe(GLOBAL_PAX_TIER_LADDER);
  });
});

/* ---- 6. reset and save still do exactly what they did ---- */
describe("SETTINGS-COMMERCIAL-01 — editor behaviour unchanged", () => {
  it("reset still restores the built-in ladder", () => {
    expect(CODE).toContain("setRows(toRows(DEFAULT_TIERS))");
    expect(CODE).toContain("Reset to built-in defaults");
  });
  it("save still posts leaders + tiers through the existing server action", () => {
    expect(CODE).toContain("await saveCommercialDefaults({ leaders: parseInt(ldr, 10), tiers: tiersOut })");
    expect(CODE).toContain("Save commercial defaults");
  });
  it("the same-group transport-option explanation survives (tierVehicleLabelClarity guard)", () => {
    expect(CODE).toContain("transport options");
    expect(CODE).toContain("one 10+1 group, not two separate tiers");
  });
});

/* ---- 7. nothing pricing-related was touched ---- */
describe("SETTINGS-COMMERCIAL-01 — no pricing or math change", () => {
  it("Settings still pulls Tier as a TYPE only — no pricing function reaches this screen", () => {
    expect(CODE).toContain('import type { Tier } from "@/lib/pricing/engine"');
    expect(CODE).not.toMatch(/^import \{[^}]*\} from "@\/lib\/pricing\/engine";/m);
  });
  it("vehicle capacities are untouched", () => {
    expect(VEH_CAP).toEqual({ sedan: 4, sprinter: 14, midi: 32, bus: 55 });
  });
  it("the editor still only coerces the tier fields, never computes them", () => {
    // MINOR-1 (Revisor, PR #135). These were PREFIX matches: "pct: parseFloat(r.pct)" is still
    // contained in "pct: parseFloat(r.pct) / 100", so a scaling bug on a markup percentage — the
    // exact class of defect this assertion exists to catch — sailed straight through it. Two
    // independent guards now, because either alone has a blind spot.
    //
    // 1. TERMINATED pins. The trailing comma is what makes them exact: nothing can be appended to
    //    the coerced value without breaking the match.
    expect(CODE).toContain("pax: parseInt(r.pax, 10),");
    expect(CODE).toContain("pct: parseFloat(r.pct),");
    expect(CODE).toContain("pp: parseFloat(r.pp) || 0,");

    // 2. STRUCTURAL guard over the whole coercion, which does not depend on punctuation surviving a
    //    reformat: the object that becomes a Tier row must contain no arithmetic at all. Settings
    //    stores what the operator typed; every calculation belongs to lib/pricing.
    const at = CODE.indexOf("const tiersOut: Tier[] = rows.map(");
    expect(at, "the coercion must still be built here").toBeGreaterThan(-1);
    const coercion = CODE.slice(at, CODE.indexOf("}));", at) + 4);
    expect(coercion, "sanity: the slice really is the coercion").toContain("parseFloat(r.pct)");
    expect(coercion, "no arithmetic may touch a tier value in Settings").not.toMatch(/[*/+-]/);
  });
});
