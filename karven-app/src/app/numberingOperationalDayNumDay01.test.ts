/**
 * NUM-DAY-01 — an issued document number carries the OPERATOR'S day, not the server's.
 *
 * THE DEFECT. SET-HYDR-01 (PR #153) made the /settings numbering preview deterministic and
 * moved it onto `operationalToday()`, the Baku operational day. It deliberately did not touch
 * the generator that issues real numbers, which read the UTC parts of a raw instant. Between
 * 20:00 and 24:00 UTC those are two different calendar days — Baku is already tomorrow — so an
 * operator working at 01:00 local read `Q-260819-…` in the preview and then created a quotation
 * numbered `Q-260818-…`. A document code is what gets quoted down a phone line and typed into a
 * partner's ledger; it has to be the day the operator is living in.
 *
 * WHAT THIS FILE HOLDS. Three things, because any one alone would rot:
 *   the RULE — `renderNumber` stamps `operationalToday(now)`, and the substitution it feeds no
 *   longer accepts an instant at all, so no caller can bring a calendar of its own;
 *   the AGREEMENT — for the same instant and pattern, the issued number and the preview differ
 *   in the RAND4 block and in nothing else, on both sides of Baku midnight;
 *   the CALL SITES — the three shipped places that mint a number (quotation, converted
 *   reservation, direct reservation) each pass the pattern and nothing else, and the two legacy
 *   UTC minters that still exist as regression witnesses are called from no shipped code.
 *
 * Invoices are NOT part of the defect and this file records why, rather than assuming it: the
 * app stamps `issue_date: bakuTodayISO()` (= operationalToday) and migration 0060's generator
 * falls back to `(now() at time zone 'Asia/Baku')::date`. Both halves were already Baku.
 *
 * Every source assertion reads COMMENT-STRIPPED code, so this narrative can never satisfy a pin.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { resolve, dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { renderNumber, previewNumber, DEFAULT_NUMBERING, PREVIEW_RAND4 } from "../lib/settings/numbering";
import { operationalToday, OPERATIONAL_TIME_ZONE } from "../lib/time/operationalDay";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..");

/** Line comments BEFORE block comments — the order this repo settled on. */
const strip = (s: string): string => s.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, "");
const raw = (...p: string[]): string => readFileSync(join(SRC, ...p), "utf8").replace(/\r\n/g, "\n");
const code = (...p: string[]): string => strip(raw(...p));
const count = (h: string, n: string): number => h.split(n).length - 1;

/** Every shipped (non-test) TypeScript file under src. */
function shippedFiles(dir = SRC, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) { shippedFiles(full, out); continue; }
    if (!/\.tsx?$/.test(name) || /\.test\.tsx?$/.test(name)) continue;
    out.push(full);
  }
  return out;
}

/** Top-level argument list of every CALL to `fn` (declarations excluded), depth- and
 *  quote-aware, so `renderNumber((await x(y)).reservation)` counts as one argument. */
function callArgs(src: string, fn: string): string[][] {
  const calls: string[][] = [];
  const needle = `${fn}(`;
  for (let at = src.indexOf(needle); at !== -1; at = src.indexOf(needle, at + 1)) {
    if (/function\s+$/.test(src.slice(Math.max(0, at - 12), at))) continue;
    const args: string[] = [];
    let depth = 0, quote: string | null = null, buf = "";
    for (let i = at + needle.length - 1; i < src.length; i++) {
      const c = src[i];
      if (quote) { buf += c; if (c === quote) quote = null; continue; }
      if (c === '"' || c === "'" || c === "`") { quote = c; buf += c; continue; }
      if (c === "(" || c === "[" || c === "{") { depth++; if (depth > 1) buf += c; continue; }
      if (c === ")" || c === "]" || c === "}") {
        depth--;
        if (depth === 0) { if (buf.trim()) args.push(buf.trim()); break; }
        buf += c; continue;
      }
      if (c === "," && depth === 1) { args.push(buf.trim()); buf = ""; continue; }
      buf += c;
    }
    calls.push(args);
  }
  return calls;
}

const RES = DEFAULT_NUMBERING.reservation;   // R-{YY}{MM}{DD}-{RAND4}
const QUO = DEFAULT_NUMBERING.quotation;     // Q-{YY}{MM}{DD}-{RAND4}
const PATTERNS = [RES, QUO, "KRV/{YYYY}-{RAND4}", "X-{YYYY}/{YY}{MM}{DD}-{RAND4}", "{RAND4}"];
const RAND = () => 0.5;
const DRAWN = "7FFF";                        // what RAND draws, pinned below

/** 21:30 UTC on 01 Aug is already 01:30 on 02 Aug in Baku — the band the defect lived in. */
const SPLIT = new Date("2026-08-01T21:30:00Z");
const utcDay = (d: Date): string => d.toISOString().slice(0, 10);
/** The two numbers with their random blocks masked, so only the DATE parts are compared. */
const skeleton = (n: string, block: string): string => n.split(block).join("§");

describe("NUM-DAY-01 — the band is real, and the issued number follows Baku through it", () => {
  it("non-vacuity: at this instant the two calendars genuinely disagree", () => {
    expect(operationalToday(SPLIT)).toBe("2026-08-02");
    expect(utcDay(SPLIT)).toBe("2026-08-01");
    expect(operationalToday(SPLIT)).not.toBe(utcDay(SPLIT));
    expect(OPERATIONAL_TIME_ZONE).toBe("Asia/Baku");
  });

  it("RAND draws the block these tests name", () => {
    expect(renderNumber("{RAND4}", SPLIT, RAND)).toBe(DRAWN);
  });

  it("an issued reservation code carries the operator's day, not the server's", () => {
    expect(renderNumber(RES, SPLIT, RAND)).toBe("R-260802-7FFF");
    expect(renderNumber(RES, SPLIT, RAND)).not.toBe("R-260801-7FFF");
  });

  it("an issued quotation number does too", () => {
    expect(renderNumber(QUO, SPLIT, RAND)).toBe("Q-260802-7FFF");
    expect(renderNumber(QUO, SPLIT, RAND)).not.toBe("Q-260801-7FFF");
  });

  it("every token follows the same day — years and months turn over with it", () => {
    const eve = new Date("2026-12-31T20:00:00Z");   // 00:00 on 01 Jan in Baku
    expect(operationalToday(eve)).toBe("2027-01-01");
    expect(renderNumber("X-{YYYY}/{YY}{MM}{DD}-{RAND4}", eve, RAND)).toBe("X-2027/270101-7FFF");
  });

  it("outside the band nothing changed — this is a four-hour difference, not a new rule", () => {
    for (const iso of ["2026-07-02T10:00:00Z", "2026-08-01T09:00:00Z", "2026-12-15T06:00:00Z"]) {
      const d = new Date(iso);
      expect(operationalToday(d), iso).toBe(utcDay(d));
      expect(renderNumber(RES, d, RAND), iso).toBe(`R-${utcDay(d).slice(2).replace(/-/g, "")}-7FFF`);
    }
  });

  it("one instant gives one day no matter what zone the host runs in", () => {
    const before = process.env.TZ;
    const answers: string[] = [];
    for (const tz of ["UTC", "America/New_York", "Asia/Tokyo", "Asia/Baku"]) {
      process.env.TZ = tz;
      answers.push(renderNumber(RES, SPLIT, RAND));
    }
    process.env.TZ = before;
    expect(new Set(answers).size, `got ${answers.join(", ")}`).toBe(1);
  });
});

describe("NUM-DAY-01 — the preview and the issued number are the same number", () => {
  it("they differ in the random block and in nothing else, at the split instant", () => {
    for (const p of PATTERNS) {
      const issued = renderNumber(p, SPLIT, RAND);
      const preview = previewNumber(p, operationalToday(SPLIT));
      expect(skeleton(issued, DRAWN), p).toBe(skeleton(preview, PREVIEW_RAND4));
    }
  });

  it("...and at every hour of a day that crosses the band", () => {
    for (let h = 0; h < 24; h++) {
      const d = new Date(`2026-08-01T${String(h).padStart(2, "0")}:30:00Z`);
      const issued = renderNumber(RES, d, RAND);
      const preview = previewNumber(RES, operationalToday(d));
      expect(skeleton(issued, DRAWN), d.toISOString()).toBe(skeleton(preview, PREVIEW_RAND4));
    }
  });

  it("the agreement is not vacuous — the UTC day would have broken it", () => {
    const issued = renderNumber(RES, SPLIT, RAND);
    expect(skeleton(issued, DRAWN)).not.toBe(skeleton(previewNumber(RES, utcDay(SPLIT)), PREVIEW_RAND4));
  });

  it("an invalid pattern previews what it issues, still", () => {
    for (const bad of ["{SEQ}-{RAND4}", ""]) {
      expect(skeleton(renderNumber(bad, SPLIT, RAND), DRAWN))
        .toBe(skeleton(previewNumber(bad, operationalToday(SPLIT)), PREVIEW_RAND4));
    }
  });
});

describe("NUM-DAY-01 — nothing about how numbers are drawn or validated moved", () => {
  it("the RAND4 block is still drawn fresh for every issued number", () => {
    expect(new Set(Array.from({ length: 200 }, () => renderNumber(RES))).size).toBeGreaterThan(1);
    expect(renderNumber("{RAND4}", SPLIT, () => 0.1)).not.toBe(renderNumber("{RAND4}", SPLIT, () => 0.9));
  });

  it("the preview's sample is still fixed, and is not the generator", () => {
    expect(PREVIEW_RAND4).toMatch(/^[0-9A-F]{4}$/);
    expect(new Set(Array.from({ length: 200 }, () => previewNumber(RES, "2026-08-18"))).size).toBe(1);
    expect(renderNumber("{RAND4}", SPLIT, RAND)).not.toBe(PREVIEW_RAND4);
  });

  it("a malformed day still previews as visibly-not-a-date, and still deterministically", () => {
    for (const bad of ["", "today", "18-08-2026", "2026-13-45", "2026-08-18T09:00:00Z"]) {
      expect(previewNumber(RES, bad), bad).toBe("R-000000-1A2B");
    }
  });

  it("padding and literals survive the new substitution unchanged", () => {
    expect(previewNumber(QUO, "2026-01-05")).toBe("Q-260105-1A2B");
    expect(renderNumber("KRV/{YYYY}-{RAND4}", new Date("2026-01-05T09:00:00Z"), RAND)).toBe("KRV/2026-7FFF");
    expect(renderNumber(RES, new Date("2026-01-05T09:00:00Z"), RAND)).toBe("R-260105-7FFF");
  });

  it("the operational day always survives the preview's own validator untouched", () => {
    // renderNumber hands operationalToday() straight to the substitution; if that string could
    // ever fail the validator the preview uses, the two paths would silently part company.
    for (let i = 0; i < 400; i++) {
      const d = new Date(Date.UTC(2026, 0, 1) + i * 6 * 3600 * 1000);
      const day = operationalToday(d);
      expect(day, d.toISOString()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(previewNumber(RES, day), day).not.toBe("R-000000-1A2B");
    }
  });
});

const NUMBERING = () => code("lib", "settings", "numbering.ts");

describe("NUM-DAY-01 — the module keeps exactly one date rule", () => {
  it("non-vacuity: the stripped module still contains its anchors", () => {
    const s = NUMBERING();
    expect(s).toContain("export function renderNumber(");
    expect(s).toContain("export function previewNumber(");
    expect(s).toContain("function applyTokens(");
  });

  it("the issued number reads the shared operational-day helper", () => {
    expect(NUMBERING()).toContain("return applyTokens(p, operationalToday(now), rand4);");
    expect(NUMBERING(), "imported, not re-implemented").toContain('from "../time/operationalDay"');
  });

  it("the substitution cannot be handed an instant any more", () => {
    expect(NUMBERING()).toContain("function applyTokens(p: string, day: string, rand4: string): string {");
    expect(NUMBERING(), "no calendar of its own is left in here")
      .not.toMatch(/getUTC(FullYear|Month|Date)/);
  });

  it("both paths meet at that one substitution", () => {
    expect(count(NUMBERING(), "applyTokens("), "definition + issued + preview").toBe(3);
    expect(NUMBERING()).toContain("return applyTokens(p, normalizeDay(today) ?? NOT_A_DAY, PREVIEW_RAND4);");
  });

  it("the not-a-date fallback goes through the same substitution, not a copy of it", () => {
    expect(NUMBERING()).toContain('const NOT_A_DAY = "0000-00-00";');
    expect(count(NUMBERING(), '.replaceAll("{RAND4}"'), "one substitution, not two").toBe(1);
  });

  it("it introduces no operator-facing sentence — this module renders codes, not messages", () => {
    const literals = NUMBERING().match(/"[^"]*"/g) ?? [];
    expect(literals.length).toBeGreaterThan(5);
    expect(literals.filter((l) => /[a-z] [a-z]/i.test(l)), "no prose string").toEqual([]);
  });
});

const MINTERS = ["makeReservationCode", "makeInvoiceNumber"] as const;

describe("NUM-DAY-01 — the three shipped call sites, and no fourth", () => {
  it("non-vacuity: the scan finds real shipped files", () => {
    const files = shippedFiles();
    expect(files.length).toBeGreaterThan(100);
    expect(files.some((f) => f.endsWith(join("quote", "actions.ts")))).toBe(true);
  });

  it("a quotation number is minted at save, from the pattern alone", () => {
    const a = code("app", "quote", "actions.ts");
    expect(a).toContain("base.quoteNumber = renderNumber(pattern);");
  });

  it("a converted reservation's code is minted from the pattern alone", () => {
    const a = code("app", "quote", "actions.ts");
    expect(a).toContain("const code = renderNumber((await tenantNumbering(supabase)).reservation);");
    expect(count(a, "renderNumber("), "one quotation number, one reservation code").toBe(2);
  });

  it("a direct reservation's code is minted from the pattern alone, once", () => {
    const d = code("app", "reservations", "directActions.ts");
    expect(d).toContain("const code = renderNumber(cfg.numbering.reservation);");
    expect(count(d, "renderNumber("), "minted once per creation — no retry loop added or removed").toBe(1);
  });

  it("NO shipped call anywhere supplies its own clock — the day is decided in one place", () => {
    const offenders: string[] = [];
    for (const f of shippedFiles()) {
      const src = strip(readFileSync(f, "utf8").replace(/\r\n/g, "\n"));
      for (const args of callArgs(src, "renderNumber")) {
        if (args.length !== 1) offenders.push(`${relative(SRC, f)} -> renderNumber(${args.join(", ")})`);
      }
    }
    expect(offenders, `call sites carrying their own date:\n${offenders.join("\n")}`).toEqual([]);
  });

  it("the scan would actually catch one", () => {
    expect(callArgs("const c = renderNumber(p, new Date());", "renderNumber")[0]).toHaveLength(2);
    expect(callArgs("const c = renderNumber((await f(x)).reservation);", "renderNumber")[0]).toHaveLength(1);
    expect(callArgs("export function renderNumber(p: string, now = new Date()) {", "renderNumber")).toEqual([]);
  });

  it("the two legacy UTC minters survive as regression witnesses only", () => {
    for (const fn of MINTERS) {
      const callers = shippedFiles()
        .filter((f) => callArgs(strip(readFileSync(f, "utf8")), fn).length > 0)
        .map((f) => relative(SRC, f));
      expect(callers, `${fn} is called from shipped code`).toEqual([]);
    }
    expect(code("lib", "quote", "status.ts"), "still defined, still the byte-format witness")
      .toContain("export function makeReservationCode(");
  });
});

describe("NUM-DAY-01 — invoices were never part of this defect, and this records why", () => {
  it("the app stamps the invoice's issue date with the operational day", () => {
    const a = code("app", "invoices", "actions.ts");
    expect(a).toContain("issue_date: bakuTodayISO(),");
    expect(count(a, 'from("invoice").insert('), "one place creates an invoice").toBe(1);
  });

  it("bakuTodayISO IS the shared helper, not a second implementation of it", () => {
    const p = code("lib", "invoice", "partnerNumber.ts");
    expect(p).toContain("return operationalToday(now);");
    expect(p).toContain('from "../time/operationalDay"');
  });

  it("and the database half of the partner number falls back to the same zone", () => {
    const m = readFileSync(join(SRC, "..", "supabase", "migrations", "0060_partner_invoice_numbering.sql"), "utf8");
    expect(m).toContain("(now() at time zone 'Asia/Baku')::date");
    expect(m).toContain("to_char(v_date, 'DDMM')");
  });
});
