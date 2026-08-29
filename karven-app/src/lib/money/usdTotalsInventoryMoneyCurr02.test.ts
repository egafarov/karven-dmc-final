/**
 * MONEYCURR-02 (PR A) — the hand-off ledger for PR B.
 *
 * THIS FILE FIXES NOTHING. It is the opposite: it writes down, executably, that the real money
 * conversion paths are STILL wrong at this commit, so that "the currency model landed" can never
 * be mistaken for "the totals are correct". PR A ships a model; PR B moves the paths onto it.
 *
 * Every path below still converts with `amount / (fx[currency] ?? 1)` — the fallback that counts
 * an unconvertible amount at face value as dollars. The assertions here PIN THAT FACT. When PR B
 * migrates a path, its assertion here fails, and that failure is the reminder to strike the path
 * off this ledger. A green run of this file means the work is still outstanding, not done.
 *
 * SEPARATELY: the quote-time paths are recorded as OUT OF SCOPE, not as correct. They use the
 * same `?? 1`, but against a quotation's own frozen FX table with a currency chosen from a
 * constrained picker, which is different semantics from valuing actuals. They need their own
 * audit; nothing here blesses them.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
const read = (rel: string): string => readFileSync(resolve(SRC, rel), "utf8").replace(/\r\n/g, "\n");

/** The `?? 1` fallback, in any of the spellings the repo uses. */
const FALLBACK = /\?\?\s*1\s*\)/;

/** PR B's queue. Each entry: the file, what it values, and how many fallbacks it still carries. */
const PR_B_PATHS: { file: string; values: string; fallbacks: number }[] = [
  { file: "lib/reservation/pl.ts", values: "reservation P&L, AP, supplier balances", fallbacks: 1 },
  { file: "lib/reservation/optionals.ts", values: "Optional Tours & Extras totals", fallbacks: 1 },
  { file: "lib/reservation/guidecash.ts", values: "Guide Cash Float totals", fallbacks: 1 },
  { file: "lib/reservation/costsheet.ts", values: "the reservation cost sheet", fallbacks: 1 },
  { file: "lib/optional/catalog.ts", values: "optional catalogue pricing", fallbacks: 1 },
  { file: "app/reservations/[id]/ReservationDetailClient.tsx", values: "supplier-payment total, cost-line and draft USD cells, commission USD cells", fallbacks: 4 },
];

/** Consumers that read those aggregates and will need the bucket/warning treatment in PR B. */
const PR_B_CONSUMERS = [
  "app/reports/page.tsx",
  "app/reservations/[id]/page.tsx",
  "lib/reports/exportCsv.ts",
];

/** Quote-time. Out of scope for PR A and PR B; recorded, not endorsed. */
const QUOTE_TIME_OUT_OF_SCOPE = [
  "lib/pricing/engine.ts",
  "app/quote/QuoteClient.tsx",
];

describe("MONEYCURR-02 §inventory — the paths PR B must migrate are STILL unmigrated", () => {
  for (const p of PR_B_PATHS) {
    it(`${p.file} still counts an unconvertible amount as dollars (${p.values})`, () => {
      const src = read(p.file);
      const hits = (src.match(/\?\?\s*1\s*\)/g) ?? []).length;
      expect(FALLBACK.test(src), `${p.file}: the fallback is gone — strike it off this ledger`).toBe(true);
      expect(hits, `${p.file}: fallback count changed; re-count and update the ledger`).toBe(p.fallbacks);
    });
  }

  it("the ledger names nine fallbacks across six files — the number PR B has to reach zero", () => {
    const total = PR_B_PATHS.reduce((s, p) => s + p.fallbacks, 0);
    expect(total).toBe(9);
    expect(PR_B_PATHS).toHaveLength(6);
  });

  it("the consumers that render those aggregates are named for PR B", () => {
    for (const f of PR_B_CONSUMERS) expect(read(f).length, f).toBeGreaterThan(0);
  });

  it("this ledger does NOT claim any path is fixed", () => {
    const self = read("lib/money/usdTotalsInventoryMoneyCurr02.test.ts");
    expect(self).toContain("THIS FILE FIXES NOTHING");
  });
});

describe("MONEYCURR-02 §scope — PR A changed the model and nothing else", () => {
  it("pl.ts is untouched: costLineUSD still returns a plain number and still has its fallback", () => {
    const pl = read("lib/reservation/pl.ts");
    expect(pl).toContain("export const costLineUSD = (l: CostLine, fx: FxTable): number =>");
    expect(pl, "PR A must not have introduced the null-answer here — that is PR B").not.toContain("number | null");
    expect(FALLBACK.test(pl)).toBe(true);
  });

  it("no screen, action, export or RPC imports the new model yet", () => {
    for (const f of [...PR_B_PATHS.map((p) => p.file), ...PR_B_CONSUMERS]) {
      const src = read(f);
      expect(src, `${f} must not import usdTotals in PR A`).not.toContain("money/usdTotals");
      expect(src, `${f} must not import the new guards in PR A`).not.toMatch(/parseSupplierCurrency|supplierCurrencyRefusal|usdTotal\(/);
    }
  });

  it("this ledger reads the repository, it does not import the new model", () => {
    // Checked on the IMPORT LINES only: the module's name appears in this file's own prose and
    // assertions, so a whole-text search would always match itself.
    const importLines = read("lib/money/usdTotalsInventoryMoneyCurr02.test.ts")
      .split("\n").filter((l) => /^\s*import\b/.test(l));
    expect(importLines.some((l) => l.includes("usdTotals"))).toBe(false);
    expect(importLines.some((l) => l.includes("currencies"))).toBe(false);
  });

  it("no migration was added by PR A", () => {
    expect(() => read("../supabase/migrations/0085_currency_shape_guard.sql")).toThrow();
  });
});

describe("MONEYCURR-02 §out-of-scope — quote-time FX is recorded, not blessed", () => {
  for (const f of QUOTE_TIME_OUT_OF_SCOPE) {
    it(`${f} keeps its quote-time behaviour, unexamined by this slice`, () => {
      const src = read(f);
      expect(FALLBACK.test(src), `${f}: quote-time behaviour changed without an audit`).toBe(true);
    });
  }

  it("their semantics are different from valuing actuals, and that difference is written down", () => {
    const self = read("lib/money/usdTotalsInventoryMoneyCurr02.test.ts");
    expect(self).toContain("OUT OF SCOPE, not as correct");
    expect(self).toContain("They need their own");
    expect(self).toContain("nothing here blesses them");
  });
});
