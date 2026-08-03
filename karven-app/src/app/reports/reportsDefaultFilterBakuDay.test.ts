// PACK-B — THE REPORTS DEFAULT FILTER WINDOW FOLLOWS THE BAKU YEAR.
//
// /reports opened on a default window of the whole current year:
//
//     const year = new Date().getUTCFullYear();
//     const from = sp.from || `${year}-01-01`;
//     const to   = sp.to   || `${year}-12-31`;
//
// That year came from UTC. Baku is UTC+4, so between 20:00 UTC on 31 December and midnight UTC
// the two disagree: Baku is already in January while UTC is still in December. An operator opening
// /reports on New Year's morning in Baku was therefore shown LAST year's figures by default - with
// the date boxes quietly pre-filled to the old year, which is the part that makes it a trap rather
// than an inconvenience. It looks like an answer, so nobody re-reads it.
//
// Four hours, once a year - and the one morning of the year when somebody is most likely to be
// looking at last year's numbers on purpose and needs to know which year they are looking at.
//
// WHAT THIS SLICE IS NOT. reports/page.tsx is a SERVER component: it renders once, so there was
// never a two-clock hydration seam here, and none is created. Nothing about how rows are queried,
// filtered, sorted, summed, grouped or exported is touched - only which two date strings the page
// falls back to when the URL carries none.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { operationalToday, OPERATIONAL_TIME_ZONE } from "../../lib/time/operationalDay";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "../..");
/** Comments stripped - the scans must read CODE, never the prose that explains the rule.
 *  (The docblock in page.tsx quotes the removed expression on purpose.) */
const code = (s: string) =>
  s.split(/\r?\n/).filter((l) => !l.trim().startsWith("//")).join("\n").replace(/\/\*[\s\S]*?\*\//g, "");
const RAW = (f: string) => readFileSync(join(SRC, f), "utf8");
const read = (f: string) => code(RAW(f));
const PAGE = () => read("app/reports/page.tsx");

/** The default window, exactly as the page now derives it. */
const defaultWindow = (now: Date) => {
  const year = operationalToday(now).slice(0, 4);
  return { from: `${year}-01-01`, to: `${year}-12-31` };
};
/** ...and exactly as it used to. */
const oldWindow = (now: Date) => {
  const year = now.getUTCFullYear();
  return { from: `${year}-01-01`, to: `${year}-12-31` };
};

describe("the scan is not vacuous", () => {
  it("the page is found, is a SERVER component, and is really the reports page", () => {
    expect(RAW("app/reports/page.tsx")).not.toMatch(/^\s*["']use client["']/);
    expect(PAGE()).toContain("export default async function ReportsPage(");
    expect(PAGE().length).toBeGreaterThan(3000);
  });

  it("the comment stripper leaves live code alone", () => {
    // Non-vacuity for every scan below: they read PAGE(), so if the stripper ever ate real
    // source the "no wall clock remains" assertions would pass for the wrong reason.
    expect(PAGE()).toContain("const from = sp.from ||");
    expect(PAGE()).toContain('.gte("start_date", from)');
    expect(PAGE().split(/\r?\n/).length, "it did not collapse the file").toBeGreaterThan(200);
  });

  it("...and it really does strip a clock hidden in a comment", () => {
    // Proved on the helper rather than on page.tsx, whose docblock PARAPHRASES the removed
    // expression ("the UTC one") instead of quoting it. Asserting against the file would tie
    // this test to the wording of a comment - brittleness that has broken guards here before.
    const sample = [
      "// const year = new Date().getUTCFullYear();",
      "/* also new Date().getUTCFullYear() */",
      "const live = keepMe();",
    ].join("\n");
    expect(code(sample)).not.toContain("getUTCFullYear");
    expect(code(sample), "while the live statement survives").toContain("const live = keepMe();");
  });
});

describe("the default window is the Baku year", () => {
  it("the source takes the year from the canonical operational day", () => {
    const p = PAGE();
    expect(p).toContain("const year = operationalToday().slice(0, 4);");
    expect(p, "imported, not re-implemented").toContain('from "@/lib/time/operationalDay"');
    expect((p.match(/operationalToday\(\)/g) ?? []).length, "computed once per request").toBe(1);
  });

  it("no wall clock remains in the page, in any spelling", () => {
    const p = PAGE();
    expect(p, "the old UTC year").not.toContain("new Date().getUTCFullYear()");
    expect(p, "any bare wall clock").not.toMatch(/new Date\(\s*\)/);
    expect(p, "Date.now").not.toMatch(/Date\.now\s*\(/);
    expect(p, "any other UTC part-getter").not.toMatch(/getUTC(?:FullYear|Month|Date|Day)/);
  });

  it("the window SHAPE is unchanged - first of January to last of December", () => {
    const p = PAGE();
    expect(p).toContain("const from = sp.from || `${year}-01-01`;");
    expect(p).toContain("const to = sp.to || `${year}-12-31`;");
  });
});

describe("the split window - four hours, once a year", () => {
  // 20:30 UTC on 31 Dec 2026 is 00:30 on 1 Jan 2027 in Baku.
  const NEW_YEAR = new Date("2026-12-31T20:30:00Z");

  it("at 00:30 Baku on 1 January the two years really do differ", () => {
    expect(operationalToday(NEW_YEAR)).toBe("2027-01-01");
    expect(NEW_YEAR.getUTCFullYear(), "UTC is still in the old year").toBe(2026);
    expect(operationalToday(NEW_YEAR).slice(0, 4)).toBe("2027");
  });

  it("the default report window is the new year, not the old one", () => {
    expect(defaultWindow(NEW_YEAR)).toEqual({ from: "2027-01-01", to: "2027-12-31" });
    expect(oldWindow(NEW_YEAR), "what the operator used to be shown").toEqual({ from: "2026-01-01", to: "2026-12-31" });
    expect(defaultWindow(NEW_YEAR)).not.toEqual(oldWindow(NEW_YEAR));
  });

  it("one minute before the band, both agree - the change really is only those four hours", () => {
    const before = new Date("2026-12-31T19:59:00Z");
    expect(operationalToday(before)).toBe("2026-12-31");
    expect(defaultWindow(before)).toEqual(oldWindow(before));
  });

  it("and every other day of the year they agree too", () => {
    for (const iso of [
      "2026-01-01T05:00:00Z", "2026-06-15T00:00:00Z", "2026-06-15T23:59:59Z",
      "2026-08-01T21:30:00Z", "2026-12-31T00:00:00Z", "2027-03-01T12:00:00Z",
    ]) {
      const d = new Date(iso);
      expect(defaultWindow(d), iso).toEqual(oldWindow(d));
    }
    // ...which is exactly why this was invisible until someone went looking.
  });

  it("the window comes from the named zone, not the host default", () => {
    // The invariant is that the window's year comes from the NAMED zone (OPERATIONAL_TIME_ZONE),
    // never from the host default. The loop below varies process.env.TZ as a belt-and-braces
    // check, but it is not the proof: whether a mid-process TZ change is re-read is
    // platform-dependent, so a green loop alone could mean "immune" or "the mutation did
    // nothing". The assertion after it is the real one, and it is what the five sibling files
    // already assert - this file had the renamed title without the matching body.
    const before = process.env.TZ;
    const answers: string[] = [];
    for (const tz of ["UTC", "America/New_York", "Asia/Tokyo", "Asia/Baku"]) {
      process.env.TZ = tz;
      answers.push(JSON.stringify(defaultWindow(NEW_YEAR)));
    }
    process.env.TZ = before;
    expect(new Set(answers).size, `got ${answers.join(" | ")}`).toBe(1);
    // The real proof: the year the window is built from must equal an independently built
    // Asia/Baku formatter, which can only hold if the zone is named rather than inherited.
    const bakuYear = new Intl.DateTimeFormat("en-CA", {
      timeZone: OPERATIONAL_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
    }).format(NEW_YEAR).slice(0, 4);
    expect(JSON.parse(answers[0])).toEqual({ from: `${bakuYear}-01-01`, to: `${bakuYear}-12-31` });
  });

  it("the zone is the operational one, named not guessed", () => {
    expect(OPERATIONAL_TIME_ZONE).toBe("Asia/Baku");
  });
});

describe("filter semantics are otherwise untouched", () => {
  it("an explicit from/to in the URL still wins over the default", () => {
    const p = PAGE();
    expect(p, "the URL value is still the first operand").toMatch(/const from = sp\.from \|\|/);
    expect(p, "and for `to` as well").toMatch(/const to = sp\.to \|\|/);
  });

  it("the query that selects the rows is unchanged", () => {
    expect(PAGE()).toContain('.gte("start_date", from).lte("start_date", to);');
  });

  it("every other filter is untouched", () => {
    const p = PAGE();
    expect(p).toContain('const office = sp.office || "";');
    expect(p).toContain('const mode = sp.mode || "combined";');
    expect(p).toContain('const partnerFilter = sp.partner || "";');
    expect(p).toContain('const arOnly = sp.ar === "1";');
    expect(p).toContain('const apOnly = sp.ap === "1";');
    expect(p).toContain('const sortKey = sp.sort || "";');
  });

  it("no money math, total, FX or permission code was touched", () => {
    const p = PAGE();
    expect(p, "the profit visibility gate").toContain("const canP = canSeeProfit(prof?.role);");
    expect(p, "the P/L helpers are still the imported ones").toContain('from "@/lib/reservation/pl"');
    expect(p, "filtering/sorting still delegates to lib/reports/grouping").toContain('from "@/lib/reports/grouping"');
    expect(p, "export serialisation still delegates to lib/reports/export").toContain("serializeReportCsv");
  });
});

describe("no hydration seam, and no full instant narrowed", () => {
  it("the page is a server component, so there is no second render to disagree with", () => {
    expect(RAW("app/reports/page.tsx")).not.toMatch(/^\s*["']use client["']/);
    expect(PAGE(), "and it never calls the day helper from a client body").toContain("const year = operationalToday()");
  });

  it("the ONE client component under /reports reads no clock at all", () => {
    // If the default day ever migrated into the export button, it would become a two-clock bug.
    const btn = read("app/reports/ReportExportButton.tsx");
    expect(RAW("app/reports/ReportExportButton.tsx")).toMatch(/^\s*["']use client["']/);
    expect(btn).not.toMatch(/new Date\(\s*\)/);
    expect(btn).not.toMatch(/Date\.now\s*\(/);
    expect(btn, "a client must not compute the operational day either").not.toMatch(/operationalToday\s*\(/);
  });

  it("this page holds no full instants, so none could have been narrowed", () => {
    const p = PAGE();
    expect(p).not.toContain("toISOString()");
    expect(p).not.toContain("updated_at");
  });

  it("full instants elsewhere are still full instants - the line this package must not cross", () => {
    // Restated here so a future reports-shaped edit that "tidies" an audit stamp fails in this
    // slice's own tests too. An updated_at is a real point in time; UTC is correct for it.
    expect(read("app/settings/actions.ts")).toContain("new Date().toISOString()");
    expect(read("app/partners/actions.ts")).toContain("new Date().toISOString()");
    expect((read("app/invoices/actions.ts").match(/updated_at: new Date\(\)\.toISOString\(\)/g) ?? []).length).toBe(4);
  });
});

describe("the deferred lists shrank by reports only, and hid nothing", () => {
  const GUARD = () => RAW("app/appDateDeterminismGuard.test.ts");
  const between = (from: string, to: string) => {
    const g = GUARD();
    const a = g.indexOf(from);
    expect(a, `anchor missing: ${from}`).toBeGreaterThan(-1);
    const b = g.indexOf(to, a);
    expect(b, `terminator missing after: ${from}`).toBeGreaterThan(a);
    return g.slice(a, b);
  };
  const SERVER_LIST = () => between("const KNOWN_DEFERRED_SERVER: Array<[string, string]> = [", "  ];");
  const CLIENT_LIST = () => between("const KNOWN_DEFERRED = [", "];");

  it("reports/page.tsx has left the server deferred list", () => {
    expect(SERVER_LIST()).not.toContain("app/reports/page.tsx");
    expect(SERVER_LIST().length, "the slice really is the list, and it is not empty").toBeGreaterThan(40);
  });

  it("...and nothing else left with it", () => {
    // PACK-D paid off the last four (the reservation money actions), so the server deferred list
    // is now EMPTY. The old "these are still deferred" pins would loop over nothing and pass for
    // the wrong reason, so they assert the end state directly instead.
    expect(SERVER_LIST().replace(/\s/g, ""), "no server entry remains").not.toMatch(/\["app\//);
    expect(SERVER_LIST().length, "the slice really is the list, not an empty string").toBeGreaterThan(40);
    for (const kept of ["app/quote/QuoteClient.tsx", "app/quote/multi/MultiQuoteClient.tsx"]) {
      expect(CLIENT_LIST(), kept).toContain(kept);
    }
  });

  it("every surviving deferred entry still carries its reason", () => {
    const list = SERVER_LIST();
    // Each entry is ["path", "reason"] — a bare path with no sentence would be a silent cap.
    for (const m of list.match(/\["app\/[^"]+",\s*"([^"]*)"\]/g) ?? []) {
      const why = /,\s*"([^"]*)"\]/.exec(m)?.[1] ?? "";
      expect(why.length, m.slice(0, 60)).toBeGreaterThan(40);
    }
    expect((list.match(/\["app\//g) ?? []).length, "nothing remains - PACK-D closed the last four").toBe(0);
  });
});
