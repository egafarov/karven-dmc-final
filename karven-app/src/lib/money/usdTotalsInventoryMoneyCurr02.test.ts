/**
 * MONEYCURR-02 → MONEYCURR-04 — THE HAND-OFF LEDGER, NOW CLOSED.
 *
 * WHAT THIS FILE USED TO SAY, and why it said it. PR A shipped a currency model and wired it to
 * nothing. This file existed to write down, executably, that the real conversion paths were STILL
 * wrong at that commit, so "the currency model landed" could never be mistaken for "the totals are
 * correct". Its own header read "THIS FILE FIXES NOTHING", and every assertion in it PINNED the
 * presence of `amount / (fx[currency] ?? 1)` — the fallback that counts an unconvertible amount at
 * face value as dollars. It was designed to FAIL the moment PR B migrated a path. It did.
 *
 * WHAT IT SAYS NOW. PR B (MONEYCURR-04) migrated every actuals-side path onto the model, so the
 * ledger is inverted: each entry asserts the fallback is GONE and the model is in. The outstanding
 * count is zero, and the file that used to prove the work was pending now proves it is finished —
 * and would fail loudly if the fallback ever came back.
 *
 * THE LEDGER WAS WRONG ABOUT ITS OWN SIZE, and that is recorded rather than quietly corrected. It
 * named NINE fallbacks across six files. There was a TENTH, in lib/reservation/direct.ts, spelled
 * `rate = … : 1` instead of `?? 1` and documented as a tolerance ("unknown currency → as-USD, same
 * tolerance as pl.ts costLineUSD"). A search for one spelling could never have found it. It valued
 * the REVENUE of a direct reservation — the one kind of booking that reaches the money screens with
 * no quotation behind it — and it is migrated here too.
 *
 * STILL OUT OF SCOPE, STILL NOT BLESSED: the quote-time paths. They use the same `?? 1`, but
 * against a quotation's own frozen FX table with a currency chosen from a constrained picker, which
 * is different semantics from valuing actuals. They need their own audit. Nothing here says they
 * are correct, and this file fails if their behaviour changes without one.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { resolve, dirname, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
const read = (rel: string): string => readFileSync(resolve(SRC, rel), "utf8").replace(/\r\n/g, "\n");
/** CODE ONLY. Every migrated file QUOTES the fallback it removed, in a comment, so a reader can
 *  see what changed and why — and a naive text scan would then report the defect as still present
 *  in the very files that fixed it. Line comments are stripped before block comments, because the
 *  reverse order leaves a `//` inside a `/* … *\/` to be matched again. */
const code = (rel: string): string => read(rel).replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, "");
const codeOf = (text: string): string => text.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, "");

/** The `?? 1` fallback, in any of the spellings the repo uses. */
const FALLBACK = /\?\?\s*1\s*\)/;

/** The MONEY fallback specifically: a rate looked up on an FX table and defaulted to one. This is
 *  narrower than FALLBACK on purpose — `minPax ?? 1` and `dayNo ?? 1` are not money and must not be
 *  swept into a currency ledger. */
const FX_FALLBACK = /\bfx\s*(\?\.)?\s*\[[^\]]*\]\s*\?\?\s*1/;

/** PR B's queue, now settled. `fallbacks` is what each file carried BEFORE this slice; every one of
 *  them is asserted gone below. */
const MIGRATED_PATHS: { file: string; values: string; fallbacksBefore: number }[] = [
  { file: "lib/reservation/pl.ts", values: "reservation P&L, AP, supplier balances", fallbacksBefore: 1 },
  { file: "lib/reservation/optionals.ts", values: "Optional Tours & Extras totals", fallbacksBefore: 1 },
  { file: "lib/reservation/guidecash.ts", values: "Guide Cash Float totals", fallbacksBefore: 1 },
  { file: "lib/reservation/costsheet.ts", values: "the reservation cost sheet", fallbacksBefore: 1 },
  { file: "lib/optional/catalog.ts", values: "optional catalogue pricing", fallbacksBefore: 1 },
  { file: "app/reservations/[id]/ReservationDetailClient.tsx", values: "supplier-payment total, cost-line and draft USD cells, commission USD cells", fallbacksBefore: 4 },
  // THE TENTH, missed by the original inventory because it was spelled differently.
  { file: "lib/reservation/direct.ts", values: "direct-reservation revenue from service lines", fallbacksBefore: 1 },
];

/** Consumers that read those aggregates and now render the buckets and the warning. */
const MIGRATED_CONSUMERS = [
  "app/reports/page.tsx",
  "app/reservations/[id]/page.tsx",
  "lib/reports/exportCsv.ts",
];

/** Quote-time. Out of scope for PR A and PR B alike; recorded, not endorsed. */
const QUOTE_TIME_OUT_OF_SCOPE = [
  "lib/pricing/engine.ts",
  "app/quote/QuoteClient.tsx",
];

describe("MONEYCURR-04 §ledger — every actuals path is migrated, and the ledger says zero", () => {
  for (const p of MIGRATED_PATHS) {
    it(`${p.file} no longer counts an unconvertible amount as dollars (${p.values})`, () => {
      expect(FX_FALLBACK.test(code(p.file)), `${p.file}: the FX fallback is BACK — this is the defect returning`).toBe(false);
      expect(read(p.file), `${p.file}: migrated but not onto the shared model`).toContain("money/usdTotals");
    });
  }

  it("the outstanding actuals fallback count is ZERO — the number PR B had to reach", () => {
    const outstanding = MIGRATED_PATHS.filter((p) => FX_FALLBACK.test(code(p.file)));
    expect(outstanding.map((p) => p.file)).toEqual([]);
    // What the ledger used to owe: nine across six files, plus the tenth it had not found.
    expect(MIGRATED_PATHS.reduce((s, p) => s + p.fallbacksBefore, 0)).toBe(10);
    expect(MIGRATED_PATHS).toHaveLength(7);
  });

  it("NO actuals file anywhere in src still carries an FX fallback — only quote-time does", () => {
    // A whole-tree sweep, not a list. A list can only find the paths someone remembered; this is
    // what would have caught the tenth path on the first pass.
    const found: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = resolve(dir, name);
        if (statSync(p).isDirectory()) { walk(p); continue; }
        if (!/\.(ts|tsx)$/.test(name) || /\.test\.tsx?$/.test(name)) continue;
        if (FX_FALLBACK.test(codeOf(readFileSync(p, "utf8")))) found.push(relative(SRC, p).split(sep).join("/"));
      }
    };
    walk(SRC);
    expect(found.sort()).toEqual([...QUOTE_TIME_OUT_OF_SCOPE].sort());
  });

  it("and no equivalent fallback survives under a different spelling", () => {
    // The tenth path did not say `?? 1`; it said `… : 1`. Both are now the same refusal.
    const direct = code("lib/reservation/direct.ts");
    expect(direct).toContain("rateFor(saleCurrency, fx)");
    expect(direct).toContain("if (rate === null) return null;");
    expect(direct).not.toMatch(/\?\s*\(raw as number\)\s*:\s*1/);
    // "as-USD" survives in the PROSE, where it names the rule that was removed. It must not
    // survive in the code, which is the only place it could still be true.
    expect(direct).not.toContain("as-USD");
    expect(read("lib/reservation/direct.ts")).toContain("as-USD"); // the removed rule, quoted
  });

  it("this ledger no longer claims the work is pending", () => {
    const self = read("lib/money/usdTotalsInventoryMoneyCurr02.test.ts");
    expect(self).toContain("THE HAND-OFF LEDGER, NOW CLOSED");
    expect(self).toContain("The outstanding count is zero");
  });
});

describe("MONEYCURR-04 §shape — the paths answer with a refusal, not a number", () => {
  it("pl.ts: costLineUSD returns number | null and the aggregates carry their gaps", () => {
    const pl = read("lib/reservation/pl.ts");
    expect(pl).toContain("export const costLineUSD = (l: CostLine, fx: FxTable): number | null =>");
    expect(pl).toContain("export const sumCostUSD = (lines: CostLine[], fx: FxTable): UsdTotal =>");
    expect(pl).toContain("buckets: UntranslatedBucket[]");
  });

  it("every consumer renders the buckets rather than swallowing them", () => {
    for (const f of MIGRATED_CONSUMERS) {
      const src = read(f);
      expect(src, `${f} must reach the shared model`).toMatch(/money\/usdTotals|untranslatedAmounts/);
    }
    // The three screens say it in words, not only in data.
    expect(read("app/reports/page.tsx")).toContain("untranslatedWarning(");
    expect(read("app/reservations/[id]/ReservationDetailClient.tsx")).toContain("untranslatedWarning(");
    expect(read("lib/reports/exportCsv.ts")).toContain("Untranslated amounts");
  });
});

describe("MONEYCURR-04 §scope — PR B changed totals and displays, and nothing else", () => {
  it("no migration was added — 0085 remains free for PR C", () => {
    expect(() => read("../supabase/migrations/0085_currency_shape_guard.sql")).toThrow();
  });

  it("write validation is untouched: the catalogue actions still accept what they always did", () => {
    // PR C tightens the INPUTS. This slice must not have moved that work forward by accident, so
    // the two server actions that coerce a currency on write are pinned exactly as they were.
    for (const f of ["app/optionals/actions.ts", "app/extra-services/actions.ts"]) {
      expect(read(f), f).toContain('cap(input.currency, 8) || "USD"');
      expect(read(f), `${f} must not have gained a currency guard in PR B`).not.toMatch(/parseSupplierCurrency|SUPPLIER_CURRENCY_REFUSAL/);
    }
  });

  it("the legacy pickers are still frozen at five codes — AMD exposure is still PR C's", () => {
    const cur = read("lib/money/currencies.ts");
    expect(cur).toContain('export const LEGACY_PICKER_CURRENCIES = ["USD", "EUR", "AZN", "GEL", "TRY"] as const;');
    expect(cur).toContain("optionsFor(LEGACY_PICKER_CURRENCIES, current)");
  });
});

describe("MONEYCURR-04 §out-of-scope — quote-time FX is recorded, not blessed", () => {
  for (const f of QUOTE_TIME_OUT_OF_SCOPE) {
    it(`${f} keeps its quote-time behaviour, unexamined by this slice`, () => {
      const src = read(f);
      expect(FALLBACK.test(src), `${f}: quote-time behaviour changed without an audit`).toBe(true);
    });
  }

  it("their semantics are different from valuing actuals, and that difference is written down", () => {
    const self = read("lib/money/usdTotalsInventoryMoneyCurr02.test.ts");
    expect(self).toContain("STILL OUT OF SCOPE, STILL NOT BLESSED");
    expect(self).toContain("They need their own audit");
    expect(self).toContain("Nothing here says they");
  });
});
