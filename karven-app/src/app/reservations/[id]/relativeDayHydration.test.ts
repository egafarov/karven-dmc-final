// RESERVATION DETAIL — relative-day text must be identical on the server and in the browser.
//
// THE BUG. ReservationDetailClient is a "use client" component, so a fresh load renders it TWICE:
// once on the server into the HTML, then again in the browser to hydrate. It called
// `operationalToday()` in its own body, which asked TWO DIFFERENT MACHINES' CLOCKS what day it is
// in Baku. `operationalToday` itself is correctly hardened — explicit "en-CA", explicit Asia/Baku
// — so this was never a timezone-formatting bug. It is that the two answers come from different
// clocks, and any disagreement (a browser clock off by enough to cross Baku midnight, or a load
// straddling 20:00 UTC) changes the relative-day badge text. React calls that a hydration
// mismatch: React #418.
//
// WHY IT WAS DATA-DEPENDENT, which is what made it look mysterious: only a reservation whose
// badges are DERIVED from `today` can mismatch at all. R-260723-FB4A renders a live release
// countdown ("release overdue 1d") off this value and failed deterministically on production;
// R-260729-136D is a draft with no release deadline, derives no countdown from it, and was clean
// on the very same build.
//
// THE FIX. The server page already computes this exact value for its own badges, so it is passed
// down as a required `today` prop and the client never recomputes it. One operational day per
// request instead of two — and as a bonus the server header and the client body can no longer
// disagree with each other either.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { operationalToday, OPERATIONAL_TIME_ZONE } from "../../../lib/time/operationalDay";
import { releaseCountdown } from "../../../lib/reservation/option";
import { tourPhaseLabel } from "../../../lib/reservation/header";

const HERE = dirname(fileURLToPath(import.meta.url));
const CLIENT = readFileSync(resolve(HERE, "ReservationDetailClient.tsx"), "utf8");
const PAGE = readFileSync(resolve(HERE, "page.tsx"), "utf8");
/** source with comments stripped — the scans below must read CODE, not the prose explaining it. */
const code = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, "").split(/\r?\n/).filter((l) => !l.trim().startsWith("//")).join("\n");
const clientCode = code(CLIENT);

describe("the client never asks its own clock what day it is", () => {
  it("ReservationDetailClient computes no operational day of its own", () => {
    // The whole defect in one assertion. A call here is a second clock, and a second clock is a
    // hydration mismatch waiting for the badge text to disagree.
    expect(clientCode, "the client must not call operationalToday()").not.toContain("operationalToday(");
    expect(clientCode, "…nor reach for the wall clock by any other route").not.toMatch(/new Date\(\s*\)|Date\.now\(\)/);
  });

  it("it takes `today` from the server instead, as a REQUIRED prop", () => {
    expect(clientCode).toContain("today: string }");
    expect(clientCode, "a default would silently reintroduce the client clock").not.toMatch(/today\?\s*:/);
    expect(clientCode).toContain("const today = props.today;");
    expect(clientCode, "the tour-started check reads the same one value").toContain("tourStarted(r.status, r.start_date, props.today)");
  });

  it("the server page computes it once and passes it down", () => {
    const pc = code(PAGE);
    expect(pc).toContain("const today = operationalToday();");
    expect(pc, "the client must actually receive it").toContain("today={today}");
  });
});

describe("the two badge cases from the production report", () => {
  // Fixed reference day — no wall clock anywhere in this test, which is the point.
  const TODAY = "2026-07-31";

  it("release overdue: the failing reservation's badge is a pure function of (date, today)", () => {
    const rel = releaseCountdown("2026-07-30", TODAY); // one day past
    expect(rel.state).toBe("overdue");
    expect(Math.abs(rel.daysLeft ?? 0)).toBe(1);
    expect(`release overdue ${Math.abs(rel.daysLeft ?? 0)}d`).toBe("release overdue 1d");
  });

  it("departs in N days: the same, for the header phase label", () => {
    expect(tourPhaseLabel("2026-08-09", "2026-08-12", TODAY)).toBe("departs in 9d");
    expect(tourPhaseLabel("2026-08-31", "2026-09-02", TODAY)).toBe("departs in 31d");
  });

  it("both are stable across the day boundary that used to flip them", () => {
    // The mismatch was ALWAYS one day: server on one side of Baku midnight, browser on the other.
    // Pin that the text really does change by a day, so the assertions above are not vacuous — and
    // therefore that feeding ONE `today` to both renders is what makes them agree.
    expect(releaseCountdown("2026-07-30", "2026-08-01").daysLeft).not.toBe(
      releaseCountdown("2026-07-30", "2026-07-31").daysLeft,
    );
    expect(tourPhaseLabel("2026-08-09", "2026-08-12", "2026-08-01")).toBe("departs in 8d");
  });
});

describe("the operational day itself is machine-independent for a GIVEN instant", () => {
  // What was never broken, pinned so a future 'fix' does not go after the wrong thing: for the
  // same instant, this helper answers the same on any host, in any process timezone, because both
  // the locale and the zone are explicit. The bug was two different INSTANTS, not two formats.
  it("same instant, same answer — regardless of the process timezone", () => {
    const instant = new Date("2026-07-31T21:30:00Z"); // 01:30 next day in Baku (UTC+4)
    const before = process.env.TZ;
    const answers: string[] = [];
    for (const tz of ["UTC", "America/New_York", "Asia/Tokyo", "Asia/Baku"]) {
      process.env.TZ = tz;
      answers.push(operationalToday(instant));
    }
    process.env.TZ = before;
    expect(new Set(answers).size, `one instant must give one operational day, got ${answers.join(", ")}`).toBe(1);
    expect(answers[0], "21:30 UTC is already the next day in Baku").toBe("2026-08-01");
  });

  it("and it is pinned to Baku, not to the host", () => {
    expect(OPERATIONAL_TIME_ZONE).toBe("Asia/Baku");
    expect(operationalToday(new Date("2026-07-31T19:59:00Z")), "19:59 UTC is still 31 Jul in Baku").toBe("2026-07-31");
    expect(operationalToday(new Date("2026-07-31T20:01:00Z")), "20:01 UTC is 1 Aug in Baku").toBe("2026-08-01");
  });
});
