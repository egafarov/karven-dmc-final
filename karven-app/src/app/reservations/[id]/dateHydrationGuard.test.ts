// RESERVATION DETAIL - dates must render identically on the server and in the browser.
//
// THE DEFECT, measured on production 10c9c7b at 01:01 Baku on 2026-08-02.
// `/reservations/[id]` for R-260723-FB4A logged a deterministic React #418 (text hydration
// mismatch) on every load, while control R-260729-136D was clean on the SAME build in the SAME
// minute. The difference was one string: FB4A has exactly one note and rendered exactly one
// timestamp, "29 Jul 2026, 14:04"; 136D has no notes and rendered none.
//
// That timestamp came from NotesActivity's `dt()`, which called `toLocaleString` with NO
// `timeZone` option. A "use client" component renders twice for a fresh load - once on the
// server, once in the browser - so a zone-less formatter asks each MACHINE what zone it is in:
// UTC on Vercel, Asia/Baku in the operator's browser. One instant, two strings, 10:04 vs 14:04.
// Nothing to do with the operational-day fixes in PR #92/#93: those removed the second CLOCK,
// this removes the second ZONE.
//
// Also fixed here, same family, different symptom: DirectDraftBar computed
// `new Date().toISOString().slice(0, 10)` - the UTC day - to decide whether to warn that a
// finalized draft will lock. It runs on click, never during render, so it never caused a
// mismatch; it simply disagreed with the app-wide Baku day between 20:00 and 24:00 UTC.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { OPERATIONAL_TIME_ZONE } from "../../../lib/time/operationalDay";

const HERE = dirname(fileURLToPath(import.meta.url));

/** Source with comments stripped - the scans must read CODE, never the prose explaining it.
 *  (A previous guard in this repo failed by matching the comment that documented the ban.) */
const code = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, "").split(/\r?\n/).filter((l) => !l.trim().startsWith("//")).join("\n");

const read = (f: string) => readFileSync(resolve(HERE, f), "utf8");

/** Files directly in this folder only. The sub-folders (voucher, guide-sheet, rooming-list,
 *  final-itinerary) are print pages rendered on the server ONLY - there is no second render to
 *  disagree with, and they already pass an explicit timeZone. Out of scope by design. */
const detailFiles = readdirSync(HERE)
  .filter((f) => /\.(tsx|ts)$/.test(f) && !/\.test\./.test(f))
  .filter((f) => statSync(join(HERE, f)).isFile());

const clientFiles = detailFiles.filter((f) => /^\s*["']use client["']/.test(read(f)));

/** Every argument list passed to a date/time formatter in `src`, as raw text.
 *  Balanced-paren walk, so multi-line option objects are captured whole. */
function formatterCalls(src: string): string[] {
  const out: string[] = [];
  const re = /(?:toLocaleString|toLocaleDateString|toLocaleTimeString|Intl\.DateTimeFormat)\s*\(/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    let depth = 1;
    let i = m.index + m[0].length;
    while (i < src.length && depth > 0) {
      if (src[i] === "(") depth++;
      else if (src[i] === ")") depth--;
      i++;
    }
    out.push(src.slice(m.index, i));
  }
  return out;
}

/** A call is DATE formatting (not number formatting) when it asks for any calendar/clock field. */
const DATE_FIELD = /\b(weekday|era|year|month|day|hour|minute|second|dayPeriod|dateStyle|timeStyle|timeZoneName)\s*:/;
const isDateFormat = (call: string) => DATE_FIELD.test(call) || /Intl\.DateTimeFormat/.test(call);

describe("reservation detail - no client component renders from a machine clock", () => {
  it("no `use client` file on this route reads the wall clock", () => {
    for (const f of clientFiles) {
      const src = code(read(f));
      expect(src, `${f} must not call new Date() with no argument`).not.toMatch(/new Date\(\s*\)/);
      expect(src, `${f} must not call Date.now()`).not.toMatch(/Date\.now\s*\(/);
    }
  });

  it("every date/time formatter on this route pins an explicit timeZone", () => {
    for (const f of clientFiles) {
      for (const call of formatterCalls(code(read(f)))) {
        if (!isDateFormat(call)) continue; // money/number formatting - no zone to disagree about
        expect(call.includes("timeZone"), `${f}: date formatting without an explicit timeZone -> ${call.slice(0, 90)}`).toBe(true);
      }
    }
  });

  it("at least one client file and one date formatter exist, so the loops above are not vacuous", () => {
    expect(clientFiles.length).toBeGreaterThan(0);
    const dated = clientFiles.flatMap((f) => formatterCalls(code(read(f)))).filter(isDateFormat);
    expect(dated.length, "no date formatter found - the scan would pass trivially").toBeGreaterThan(0);
  });
});

describe("the three files named in the production report", () => {
  it("NotesActivity pins the operational zone on note and audit timestamps", () => {
    const src = code(read("NotesActivity.tsx"));
    expect(src, "the formatter must carry a timeZone").toContain("timeZone: OPERATIONAL_TIME_ZONE");
    expect(src, "and take it from the one shared constant").toContain('from "@/lib/time/operationalDay"');
    expect(src, "the visible fields are unchanged - same information, same shape").toMatch(
      /day: "2-digit"[\s\S]{0,120}month: "short"[\s\S]{0,120}year: "numeric"[\s\S]{0,120}hour: "2-digit"[\s\S]{0,120}minute: "2-digit"/,
    );
  });

  it("DirectDraftBar takes the operational day from the server instead of the UTC day", () => {
    const src = code(read("DirectDraftBar.tsx"));
    expect(src, "no wall clock anywhere").not.toMatch(/new Date\(\s*\)/);
    expect(src, "the old UTC-day expression must be gone").not.toContain("toISOString().slice(0, 10)");
    expect(src, "today arrives as a prop").toContain("const today = props.today;");
    expect(src, "...and it is REQUIRED, so it cannot silently default").toContain("today: string;");
    expect(src, "an optional prop would restore the machine clock").not.toMatch(/today\?\s*:/);
  });

  it("the detail page hands that day down", () => {
    const src = code(read("page.tsx"));
    expect(src).toContain("const today = operationalToday();");
    expect(src, "DirectDraftBar must actually receive it").toMatch(/<DirectDraftBar[\s\S]{0,400}today=\{today\}/);
  });

  it("DirectServicesPanel's toLocaleString is MONEY, not a date - recorded so nobody 'fixes' it", () => {
    const calls = formatterCalls(code(read("DirectServicesPanel.tsx")));
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.every((c) => !isDateFormat(c)), "a date formatter appeared here - it needs a timeZone").toBe(true);
  });
});

describe("the FB4A note, reproduced as data", () => {
  // The exact shape that failed: ONE note, whose instant is late enough in UTC that Baku is
  // already showing a different clock face. 10:04 UTC = 14:04 Baku, which is the string the
  // browser showed while the server HTML said 10:04.
  const FB4A_NOTE_CREATED_AT = "2026-07-29T10:04:00Z";
  const PINNED = {
    day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
    timeZone: OPERATIONAL_TIME_ZONE,
  } as const;
  const ZONELESS = { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" } as const;
  const under = (tz: string, opts: Intl.DateTimeFormatOptions) => {
    const before = process.env.TZ;
    process.env.TZ = tz;
    const s = new Date(FB4A_NOTE_CREATED_AT).toLocaleString("en-GB", opts);
    process.env.TZ = before;
    return s;
  };
  const HOSTS = ["UTC", "America/New_York", "Asia/Tokyo", "Asia/Baku"];

  it("with the zone pinned, every host renders the SAME string", () => {
    const answers = HOSTS.map((tz) => under(tz, PINNED));
    expect(new Set(answers).size, `one instant must give one string, got ${answers.join(" | ")}`).toBe(1);
  });

  it("and that string is the Baku one the operator already reads", () => {
    expect(under("UTC", PINNED)).toContain("14:04");
    expect(under("UTC", PINNED)).toContain("29 Jul 2026");
  });

  it("without a zone the SAME instant disagrees - so the assertions above are not vacuous", () => {
    // This is the bug, pinned. A server on UTC and a browser on Baku produced these two.
    expect(under("UTC", ZONELESS)).toContain("10:04");
    expect(under("Asia/Baku", ZONELESS)).toContain("14:04");
    expect(under("UTC", ZONELESS)).not.toBe(under("Asia/Baku", ZONELESS));
  });

  it("a note near midnight shifts the DAY too, not only the hour", () => {
    const before = process.env.TZ;
    process.env.TZ = "UTC";
    const late = new Date("2026-08-01T21:30:00Z");
    const zoneless = late.toLocaleString("en-GB", ZONELESS);
    const pinned = late.toLocaleString("en-GB", PINNED);
    process.env.TZ = before;
    expect(zoneless).toContain("01 Aug 2026");
    expect(pinned, "21:30 UTC is already 02 Aug in Baku").toContain("02 Aug 2026");
  });
});
