// PACK-A — INVOICE DATES RUN ON THE BAKU OPERATIONAL DAY.
//
// The owner's policy, applied here for the first time to a MONEY screen:
//   business/day fields  -> the Baku operational day
//   full instants        -> stay UTC (updated_at, audit ordering) and are NOT rewritten
//
// Three defects sat behind the invoice dates, and the first was the worst because it was two
// defects in one line:
//
//   InvoiceClient.tsx   paidOn: new Date().toISOString().slice(0, 10)
//     (a) the UTC day, so a payment entered at 01:00 Baku was dated YESTERDAY on a money record;
//     (b) a clock read inside a "use client" render, which runs once on the server and again in
//         the browser - the two-clock shape that produced React #418 on the reservation screens,
//         here on the screen where the numbers are money.
//
//   invoices/[id]/page.tsx   the UTC day fed to the canEditMoney phase gate, while every other
//     screen fed it the Baku day - so for four hours each night the same reservation could be
//     payable on the invoice screen and locked on the reservation screen.
//
//   lib/invoice/partnerNumber.ts   bakuTodayISO added four hours BY HAND. It agreed with
//     Asia/Baku only because Azerbaijan has had no DST since 2016 - a fact the line neither
//     stated nor checked.
//
// None of the money math is touched: no amount, no FX, no total, no paid/balance, no line
// calculation, no permission RULE. Only which day is asked about, and where the day comes from.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { operationalToday, OPERATIONAL_TIME_ZONE } from "../../lib/time/operationalDay";
import { bakuTodayISO, formatPartnerInvoiceNumber } from "../../lib/invoice/partnerNumber";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "../..");
/** Comments stripped - the scans must read CODE, never the prose that explains the rule.
 *  (The docblocks below quote the removed expressions on purpose.) */
const code = (s: string) =>
  s.split(/\r?\n/).filter((l) => !l.trim().startsWith("//")).join("\n").replace(/\/\*[\s\S]*?\*\//g, "");
const read = (f: string) => code(readFileSync(join(SRC, f), "utf8"));
const RAW = (f: string) => readFileSync(join(SRC, f), "utf8");
const CLIENT = () => read("app/invoices/[id]/InvoiceClient.tsx");
const PAGE = () => read("app/invoices/[id]/page.tsx");
const ACTIONS = () => read("app/invoices/actions.ts");

/** 21:30 UTC on 01 Aug is 01:30 on 02 Aug in Baku - the four-hour band, every night, in which the
 *  UTC day and the operational day disagree. Every "why this matters" test below uses it. */
const SPLIT = new Date("2026-08-01T21:30:00Z");
const utcDay = (d: Date) => d.toISOString().slice(0, 10);

describe("the scans are not vacuous", () => {
  it("all three files are found, and the client one really is a client component", () => {
    expect(RAW("app/invoices/[id]/InvoiceClient.tsx")).toMatch(/^\s*["']use client["']/);
    expect(RAW("app/invoices/actions.ts")).toMatch(/^\s*["']use server["']/);
    expect(PAGE(), "the page is a server component").not.toMatch(/^\s*["']use client["']/);
    for (const f of ["app/invoices/[id]/InvoiceClient.tsx", "app/invoices/[id]/page.tsx", "app/invoices/actions.ts"]) {
      expect(read(f).length, f).toBeGreaterThan(500);
    }
  });
});

describe("the split window - why any of this matters", () => {
  it("at 01:30 Baku the two day sources really do differ", () => {
    expect(operationalToday(SPLIT)).toBe("2026-08-02");
    expect(utcDay(SPLIT)).toBe("2026-08-01");
    expect(operationalToday(SPLIT)).not.toBe(utcDay(SPLIT));
  });

  it("a payment entered in that band is now dated today, not yesterday", () => {
    // The seed the operator sees pre-filled in the payment form.
    expect(operationalToday(SPLIT), "what the form now offers").toBe("2026-08-02");
    expect(utcDay(SPLIT), "what it used to offer - a money record dated a day early").toBe("2026-08-01");
  });

  it("outside the band both sources agree, so the change is four hours and not a new rule", () => {
    for (const iso of ["2026-08-01T09:00:00Z", "2026-08-01T19:59:00Z", "2026-12-15T06:00:00Z"]) {
      const d = new Date(iso);
      expect(operationalToday(d), iso).toBe(utcDay(d));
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
    expect(answers[0]).toBe("2026-08-02");
  });

  it("the zone is the operational one, named not guessed", () => {
    expect(OPERATIONAL_TIME_ZONE).toBe("Asia/Baku");
  });
});

describe("paid-on default: the seed comes from the server, and stays editable", () => {
  it("the client takes `today` as a REQUIRED prop", () => {
    const s = CLIENT();
    expect(s, "declared on the type").toContain("today: string })");
    expect(s, "an optional prop would silently reintroduce the defect").not.toMatch(/today\?\s*:/);
    expect(s, "and destructured, so it is actually read").toContain("canRecordPayment = true, today }");
    // The docblock lives in the RAW source - code() strips it, which is why it is checked here.
    expect(RAW("app/invoices/[id]/InvoiceClient.tsx"), "the reason is written down next to it")
      .toContain("REQUIRED: a default would restore the clock");
  });

  it("both the initial seed and the post-save reset use it", () => {
    const s = CLIENT();
    expect((s.match(/paidOn: today/g) ?? []).length, "the useState seed AND the reset after a save").toBe(2);
    expect(s, "the UTC day expression is gone").not.toContain('paidOn: new Date().toISOString().slice(0, 10)');
  });

  it("no wall clock remains anywhere in the client body", () => {
    const s = CLIENT();
    expect(s, "bare new Date()").not.toMatch(/new Date\(\s*\)/);
    expect(s, "Date.now").not.toMatch(/Date\.now\s*\(/);
    expect(s, "and a client must not call the helper itself either").not.toMatch(/operationalToday\s*\(/);
  });

  it("parsing a stored date is still allowed - the ban is on reading the CLOCK", () => {
    // fmtDate renders stored day strings; it takes an ARGUMENT, so it is not a clock.
    expect(CLIENT()).toContain('new Date(s + "T00:00:00Z")');
    expect(CLIENT(), "and it still pins its time zone").toContain('timeZone: "UTC"');
  });

  it("the paid-on field is still editable - a seed, not a lock", () => {
    const s = CLIENT();
    expect(s).toContain('<input type="date" value={pay.paidOn} onChange={(e) => setPay({ ...pay, paidOn: e.target.value })}');
    expect(s, "not disabled and not read-only").not.toMatch(/type="date"[^>]*\b(disabled|readOnly)\b/);
  });

  it("the page computes the day once and hands it over", () => {
    const p = PAGE();
    expect(p).toContain("const today = operationalToday();");
    expect(p).toContain("today={today}");
    expect((p.match(/operationalToday\(\)/g) ?? []).length, "once per request").toBe(1);
    expect(p, "the UTC day expression is gone").not.toContain("new Date().toISOString().slice(0, 10)");
    expect(p, "no bare wall clock at all").not.toMatch(/new Date\(\s*\)/);
  });

  it("the SAME day feeds the phase gate and the form - the screen cannot disagree with itself", () => {
    const p = PAGE();
    expect(p).toContain("canEditMoney(role, (res?.status as string) ?? null, (res?.start_date as string | null) ?? null, today)");
    expect(p).toContain("today={today}");
  });
});

describe("the server action: default and phase gate, rule untouched", () => {
  it("the paid_on fallback is the operational day, and an operator value still wins", () => {
    const a = ACTIONS();
    expect(a).toContain("paid_on: input.paidOn || operationalToday(),");
    expect(a, "the operator's own date is still the first operand").toMatch(/paid_on: input\.paidOn \|\|/);
    expect(a, "the UTC day expression is gone from the default").not.toContain("paid_on: input.paidOn || new Date()");
  });

  it("the phase gate is asked about the Baku day", () => {
    expect(ACTIONS()).toContain("assertPaymentInsertAllowed(role, res.status as string, res.start_date as string | null, operationalToday());");
  });

  it("the phase RULE itself was not touched - only the day handed to it", () => {
    const a = ACTIONS();
    expect(a, "same imported guard, same argument order").toContain("assertPaymentInsertAllowed(role, res.status as string, res.start_date as string | null,");
    expect(a).toContain('from "@/lib/reservation/moneyGuards"');
  });

  it("no money math was touched", () => {
    const a = ACTIONS();
    expect(a, "amount still comes straight from the input").toContain("amount: Number(input.amount)");
    expect(a, "currency still comes from the invoice").toContain("currency: inv.currency");
    expect(a, "the amount guard is unchanged").toContain('if (!(Number(input.amount) > 0)) throw new Error("Payment amount must be greater than 0.");');
  });
});

describe("FULL INSTANTS are untouched - the line this whole package must not cross", () => {
  it("every updated_at is still a full UTC instant", () => {
    const a = ACTIONS();
    expect((a.match(/updated_at: new Date\(\)\.toISOString\(\)/g) ?? []).length,
      "all four audit stamps survive verbatim").toBe(4);
    expect(a, "none of them was narrowed to a day").not.toMatch(/updated_at: new Date\(\)\.toISOString\(\)\.slice/);
    expect(a, "and none was replaced by the operational day").not.toMatch(/updated_at:\s*operationalToday/);
  });

  it("an instant and a day are different questions, and only one of them moved", () => {
    // Stated as an executable claim so nobody later "finishes the job" by sweeping the instants.
    const instant = SPLIT.toISOString();
    expect(instant).toBe("2026-08-01T21:30:00.000Z");
    expect(instant.slice(0, 10), "the UTC day inside it is NOT the operational day").not.toBe(operationalToday(SPLIT));
  });
});

describe("issue date: the hand-written Baku helper is now the canonical one", () => {
  it("bakuTodayISO IS operationalToday, at every instant that matters", () => {
    for (const iso of [
      "2026-08-01T21:30:00Z", "2026-08-01T20:00:00Z", "2026-08-01T19:59:59Z",
      "2026-01-01T21:30:00Z", "2026-12-31T19:59:00Z", "2026-02-28T22:15:00Z",
      "2026-06-15T00:00:00Z", "2026-06-15T23:59:59Z", "2027-03-28T01:00:00Z",
    ]) {
      const d = new Date(iso);
      expect(bakuTodayISO(d), iso).toBe(operationalToday(d));
    }
  });

  it("the old hand-rolled offset is gone from the source", () => {
    const p = read("lib/invoice/partnerNumber.ts");
    expect(p).toContain("return operationalToday(now);");
    expect(p, "the invisible four-hour arithmetic").not.toContain("4 * 3_600_000");
    expect(p, "no bare clock arithmetic at all").not.toMatch(/getTime\(\)\s*\+/);
    expect(p, "imported, not re-implemented").toContain('from "../time/operationalDay"');
  });

  it("the existing issue-date behaviour is unchanged - both original pins still hold", () => {
    // These are the two assertions partnerNumber.test.ts has always made. Restated here so a
    // regression fails in the invoice suite too, not only in the numbering file.
    expect(bakuTodayISO(new Date("2026-01-01T21:30:00Z")), "late UTC evening is already tomorrow in Baku").toBe("2026-01-02");
    expect(bakuTodayISO(new Date("2026-12-31T19:59:00Z")), "before 20:00 UTC it is still the same day").toBe("2026-12-31");
  });

  it("the invoice number built from that day is byte-identical to before", () => {
    // The DDMM segment is the only thing the day feeds. Same day in, same number out.
    expect(formatPartnerInvoiceNumber("WGN", bakuTodayISO(new Date("2026-06-27T12:00:00Z")), 3)).toBe("WGN-2706-03");
    expect(formatPartnerInvoiceNumber("WGN", bakuTodayISO(new Date("2026-01-01T21:30:00Z")), 3)).toBe("WGN-0201-03");
  });

  it("issue_date is still written from that helper", () => {
    expect(ACTIONS()).toContain("issue_date: bakuTodayISO(),");
  });
});

describe("the deferred lists shrank by exactly the invoice entries, and hid nothing", () => {
  const GUARD = () => readFileSync(join(SRC, "app/appDateDeterminismGuard.test.ts"), "utf8");
  /** The deferred arrays only. Searching the whole file would be wrong in both directions: the
   *  roll-call below deliberately NAMES the same file, and the docblock quotes it too. */
  const between = (from: string, to: string) => {
    const g = GUARD();
    const a = g.indexOf(from);
    expect(a, `anchor missing: ${from}`).toBeGreaterThan(-1);
    const b = g.indexOf(to, a);
    expect(b, `terminator missing after: ${from}`).toBeGreaterThan(a);
    return g.slice(a, b);
  };
  const CLIENT_LIST = () => between("const KNOWN_DEFERRED = [", "];");
  const SERVER_LIST = () => between("const KNOWN_DEFERRED_SERVER: Array<[string, string]> = [", "  ];");
  const ROLL_CALL = () => between('"app/library/LibraryClient.tsx",', "expect(KNOWN_DEFERRED).not.toContain(f)");

  it("the three invoice entries are gone from both lists", () => {
    expect(CLIENT_LIST(), "client deferred list").not.toContain("app/invoices/[id]/InvoiceClient.tsx");
    expect(SERVER_LIST(), "server deferred list").not.toContain("app/invoices/[id]/page.tsx");
    expect(SERVER_LIST(), "server deferred list").not.toContain("app/invoices/actions.ts");
    // Non-vacuity: the slices really are the lists, and they are not empty.
    expect(CLIENT_LIST()).toContain("app/quote/QuoteClient.tsx");
    // Re-anchored again: costActions.ts left the list in PACK-D. Non-vacuity is now proved by
    // the slice being a real, non-empty region of the file rather than by naming an entry.
    expect(SERVER_LIST().length, "the slice really is the list").toBeGreaterThan(40);
  });

  it("...and nothing else left with them", () => {
    // The other deferred entries are still deferred, on purpose. If a future edit quietly empties
    // the list instead of fixing the files, this fails.
    // PACK-D paid off the last four (the reservation money actions), so the server deferred list
    // is now EMPTY. The old "these are still deferred" pins would loop over nothing and pass for
    // the wrong reason, so they assert the end state directly instead.
    expect(SERVER_LIST().replace(/\s/g, ""), "no server entry remains").not.toMatch(/\["app\//);
    expect(SERVER_LIST().length, "the slice really is the list, not an empty string").toBeGreaterThan(40);
    for (const kept of ["app/quote/QuoteClient.tsx", "app/quote/multi/MultiQuoteClient.tsx"]) {
      expect(CLIENT_LIST(), kept).toContain(kept);
    }
  });

  it("InvoiceClient is now on the roll-call of screens that must NOT be deferred", () => {
    // Newline-agnostic on purpose: this repo checks out CRLF on Windows and LF in CI, and a guard
    // that depends on the line ending fails in exactly one of the two places.
    expect(ROLL_CALL()).toContain("app/invoices/[id]/InvoiceClient.tsx");
  });
});
