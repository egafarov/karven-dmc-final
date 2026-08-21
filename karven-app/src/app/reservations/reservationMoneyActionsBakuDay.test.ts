// PACK-D — THE LAST FOUR: RESERVATION MONEY ACTIONS TAKE THE BAKU DAY.
//
// This closes the money/date programme. PACK-A moved invoices, PACK-B the reports default window,
// PACK-C the quotation `sent_at`; these four were held back each time because they are the money
// mutations. With the owner's yes they move now, and the server deferred list empties.
//
// FIVE day-narrowed clocks, all of them asking one of two business-DAY questions:
//
//   costActions.ts:129        `today` -> canEditMoney + tourStarted   (phase gate)
//   paymentActions.ts:23      assertPaymentInsertAllowed(..., day)    (phase gate)
//   paymentActions.ts:28      paid_on: input.paidOn || day            (business date COLUMN)
//   segmentActions.ts:14      tourStarted(..., day)                   (phase gate)
//   serviceLineActions.ts:48  `today` -> canEditMoney                 (phase gate)
//
// All five read UTC. So for four hours every night these four files answered "has the tour
// started?" differently from the invoice screen (moved in PACK-A) and from the reservation
// screens: the same reservation could be editable in one place and locked in another, and a
// supplier payment entered at 01:00 Baku was filed under yesterday.
//
// WHAT DID NOT MOVE. The rules themselves - canEditMoney, tourStarted, assertPaymentInsertAllowed
// - are untouched: same imports, same arguments, same order. No amount, currency, FX, total,
// balance, RPC name or write payload changed. The one full instant in these files
// (costActions' `updated_at`) is asserted to survive verbatim, and a mutant proves it.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { operationalToday, OPERATIONAL_TIME_ZONE } from "../../lib/time/operationalDay";
import { canEditMoney, tourStarted } from "../../lib/reservation/phase";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "../..");
/** Comments stripped — the scans must read CODE, never the prose that explains the rule. */
const code = (s: string) =>
  s.split(/\r?\n/).filter((l) => !l.trim().startsWith("//")).join("\n").replace(/\/\*[\s\S]*?\*\//g, "");
const RAW = (f: string) => readFileSync(join(SRC, f), "utf8");
const read = (f: string) => code(RAW(f));

const FOUR = [
  "app/reservations/costActions.ts",
  "app/reservations/paymentActions.ts",
  "app/reservations/segmentActions.ts",
  "app/reservations/serviceLineActions.ts",
] as const;

/** 21:30 UTC on 01 Aug is 01:30 on 02 Aug in Baku — the nightly four-hour band. */
const SPLIT = new Date("2026-08-01T21:30:00Z");
const utcDay = (d: Date) => d.toISOString().slice(0, 10);

describe("the scans are not vacuous", () => {
  it("all four files are found and are server action modules", () => {
    for (const f of FOUR) {
      expect(RAW(f), f).toMatch(/^\s*["']use server["']/);
      expect(read(f).length, f).toBeGreaterThan(400);
    }
  });

  it("the comment stripper leaves live code alone", () => {
    expect(read("app/reservations/paymentActions.ts")).toContain('.from("payment").insert({');
    // A-008 MONEY-01 RESTATED — `assertCanEditMoney` became `checkCanEditMoney` when its refusals
    // started being returned. Same reservation read, same operationalToday(), same canEditMoney.
    expect(read("app/reservations/costActions.ts")).toContain("async function checkCanEditMoney(");
  });

  it("...and it really does strip a clock hidden in a comment", () => {
    const sample = [
      "// const today = new Date().toISOString().slice(0, 10);",
      "/* also new Date().toISOString().slice(0, 10) */",
      "const live = keepMe();",
    ].join("\n");
    expect(code(sample)).not.toContain("new Date()");
    expect(code(sample)).toContain("const live = keepMe();");
  });
});

describe("no day-narrowed wall clock survives in any of the four", () => {
  it("the exact old expression is gone everywhere", () => {
    for (const f of FOUR) {
      expect(read(f), f).not.toContain("new Date().toISOString().slice(0, 10)");
    }
  });

  it("and no other spelling replaced it", () => {
    for (const f of FOUR) {
      const s = read(f);
      expect(s, `${f}: iso+split`).not.toMatch(/new Date\(\s*\)\s*\.toISOString\(\s*\)\s*\.split/);
      expect(s, `${f}: getUTC part`).not.toMatch(/new Date\(\s*\)\s*\.getUTC/);
      expect(s, `${f}: Date.now`).not.toMatch(/Date\.now\s*\(/);
    }
  });

  it("each file imports the canonical helper rather than re-implementing a day", () => {
    for (const f of FOUR) {
      expect(read(f), f).toContain('from "@/lib/time/operationalDay"');
    }
  });
});

describe("each changed site, named", () => {
  it("costActions: the phase gate and the started flag share ONE day", () => {
    const s = read("app/reservations/costActions.ts");
    expect(s).toContain("const today = operationalToday();");
    expect(s, "the gate").toContain("if (!canEditMoney(role, r.status as string, r.start_date as string | null, today))");
    expect(s, "the started flag, from the SAME local").toContain("started: tourStarted(r.status as string, r.start_date as string | null, today)");
    expect((s.match(/const today = operationalToday\(\);/g) ?? []).length, "one definition").toBe(1);
  });

  it("paymentActions: the phase gate", () => {
    expect(read("app/reservations/paymentActions.ts"))
      .toContain("assertPaymentInsertAllowed(role, r.status as string, r.start_date as string | null, operationalToday());");
  });

  it("paymentActions: paid_on default, with the operator's value still winning", () => {
    const s = read("app/reservations/paymentActions.ts");
    expect(s).toContain("paid_on: input.paidOn || operationalToday(),");
    expect(s, "the operator's own date is still the first operand").toMatch(/paid_on: input\.paidOn \|\|/);
  });

  it("segmentActions: the started check", () => {
    expect(read("app/reservations/segmentActions.ts"))
      .toContain("return tourStarted(r.status as string, r.start_date as string | null, operationalToday());");
  });

  it("serviceLineActions: the phase gate", () => {
    const s = read("app/reservations/serviceLineActions.ts");
    expect(s).toContain("const today = operationalToday();");
    expect(s).toContain("if (!canEditMoney(role, r.status as string, r.start_date as string | null, today))");
  });
});

describe("the split boundary — what actually changes for an operator", () => {
  it("at 01:30 Baku the two day sources differ", () => {
    expect(operationalToday(SPLIT)).toBe("2026-08-02");
    expect(utcDay(SPLIT)).toBe("2026-08-01");
  });

  it("a CONFIRMED tour starting 02 Aug is not started under UTC but is under Baku", () => {
    // `confirmed` is the date-driven case: phase.ts short-circuits to `true` for in_operation /
    // completed / archived before it ever compares days, and to `false` for draft. So the
    // boundary can only move a verdict for a status that actually asks the date — which is
    // exactly what makes the blast radius of this change small, and is pinned below.
    const start = "2026-08-02";
    expect(tourStarted("confirmed", start, utcDay(SPLIT)), "the stale answer").toBe(false);
    expect(tourStarted("confirmed", start, operationalToday(SPLIT)), "the Baku answer").toBe(true);
  });

  it("...so money editing locks for non-privileged roles at the same instant everywhere", () => {
    const start = "2026-08-02";
    expect(canEditMoney("supervisor", "confirmed", start, utcDay(SPLIT)), "was still editable").toBe(true);
    expect(canEditMoney("supervisor", "confirmed", start, operationalToday(SPLIT)), "now locked, matching the other screens").toBe(false);
  });

  it("status-driven verdicts are NOT affected by the boundary at all", () => {
    // Narrows the blast radius honestly: only reservations whose phase is decided BY THE DATE
    // can change verdict, and only inside the band. Everything else answers identically either
    // way, so this slice cannot have moved them.
    for (const [status, expected] of [["in_operation", true], ["completed", true], ["archived", true], ["draft", false]] as const) {
      for (const start of ["2026-08-02", "2026-01-01", null]) {
        expect(tourStarted(status, start, utcDay(SPLIT)), `${status}/${start} utc`).toBe(expected);
        expect(tourStarted(status, start, operationalToday(SPLIT)), `${status}/${start} baku`).toBe(expected);
      }
    }
  });

  it("a reservation with no start date is unaffected too", () => {
    expect(tourStarted("confirmed", null, utcDay(SPLIT))).toBe(false);
    expect(tourStarted("confirmed", null, operationalToday(SPLIT))).toBe(false);
  });

  it("privileged roles are unaffected on both sides of the boundary — the RULE did not move", () => {
    const start = "2026-08-02";
    for (const day of [utcDay(SPLIT), operationalToday(SPLIT)]) {
      for (const role of ["admin", "master", "finance"]) {
        expect(canEditMoney(role, "confirmed", start, day), `${role} @ ${day}`).toBe(true);
      }
    }
  });

  it("a supplier payment in that band is dated today, not yesterday", () => {
    expect(operationalToday(SPLIT)).toBe("2026-08-02");
    expect(utcDay(SPLIT), "what paid_on used to default to").toBe("2026-08-01");
  });

  it("outside the band every answer is identical — the change is four hours, not a new rule", () => {
    const start = "2026-08-02";
    for (const iso of ["2026-08-01T09:00:00Z", "2026-08-01T19:59:00Z", "2026-08-05T12:00:00Z", "2026-12-15T06:00:00Z"]) {
      const d = new Date(iso);
      expect(operationalToday(d), iso).toBe(utcDay(d));
      expect(tourStarted("confirmed", start, operationalToday(d))).toBe(tourStarted("confirmed", start, utcDay(d)));
      expect(canEditMoney("supervisor", "confirmed", start, operationalToday(d)))
        .toBe(canEditMoney("supervisor", "confirmed", start, utcDay(d)));
    }
  });

  it("the day comes from the named zone, not the host default", () => {
    // The invariant is that the day comes from the NAMED zone (OPERATIONAL_TIME_ZONE), never from
    // the host default. The loop below varies process.env.TZ as a belt-and-braces check, but it is
    // not the proof: whether a mid-process TZ change is re-read is platform-dependent, so a green
    // loop alone could mean "immune" or "the mutation did nothing". The assertion after it is the
    // real one - the answer must equal an independently built Asia/Baku formatter, which can only
    // hold if the zone is named rather than inherited.
    const before = process.env.TZ;
    const answers: string[] = [];
    for (const tz of ["UTC", "America/New_York", "Asia/Tokyo", "Asia/Baku"]) {
      process.env.TZ = tz;
      answers.push(operationalToday(SPLIT));
    }
    process.env.TZ = before;
    expect(new Set(answers).size, `got ${answers.join(", ")}`).toBe(1);
    // The real proof: identical to a formatter that names Asia/Baku explicitly.
    expect(answers[0]).toBe(
      new Intl.DateTimeFormat("en-CA", { timeZone: OPERATIONAL_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(SPLIT),
    );
  });

  it("the zone is the operational one, named not guessed", () => {
    expect(OPERATIONAL_TIME_ZONE).toBe("Asia/Baku");
  });
});

describe("FULL INSTANTS and money payloads are untouched", () => {
  it("costActions' updated_at is still a full UTC instant", () => {
    const s = read("app/reservations/costActions.ts");
    expect(s).toContain("updated_at: new Date().toISOString()");
    expect(s, "not narrowed to a day").not.toMatch(/updated_at: new Date\(\)\.toISOString\(\)\.slice/);
    expect(s, "not replaced by the operational day").not.toMatch(/updated_at:\s*operationalToday/);
  });

  it("an instant and a day are different questions, and only one of them moved", () => {
    const instant = SPLIT.toISOString();
    expect(instant).toBe("2026-08-01T21:30:00.000Z");
    expect(instant.slice(0, 10)).not.toBe(operationalToday(SPLIT));
  });

  it("the amount guards and write payloads are unchanged", () => {
    const p = read("app/reservations/paymentActions.ts");
    // A-008 SLICE 1 wrapped this guard in `refuse` so the money wrapper would paint it RED, and
    // TRANSPORT FIX 1 changed how that decision travels: `refuse` marks a THROWN sentence, and
    // Next replaces a thrown server-action message in a production build, so the marker never
    // reached the browser and the refusal rendered amber. The decision is RETURNED now and the
    // caller re-throws it locally. Both earlier versions of this pin described their own code
    // correctly; neither described what the operator saw.
    //
    // The rule this test protects is untouched by all of it — amount must be > 0, the sentence is
    // the same sentence, and nothing about the payload or the dates moved.
    expect(p).toContain('if (!(Number(input.amount) > 0)) return refused("INVALID_INPUT", "Payment amount must be greater than 0.");');
    expect(p, "the threshold itself is untouched").toContain("!(Number(input.amount) > 0)");
    expect(p).toContain("amount: Number(input.amount), currency: input.currency || \"USD\",");
    expect(p, "the void path is untouched").toContain('assertMoneyPrivileged(role, "void payments");');
  });

  it("operator-supplied business dates still default to NULL, not to a day", () => {
    // cost_date and p_service_date are the operator's own dates. A sweep that "helpfully" defaulted
    // them to today would invent a date on a money row — the PR #99 / PR #102 defect, again.
    expect(read("app/reservations/costActions.ts")).toContain("cost_date: input.costDate || null,");
    expect(read("app/reservations/serviceLineActions.ts")).toContain("p_service_date: input.serviceDate || null,");
    for (const f of FOUR) {
      expect(read(f), `${f}: no date field silently defaulted to the day`).not.toMatch(/_date: [^;\n]*\|\| operationalToday/);
    }
  });

  it("the refusal wording and the permission rules are unchanged", () => {
    const c = read("app/reservations/costActions.ts");
    // A-008 MONEY-01 RESTATED — the wording moved to the pure module and is asserted there; what
    // costActions must still show is that the phase gate refuses with it.
    expect(read("lib/reservation/costWriteOutcome.ts"))
      .toContain("The tour has started — only Finance, Master or Admin can change prices and costs now.");
    expect(c).toContain('return deny("NOT_PERMITTED", TOUR_STARTED_MONEY);');
    expect(c).toContain('from "@/lib/reservation/phase"');
    // A-008 MONEY-02 RESTATED — same move, one slice later: the service-line wording now lives in
    // its own pure module and the action names it. NOTE the wording DIFFERENCE from the cost sheet
    // two lines above: same rule, same screen, two sentences. That predates both slices and is
    // reported as a UX follow-up rather than rewritten inside a transport fix, so it is pinned here
    // deliberately — whoever converges them will see both halves in one place.
    expect(read("lib/reservation/serviceLineWriteOutcome.ts"))
      .toContain("Tour has started — only Finance, Master or Admin can edit prices/costs.");
    expect(read("app/reservations/serviceLineActions.ts"))
      .toContain('return deny("NOT_PERMITTED", TOUR_STARTED_SERVICE_LINE);');
    expect(read("app/reservations/paymentActions.ts")).toContain('from "@/lib/reservation/moneyGuards"');
  });
});

describe("previous date fixes are still standing", () => {
  it("PR #102: Generate days still REFUSES rather than inventing a start date", () => {
    const d = read("app/reservations/dayActions.ts");
    // A-006 UPDATE: still a refusal, now RETURNED rather than thrown, because a thrown action
    // message is replaced by Next in production with a generic sentence plus a digest — so the
    // authored wording never actually reached the operator. The PR #102 guarantee this test
    // exists to protect (no invented start date, ever) is unchanged and asserted below.
    expect(d).toContain("if (start === null) return { created: 0, refusal: DAY_PLAN_NEEDS_START_DATE };");
    expect(d, "and it still validates rather than testing truthiness").toContain("hasStartDate(r.start_date)");
    expect(d, "no wall clock crept back").not.toMatch(/new Date\(\s*\)/);
    expect(d, "and blank still means refuse, not today").not.toMatch(/operationalToday\s*\(/);
  });

  it("PACK-A/B/C are still in place", () => {
    expect(read("app/invoices/actions.ts")).toContain("paid_on: input.paidOn || operationalToday(),");
    expect(read("app/invoices/[id]/page.tsx")).toContain("const today = operationalToday();");
    expect(read("app/reports/page.tsx")).toContain("const year = operationalToday().slice(0, 4);");
    expect(read("app/quote/actions.ts")).toContain('if (to === "sent") patch.sent_at = operationalToday();');
  });

  it("PR #99 / #100 quote-builder behaviour is untouched", () => {
    const q = read("app/quote/QuoteClient.tsx");
    expect(q).toContain('const [startDate, setStartDate] = useState(init?.startDate ?? "");');
    expect(q).toContain("const name = (title || partnerName || templateAutoName(startDate)).trim();");
  });
});

describe("the deferred lists at the end of the programme", () => {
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

  it("the SERVER deferred list is empty — zero day-clock offenders remain", () => {
    const entries = (SERVER_LIST().match(/\["(app\/[^"]+)"/g) ?? []).map((m) => m.slice(2, -1));
    expect(entries).toEqual([]);
    expect(SERVER_LIST().length, "the slice really is the list, not an empty string").toBeGreaterThan(40);
  });

  it("none of the four is on it any more", () => {
    for (const f of FOUR) expect(SERVER_LIST(), f).not.toContain(f);
  });

  it("the CLIENT list still holds exactly the two savedAt files, deliberately", () => {
    // Those two write `savedAt` into a document SNAPSHOT — a real instant, and one that never
    // renders, so there is no hydration seam and nothing to turn over at midnight. They are
    // deferred on purpose, not overlooked, and this slice does not touch them.
    const entries = (CLIENT_LIST().match(/"(app\/[^"]+)"/g) ?? []).map((m) => m.slice(1, -1));
    expect(entries.sort()).toEqual([
      "app/quote/QuoteClient.tsx",
      "app/quote/multi/MultiQuoteClient.tsx",
    ]);
  });
});
