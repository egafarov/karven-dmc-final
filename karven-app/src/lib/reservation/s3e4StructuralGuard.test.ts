// S3e-4 — STRUCTURAL GUARD for the hold-deadline alerts.
// The classifier's behaviour is proved in holdAlerts.test.ts and the Baku day boundary in
// operationalDay.test.ts. What CANNOT be proved there is that the SCREENS actually use them:
// that every deadline consumer reads the Baku operational day (not the UTC day), that the
// list and the dashboard actually FETCH the holds they classify, that the alert vocabulary
// stays off partner-facing documents, and that nothing here acts on a hold by itself.
// NOTE for the next author: several pins below ban an exact source string — the bans read
// the WHOLE file, comments included, so never QUOTE a banned expression in a comment.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (...p: string[]) => readFileSync(join(process.cwd(), "src", ...p), "utf8");

const alerts = read("lib", "reservation", "holdAlerts.ts");
const day = read("lib", "time", "operationalDay.ts");
const cockpit = read("lib", "reservation", "cockpit.ts");
const listPage = read("app", "reservations", "page.tsx");
const listUi = read("app", "reservations", "ReservationsClient.tsx");
const dash = read("app", "dashboard", "page.tsx");
const detailPage = read("app", "reservations", "[id]", "page.tsx");
const detailUi = read("app", "reservations", "[id]", "ReservationDetailClient.tsx");

const HOLD_SELECT =
  'from("reservation_hold").select("reservation_id, status, confirmed, release_date, rooms, rooms_released")';
const UTC_TODAY = 'const today = new Date().toISOString().slice(0, 10);';

describe("S3e-4 — the operational day is Baku's, everywhere a deadline is classified", () => {
  it("the helper is pinned to Asia/Baku and takes an injectable now", () => {
    expect(day).toContain('export const OPERATIONAL_TIME_ZONE = "Asia/Baku";');
    expect(day).toContain("export function operationalToday(now: Date = new Date()): string {");
  });
  it("every `today` consumer reads operationalToday(), none reads the UTC day", () => {
    for (const [name, src] of [["dashboard", dash], ["detail page", detailPage], ["list page", listPage]] as const) {
      expect(src, `${name} must define today via operationalToday`).toContain("const today = operationalToday();");
      expect(src, `${name} must not fall back to the UTC day`).not.toContain(UTC_TODAY);
      expect(src, `${name} must import the helper`).toContain('from "@/lib/time/operationalDay"');
    }
  });

  it("ReservationsClient takes the SAME operational day from the server, never its own clock", () => {
    // Same defect as the detail screen, found by review AFTER PR #92 fixed that one. This file is
    // a "use client" component too, so it renders on the server and again in the browser; computing
    // the Baku day in its own body asked two different machines' clocks, and every badge in the
    // list ("in 9d", "started", the attention flags) is derived from it. It was clean only because
    // the data had not triggered the mismatch — which is not the same as being safe.
    expect(listUi, "the list client must take today from the server").toContain("canSeeFinance, today }");
    expect(listUi, "…as a required prop, so it cannot silently default").toContain("today: string }) {");
    expect(listUi, "the list client must not consult a clock of its own").not.toContain("operationalToday(");
    expect(listUi, "and certainly not the UTC day").not.toContain(UTC_TODAY);
    expect(listUi).not.toMatch(/new Date\(\s*\)|Date\.now\(\)/);
    // the seam only holds if the page actually hands it down
    expect(listPage, "the list page must pass today down").toContain("today={today}");
  });

  it("ReservationDetailClient takes the SAME operational day from the server, never its own clock", () => {
    // S3e-4's rule is WHICH DAY DEFINITION is used — Baku's, not the host's UTC day — and that is
    // unchanged here. What changed is WHERE it is computed. This file is a "use client" component,
    // so it renders once on the server and again in the browser; calling operationalToday() in its
    // own body asked two different machines' clocks and produced the React #418 hydration mismatch
    // seen on R-260723-FB4A. The value now arrives as a prop from the page above, which still
    // computes it with operationalToday(), so the Baku rule holds and both renders agree.
    expect(detailUi, "the client must take today from the server").toContain("const today = props.today;");
    expect(detailUi, "…as a required prop, so it cannot silently default").toContain("today: string }");
    expect(detailUi, "the client must not consult any clock of its own").not.toContain("operationalToday(");
    expect(detailUi, "and certainly not the UTC day").not.toContain(UTC_TODAY);
    expect(detailUi).not.toMatch(/new Date\(\s*\)|Date\.now\(\)/);
    // the seam only holds if the page actually hands it down
    expect(detailPage, "the detail page must pass today down").toContain("today={today}");
  });

  it("the started-tour gate in the detail screen uses the same day", () => {
    expect(detailUi).toContain("tourStarted(r.status, r.start_date, props.today)");
    expect(detailUi).not.toMatch(/tourStarted\(r\.status, r\.start_date, new Date/);
  });
});

describe("S3e-4 — the classifier is pure, internal, and acts on nothing", () => {
  it("no client directive, no DB, no network — classification only", () => {
    expect(alerts).not.toContain('"use client"');
    expect(alerts).not.toContain("supabase");
    expect(alerts).not.toContain("fetch(");
    expect(alerts).not.toContain("holdActions");
  });
  it("the no-auto-action rule is stated where the next author will read it", () => {
    expect(alerts).toContain("NOTHING AUTO-CANCELS, AUTO-RELEASES OR AUTO-DELETES");
  });
  it("the operator wording is the LOCKED task wording, byte for byte", () => {
    expect(alerts).toContain('due_soon: "Due soon",');
    expect(alerts).toContain('overdue: "Overdue",');
    expect(alerts).toContain('unbacked: "No held rooms behind this deadline",');
    expect(alerts).toContain('mismatch: "Stored deadline differs from held-room deadline",');
  });
  it("when stored and derived disagree, the EARLIEST date runs the clock — urgency cannot hide", () => {
    expect(alerts).toContain("stored <= derived ? stored : derived");
  });
});

describe("S3e-4 — the cockpit uses the classifier and never guesses about holds it has not seen", () => {
  it("CockpitRes carries the derived minimum as an OPTIONAL field", () => {
    expect(cockpit).toContain("derivedRelease?: string | null;");
  });
  it("a legacy caller (undefined) keeps the stored-date clock; a fetching caller gets the truth flags", () => {
    expect(cockpit).toContain("if (r.derivedRelease === undefined) {");
    expect(cockpit).toContain("out.push(...holdAlertFlags(holdDeadlineAlert(r.status, r.optionReleaseDate, r.derivedRelease, today, undefined, r.startDate)));");
  });
});

describe("S3e-4 — the list and the dashboard actually fetch the holds they classify", () => {
  it("the reservations page fetches the minimal hold columns, option-scoped, and derives per reservation", () => {
    expect(listPage).toContain(HOLD_SELECT);
    expect(listPage).toContain('.in("reservation_id", liveIds)');
    // S3e-4b: the fetch scope IS the classifier's own gate, not a hand-copied status list —
    // holds are read exactly for the reservations that can still raise a flag.
    expect(listPage).toContain("holdDeadlineActionable(r.status as string, r.start_date as string | null, today)");
    expect(listPage).toContain("derived_release: holdsReliable ? deriveOptionRelease(holdsByRes.get(r.id as string) ?? []) : (r.option_release_date as string | null),");
  });
  it("the list screen carries the derived date into the cockpit row", () => {
    expect(listUi).toContain("derived_release?: string | null;");
    expect(listUi).toContain("derivedRelease: r.derived_release,");
  });
  it("the dashboard classifies with the shared classifier and shows the LOCKED issue wording", () => {
    expect(dash).toContain(HOLD_SELECT);
    expect(dash).toContain('.in("reservation_id", liveIds)');
    // S3e-4b: same shared gate as the list page — one predicate decides both what is fetched
    // and what may alert, so the two can never disagree about a single reservation.
    expect(dash).toContain("holdDeadlineActionable(x.status, x.start_date as string | null, today)");
    expect(dash).toContain(
      "holdDeadlineAlert(x.status, x.option_release_date as string | null, holdsReliable ? deriveOptionRelease(holdsByRes.get(x.id) ?? []) : (x.option_release_date as string | null), today, undefined, x.start_date as string | null)",
    );
    expect(dash).toContain("{holdAlertText(x.alert.vocabulary)[x.alert.issue]}");
  });
  it("the dashboard clock chips speak the LOCKED clock words", () => {
    expect(dash).toContain("`${holdAlertText(x.alert.vocabulary).overdue} ${Math.abs(x.alert.clock.daysLeft ?? 0)}d`");
    expect(dash).toContain("`${holdAlertText(x.alert.vocabulary).due_soon} · ${x.alert.clock.daysLeft}d left`");
  });
  it("a failed or possibly-truncated holds read degrades to the LEGACY clock — never invented truth chips", () => {
    // Both surfaces gate the derived date behind the same reliability check: an error, or a
    // suspicious full 1000-row page, must not be read as "nothing is held".
    for (const src of [listPage, dash]) {
      expect(src).toContain("const holdsReliable = !holdErr && (holdRows ?? []).length < 1000;");
    }
  });
  it("a truth issue alone is enough to surface a row — no calm list while the date lies", () => {
    expect(dash).toContain('x.alert.clock.state === "overdue" || x.alert.clock.state === "due_soon" || x.alert.issue !== "none"');
  });
  it("neither new surface imports hold ACTIONS — alerts read, people act", () => {
    expect(dash).not.toContain("holdActions");
    expect(listPage).not.toContain("holdActions");
  });
});

describe("S3e-4 — the detail header runs on the same classifier as the list and the dashboard", () => {
  it("header clock + effective date come from holdDeadlineAlert, not a private derived-first rule", () => {
    expect(detailPage).toContain("const holdAlert = holdDeadlineAlert(r.status as string, storedRel, derivedRel, today, undefined, r.start_date as string | null);");
    expect(detailPage).toContain("const releaseDate = holdAlert.effectiveDate;");
    expect(detailPage).toContain("const rel = holdAlert.clock;");
  });
  it("the header attention flags receive the derived minimum — stored and derived, never blended", () => {
    expect(detailPage).toContain("optionReleaseDate: storedRel,");
    expect(detailPage).toContain("derivedRelease: derivedRel,");
    expect(detailPage).not.toContain("optionReleaseStatus");
  });
});

describe("S3e-4 — the server suggests release dates on the SAME Baku day the alerts judge", () => {
  const actions = read("app", "reservations", "holdActions.ts");
  it("holdActions' anchor day is the operational day, not the UTC day", () => {
    expect(actions).toContain('import { operationalToday } from "@/lib/time/operationalDay";');
    expect(actions).toContain("const todayIso = (): string => operationalToday();");
    expect(actions).not.toMatch(/const todayIso = \(\): string => new Date/);
  });
});

describe("S3e-4 — internal only: partner-facing documents never speak this vocabulary", () => {
  const docs: [string, string[]][] = [
    ["voucher", ["app", "reservations", "[id]", "voucher", "page.tsx"]],
    ["final itinerary", ["app", "reservations", "[id]", "final-itinerary", "page.tsx"]],
    ["guide sheet", ["app", "reservations", "[id]", "guide-sheet", "page.tsx"]],
    ["rooming list", ["app", "reservations", "[id]", "rooming-list", "page.tsx"]],
    ["sales itinerary", ["app", "quotations", "[id]", "sales-itinerary", "page.tsx"]],
    ["invoice page", ["app", "invoices", "[id]", "page.tsx"]],
    ["invoice screen", ["app", "invoices", "[id]", "InvoiceClient.tsx"]],
  ];
  for (const [name, p] of docs) {
    it(`${name} stays clean of the alert vocabulary`, () => {
      const src = read(...p);
      // Import route: every module that carries internal hold vocabulary, not just holdAlerts —
      // holdDisplay (status labels, per-hold clock) and holdsBoard (CLOSED_STILL_HELD_TEXT) would
      // put the same internal words on a partner page just as effectively.
      for (const mod of ["holdAlerts", "holdDisplay", "holdsBoard", "HOLD_ALERT_TEXT", "HOLD_DEADLINE_HEADING"])
        expect(src, mod).not.toContain(mod);
      // Copy-paste route: the literal sentences themselves, in BOTH vocabularies (S3e-4b added the
      // operational set — banning only the option words would have left the new ones unguarded).
      for (const text of [
        "No held rooms behind this deadline",
        "Stored deadline differs from held-room deadline",
        "Hotel hold deadline",
        "Hotel release due soon",
        "Hotel release overdue",
      ]) expect(src, text).not.toContain(text);
    });
  }
});
