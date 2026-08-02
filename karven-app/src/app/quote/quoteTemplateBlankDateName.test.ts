// Q-SD/T - THE UNDATED TEMPLATE HAS A NAME, NOT A DANGLING SEPARATOR.
//
// PR #99 made the tour start date explicit for QUOTATIONS: blank by default, and Save Quote and
// Sales Itinerary generation both refuse until a real date is entered. Templates were left out of
// that on purpose - a template is a reusable shell, and a shell has no trip, so requiring a date
// to save one would be requiring a date for something that does not have one.
//
// That left one cosmetic edge. The template auto-name is a LAST RESORT, used only when the
// operator gave neither a title nor a partner:
//
//     `Template · ${startDate}`   ->   "Template ·"   when the date is blank
//
// A dangling separator reads as a truncated or broken record in the Templates list, and an
// operator who distrusts one row starts distrusting the list. This slice says the missing date out
// loud instead - and deliberately does NOT invent one, because naming an undated shell after some
// day would put a date in front of the operator that nobody chose: the exact defect PR #99 removed.
//
// Everything PR #99 established is re-asserted at the bottom of this file, so a future edit to the
// template path cannot quietly loosen the quotation path it sits next to.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  hasStartDate, templateAutoName, TEMPLATE_NO_DATE_LABEL,
  START_DATE_REQUIRED, START_DATE_REQUIRED_DOCUMENT,
} from "../../lib/quote/startDate";
import { parseSnapshot } from "../../lib/quote/snapshot";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "../..");
/** Comments stripped - the scans must read CODE, never the prose that explains it. */
const code = (s: string) =>
  s.split(/\r?\n/).filter((l) => !l.trim().startsWith("//")).join("\n").replace(/\/\*[\s\S]*?\*\//g, "");
const read = (f: string) => code(readFileSync(join(SRC, f), "utf8"));
const CLIENT = () => read("app/quote/QuoteClient.tsx");

/** The auto-name is a LAST RESORT: the real expression is `title || partnerName || auto`.
 *  Modelled here so the tests exercise the actual precedence, not just the fallback in isolation. */
const autoNameFor = (title: string, partnerName: string, startDate: unknown) =>
  (title || partnerName || templateAutoName(startDate)).trim();

describe("blank title + blank partner + blank date", () => {
  it("names the template clearly instead of leaving a dangling separator", () => {
    expect(autoNameFor("", "", "")).toBe("Template · no date");
  });

  it("the old dangling name is really gone", () => {
    // The precise defect: a trailing separator with nothing after it.
    const name = autoNameFor("", "", "");
    expect(name).not.toBe("Template ·");
    expect(name, "nothing may end on the separator").not.toMatch(/·\s*$/);
    expect(name.trim(), "and it survives the .trim() the call site applies").toBe(name);
  });

  it("no trip date is invented - the whole point", () => {
    const name = autoNameFor("", "", "");
    expect(name, "no ISO day").not.toMatch(/\d{4}-\d{2}-\d{2}/);
    expect(name, "no digits at all, so no year or month sneaks in").not.toMatch(/\d/);
  });

  it("the label is plain language, not a code or a null", () => {
    expect(TEMPLATE_NO_DATE_LABEL).toBe("no date");
    expect(TEMPLATE_NO_DATE_LABEL).not.toMatch(/null|undefined|NaN|Invalid|—|-{2,}/);
  });
});

describe("a real date still appears, exactly as before", () => {
  it("the stored day is printed verbatim", () => {
    expect(autoNameFor("", "", "2026-08-01")).toBe("Template · 2026-08-01");
    expect(autoNameFor("", "", "2027-01-15")).toBe("Template · 2027-01-15");
  });

  it("including a genuine 2026-07-10 - the date was never blacklisted, the invention was", () => {
    expect(autoNameFor("", "", "2026-07-10")).toBe("Template · 2026-07-10");
  });

  it("the shape is unchanged for a dated template - same prefix, same separator", () => {
    expect(templateAutoName("2026-08-01")).toMatch(/^Template · /);
    expect(templateAutoName("")).toMatch(/^Template · /);
  });
});

describe("the auto-name is only a LAST RESORT - a title or a partner still wins", () => {
  it("an explicit title wins over everything", () => {
    expect(autoNameFor("Silk Road 8D", "Acme Travel", "")).toBe("Silk Road 8D");
    expect(autoNameFor("Silk Road 8D", "", "2026-08-01")).toBe("Silk Road 8D");
  });

  it("a partner name wins when there is no title", () => {
    expect(autoNameFor("", "Acme Travel", "")).toBe("Acme Travel");
    expect(autoNameFor("", "Acme Travel", "2026-08-01")).toBe("Acme Travel");
  });

  it("the fallback fires only when BOTH are blank", () => {
    expect(autoNameFor("", "", "")).toBe("Template · no date");
    expect(autoNameFor("", "", "2026-08-01")).toBe("Template · 2026-08-01");
  });
});

describe("a junk stored date is named 'no date', not printed as junk", () => {
  it("the date is validated, not merely truthiness-checked", () => {
    // `startDate` reaches this from a stored snapshot, and parseSnapshot passes any string
    // through. Truthiness alone would have produced "Template · garbage".
    for (const v of ["garbage", "2026-13-40", "  ", "0000-00-00"]) {
      expect(templateAutoName(v), String(v)).toBe("Template · no date");
    }
  });

  it("non-strings are handled too, without throwing", () => {
    for (const v of [null, undefined, 0, 20260710, {}, ["2026-08-01"]]) {
      expect(templateAutoName(v), String(v)).toBe("Template · no date");
    }
  });

  it("it uses the SAME validator as the rest of the slice, not a private rule", () => {
    for (const v of ["", "garbage", "2026-08-01", null, 7]) {
      const named = templateAutoName(v) !== "Template · no date";
      expect(named, String(v)).toBe(hasStartDate(v));
    }
  });
});

describe("the call site really uses it", () => {
  it("QuoteClient builds the template name from the shared helper", () => {
    const s = CLIENT();
    expect(s).toContain("const name = (title || partnerName || templateAutoName(startDate)).trim();");
    expect(s, "the inline template literal is gone").not.toContain("`Template · ${startDate}`");
    expect(s, "imported, not re-implemented").toContain("templateAutoName");
  });

  it("Save Template is still allowed with a blank date - this slice changed a NAME, not a rule", () => {
    const s = CLIENT();
    // The template button is gated on `saving` and the finance read-only flag only. If a start-date
    // condition ever appears here, a reusable shell can no longer be saved, and this fails.
    const btn = s.slice(s.indexOf("<button onClick={onSaveTemplate}"));
    const disabledExpr = btn.slice(btn.indexOf("disabled={"), btn.indexOf("}", btn.indexOf("disabled={")) + 1);
    expect(disabledExpr).toBe("disabled={saving || tiersReadOnly}");
    expect(disabledExpr, "no start-date gate on the template button").not.toContain("startDateOk");
  });

  it("onSaveTemplate contains no start-date refusal", () => {
    const s = CLIENT();
    const body = s.slice(s.indexOf("async function onSaveTemplate()"), s.indexOf("return (", s.indexOf("async function onSaveTemplate()")));
    expect(body, "the template path never refuses on the date").not.toContain("!startDateOk");
    expect(body, "sanity: this really is the template handler").toContain("saveTemplate({ name,");
  });
});

describe("PR #99 is untouched - the quotation path still refuses", () => {
  it("Save Quote is still refused in the handler before any server call", () => {
    const s = CLIENT();
    expect(s).toContain("if (!startDateOk) { setSavedTone(\"err\"); setSavedMsg(`Save failed: ${START_DATE_REQUIRED}`); return; }");
    const gate = s.indexOf("if (!startDateOk) { setSavedTone");
    expect(gate).toBeLessThan(s.indexOf("await saveQuotation"));
  });

  it("the Save Quote button is still gated on the date", () => {
    expect(CLIENT()).toContain("disabled={saving || !startDateOk || !durationDecision.ok || tiersReadOnly}");
  });

  it("document generation is still blocked on both the button and the route", () => {
    expect(CLIENT()).toContain("{savedId && startDateOk && (");
    expect(read("app/quotations/[id]/sales-itinerary/page.tsx")).toContain("if (!hasStartDate(q.start_date)) {");
  });

  it("the builder still starts blank and invents nothing", () => {
    expect(CLIENT()).toContain('const [startDate, setStartDate] = useState(init?.startDate ?? "");');
    expect(read("lib/quote/snapshot.ts")).toContain("startDate: str(o.startDate),");
    for (const f of ["app/quote/QuoteClient.tsx", "lib/quote/snapshot.ts", "lib/quote/startDate.ts"]) {
      expect(read(f), `${f} still carries the invented literal`).not.toContain("2026-07-10");
    }
  });

  it("the refusal sentences are unchanged", () => {
    expect(START_DATE_REQUIRED).toContain("Enter the tour start date");
    expect(START_DATE_REQUIRED_DOCUMENT).toContain("Quotation builder");
  });

  it("a stored template with a real date still loads on that date", () => {
    const snap = parseSnapshot({
      startDate: "2026-08-01",
      stays: [{ hotelId: "h", hotelName: "H", nights: 3, board: "BB", useManual: false, mCur: "USD", mSingle: 100, mSuppl: 20, mExb: 30 }],
      tiers: [{ pax: 20, veh: "bus", pct: 12, pp: 0 }],
    })!;
    expect(snap.startDate).toBe("2026-08-01");
    expect(templateAutoName(snap.startDate)).toBe("Template · 2026-08-01");
  });

  it("a stored template saved WITHOUT a date reloads blank and names itself honestly", () => {
    const snap = parseSnapshot({
      stays: [{ hotelId: "h", hotelName: "H", nights: 3, board: "BB", useManual: false, mCur: "USD", mSingle: 100, mSuppl: 20, mExb: 30 }],
      tiers: [{ pax: 20, veh: "bus", pct: 12, pp: 0 }],
    })!;
    expect(snap.startDate).toBe("");
    expect(hasStartDate(snap.startDate), "so the builder shows the red banner for it").toBe(false);
    expect(templateAutoName(snap.startDate)).toBe("Template · no date");
  });
});
