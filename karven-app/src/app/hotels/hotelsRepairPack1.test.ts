// alpha Repair Pack 1 — source-pin (same style as directReservationUi.test.ts). These screens
// need Next/Supabase runtime context, so we pin the source of the no-migration UI fixes:
//   * hotel rate money inputs + constructor nights use the shared <NumberField> (clearable, no
//     "can't delete the leading 0" trap) instead of value={x ?? 0} + parseFloat(...) || 0;
//   * hotel default + rate currency are a constrained <select> from the centralized list,
//     never a free-text input;
//   * the constructor shows days (= nights + 1) next to the nights input.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (rel: string) => readFileSync(resolve(HERE, rel), "utf8");
const stripComments = (src: string) => src.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, "");

describe("alpha Repair Pack 1 — HotelsManager data-entry", () => {
  const src = stripComments(read("./HotelsManager.tsx"));

  it("imports the shared NumberField and the centralized currency list", () => {
    expect(src).toContain('import NumberField from "@/components/ui/NumberField"');
    expect(src).toContain('import { currencyOptions, currencyValue } from "@/lib/money/currencies"');
  });

  it("rate money inputs use NumberField — the buggy free-typed money pattern is gone", () => {
    expect(src).toContain("value={rf.single} onChange={(v) => setRf({ ...rf, single: v ?? 0 })}");
    expect(src).toContain("value={rf.doubleSuppl} onChange={(v) => setRf({ ...rf, doubleSuppl: v ?? 0 })}");
    expect(src).toContain("value={rf.extraBed} onChange={(v) => setRf({ ...rf, extraBed: v ?? 0 })}");
    expect(src).not.toContain("parseFloat(e.target.value) || 0");
  });

  it("currency is a constrained select from the shared list, not a free-text input", () => {
    expect(src).toContain("currencyOptions(f.currency).map");
    expect(src).toContain("currencyOptions(rf.currency).map");
    // the select value is trim + case-normalized (via currencyValue) so a whitespace/lowercase
    // legacy code still matches its option and is never misrepresented as USD or overwritten.
    expect(src).toContain("value={currencyValue(f.currency)}");
    expect(src).toContain("value={currencyValue(rf.currency)}");
    expect(src).not.toContain("Default currency<input");
    expect(src).not.toContain("Currency<input value={rf.currency");
  });

  it("clamps negative hotel rate money values to >= 0 at save time", () => {
    expect(src).toContain("Math.max(0, rf.single ?? 0)");
    expect(src).toContain("Math.max(0, rf.doubleSuppl ?? 0)");
    expect(src).toContain("Math.max(0, rf.extraBed ?? 0)");
  });
});

describe("alpha Repair Pack 1 — Constructor nights/days clarity", () => {
  const src = stripComments(read("../constructor/ConstructorClient.tsx"));

  it("shows days (= nights + 1) next to the nights input via the existing helper", () => {
    expect(src).toContain("daysFromNights(nf.nights)");
    expect(src).toContain("days (nights + 1)");
  });

  it("nights inputs use the shared NumberField", () => {
    expect(src).toContain('import NumberField from "@/components/ui/NumberField"');
    expect(src).toContain("value={nf.nights} onChange={(v) => setNf({ ...nf, nights: v ?? 0 })}");
  });
});
