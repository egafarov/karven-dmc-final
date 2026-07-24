// alpha Repair Pack 2 — source-pin (same style as alphaRepairPack1c.test.ts). Completes the P1.2
// currency-dropdown rollout that RP1 shipped on hotels: the remaining free-text supplier/catalog
// currency <input>s (restaurant menu, landmark entrance-fee + museum-guide, extra-service cost,
// guide rate + landmark combo) are now controlled <select>s built from the shared
// currencyOptions(current) / currencyValue(current) helpers + SUPPLIER_CURRENCIES. Stored values
// stay plain text and a legacy code stays selectable (currencyOptions surfaces it first) — no schema,
// no pricing/sales-currency logic. The landmark COMBO currency was folded in by a pre-merge addendum.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (rel: string) => readFileSync(resolve(HERE, rel), "utf8");
const stripComments = (src: string) => src.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, "");

describe("alpha Repair Pack 2 — restaurant menu currency is a controlled select", () => {
  const src = stripComments(read("./restaurants/RestaurantsClient.tsx"));

  it("imports the shared currency helpers", () => {
    expect(src).toContain('import { currencyOptions, currencyValue } from "@/lib/money/currencies"');
  });

  it("the menu currency is a select from the shared list, not a free-text input", () => {
    expect(src).toContain("value={currencyValue(f.currency)}");
    expect(src).toContain("currencyOptions(f.currency).map");
    expect(src).not.toContain("Currency<input value={f.currency");
  });
});

describe("alpha Repair Pack 2 — landmark entrance-fee + museum-guide currency are selects", () => {
  const src = stripComments(read("./landmarks/LandmarksClient.tsx"));

  it("imports the shared currency helpers", () => {
    expect(src).toContain('import { currencyOptions, currencyValue } from "@/lib/money/currencies"');
  });

  it("entrance-fee currency is a shared-list select", () => {
    expect(src).toContain("value={currencyValue(form.currency)}");
    expect(src).toContain("currencyOptions(form.currency).map");
  });

  it("museum-guide currency is a shared-list select that keeps its disabled binding", () => {
    expect(src).toContain("value={currencyValue(form.museumGuideCurrency)}");
    expect(src).toContain("currencyOptions(form.museumGuideCurrency).map");
    expect(src).toContain("disabled={!form.museumGuideRequired}");
  });

  it("the combo currency is also a shared-list select (folded in by the pre-merge addendum)", () => {
    expect(src).toContain("value={currencyValue(f.currency)}");
    expect(src).toContain("currencyOptions(f.currency).map");
    expect(src).not.toContain('value={f.currency ?? ""}');
  });
});

describe("alpha Repair Pack 2 — extra-service cost currency is a controlled select", () => {
  const src = stripComments(read("./extra-services/ExtraServicesClient.tsx"));

  it("imports the shared currency helpers and routes the cost currency through a select", () => {
    expect(src).toContain('import { currencyOptions, currencyValue } from "@/lib/money/currencies"');
    expect(src).toContain("value={currencyValue(f.currency)}");
    expect(src).toContain("currencyOptions(f.currency).map");
    expect(src).not.toContain("Currency<input value={f.currency");
  });
});

describe("alpha Repair Pack 2 — guide rate currency is a controlled select", () => {
  const src = stripComments(read("./guides/GuidesClient.tsx"));

  it("imports the shared currency helpers and routes the rate currency through a select", () => {
    expect(src).toContain('import { currencyOptions, currencyValue } from "@/lib/money/currencies"');
    expect(src).toContain("value={currencyValue(rf.currency)}");
    expect(src).toContain("currencyOptions(rf.currency).map");
    expect(src).not.toContain('value={rf.currency ?? ""}');
  });
});
