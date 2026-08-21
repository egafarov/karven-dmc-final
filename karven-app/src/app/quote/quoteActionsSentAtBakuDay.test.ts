// PACK-C — `sent_at` IS A BUSINESS DAY, AND IT FOLLOWS BAKU.
//
// quote/actions.ts kept its own module-local day factory:
//
//     const today = () => new Date().toISOString().slice(0, 10);
//
// used at three places, all of them `sent_at`. That is a business DAY, not an instant: it is
// written as YYYY-MM-DD, it sits beside valid_until / start_date / end_date, and the pipeline
// reads it as "the day this offer went out". It came from UTC, so a quotation sent at 01:00 Baku
// was filed under YESTERDAY on a partner-facing record — and the send date is the date an
// operator quotes back to a partner when the offer's validity is questioned.
//
// THE OTHER HALF, which this slice must NOT touch: the same file carries SEVEN full instants —
// five `updated_at` stamps and the two sale-ranges approval `at:` values. Those are real points
// in time and UTC is the correct way to record one; narrowing them would corrupt the ordering
// they exist to provide. Every one is asserted below, and a mutant proves the assertion bites.
//
// The whole change is: delete the local factory, call the one app-wide helper. No status rule, no
// transition rule, no money value, no permission, no refusal wording.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { operationalToday, OPERATIONAL_TIME_ZONE } from "../../lib/time/operationalDay";
import { isValidQuotationTransition } from "../../lib/quote/status";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "../..");
/** Comments stripped — the scans must read CODE, never the prose that explains the rule.
 *  (The docblock in actions.ts quotes the removed factory on purpose.) */
const code = (s: string) =>
  s.split(/\r?\n/).filter((l) => !l.trim().startsWith("//")).join("\n").replace(/\/\*[\s\S]*?\*\//g, "");
const RAW = (f: string) => readFileSync(join(SRC, f), "utf8");
const read = (f: string) => code(RAW(f));
const ACTIONS = () => read("app/quote/actions.ts");

/** 21:30 UTC on 01 Aug is 01:30 on 02 Aug in Baku — the four-hour band, every night. */
const SPLIT = new Date("2026-08-01T21:30:00Z");
const utcDay = (d: Date) => d.toISOString().slice(0, 10);

describe("the scan is not vacuous", () => {
  it("the file is found, is a server action module, and is the right one", () => {
    expect(RAW("app/quote/actions.ts")).toMatch(/^\s*["']use server["']/);
    expect(ACTIONS()).toContain("export async function saveQuotation(");
    expect(ACTIONS()).toContain("export async function setQuotationStatus(");
    expect(ACTIONS().length).toBeGreaterThan(3000);
  });

  it("the comment stripper leaves live code alone", () => {
    expect(ACTIONS()).toContain('revalidatePath("/quotations")');
    expect(ACTIONS().split(/\r?\n/).length, "it did not collapse the file").toBeGreaterThan(150);
  });

  it("...and it really does strip a clock hidden in a comment", () => {
    // Proved on the helper, not on actions.ts, so this test is not coupled to comment wording.
    const sample = [
      "// const today = () => new Date().toISOString().slice(0, 10);",
      "/* also new Date().toISOString().slice(0, 10) */",
      "const live = keepMe();",
    ].join("\n");
    expect(code(sample)).not.toContain("new Date()");
    expect(code(sample), "while the live statement survives").toContain("const live = keepMe();");
  });
});

describe("sent_at now takes the Baku day", () => {
  it("the module-local UTC day factory is gone", () => {
    const a = ACTIONS();
    expect(a, "the factory").not.toMatch(/const\s+today\s*=\s*\(\s*\)\s*=>/);
    expect(a, "and no call site of it survives").not.toMatch(/\btoday\(\)/);
    expect(a, "the day-narrowing expression").not.toContain("new Date().toISOString().slice(0, 10)");
  });

  it("all three sent_at sites use the canonical helper", () => {
    const a = ACTIONS();
    expect((a.match(/operationalToday\(\)/g) ?? []).length, "saveQuotation, saveQuotationVersion, setQuotationStatus").toBe(3);
    expect(a, "imported, not re-implemented").toContain('from "@/lib/time/operationalDay"');
  });

  it("the send CONDITION is untouched at both insert sites", () => {
    const a = ACTIONS();
    expect((a.match(/sent_at: \(input\.status \?\? "draft"\) === "sent" \? operationalToday\(\) : null,/g) ?? []).length)
      .toBe(2);
  });

  it("the routes named in the sent_at comment are ones the graph actually allows", () => {
    // A Revisor found the first version of that comment describing `sent -> draft -> sent`, an
    // edge the transition table does not contain. Prose cannot be trusted to stay in step with
    // a graph it merely describes, so the two routes it now names are checked against the
    // table itself. This is why the comment matters at all: it is the only place that explains
    // WHEN sent_at gets overwritten.
    expect(isValidQuotationTransition("sent", "follow_up"), "sent -> follow_up").toBe(true);
    expect(isValidQuotationTransition("follow_up", "sent"), "follow_up -> sent").toBe(true);
    expect(isValidQuotationTransition("sent", "revised"), "sent -> revised").toBe(true);
    expect(isValidQuotationTransition("revised", "sent"), "revised -> sent").toBe(true);
    // ...and the route the comment used to claim is still impossible, which is the whole point.
    expect(isValidQuotationTransition("sent", "draft"), "sent -> draft must NOT exist").toBe(false);
  });

  it("the comment names those routes and no longer names the impossible one", () => {
    const raw = RAW("app/quote/actions.ts");
    expect(raw).toContain("`sent -> follow_up -> sent`");
    expect(raw).toContain("`sent -> revised -> sent`");
    expect(raw, "the impossible edge must not be described as a route").not.toContain("(sent -> draft -> sent)");
  });

  it("...and at the status-transition site", () => {
    expect(ACTIONS()).toContain('if (to === "sent") patch.sent_at = operationalToday();');
  });

  it("sent_at is still null for anything that is not 'sent'", () => {
    // The ternary is what makes a draft carry no send date. Restated as a property so a future
    // edit that "simplifies" it into an unconditional stamp fails here.
    const a = ACTIONS();
    expect(a).toContain('=== "sent" ? operationalToday() : null');
    expect(a, "no unconditional stamp on insert").not.toMatch(/sent_at: operationalToday\(\),/);
  });
});

describe("the split window — why this matters for a partner-facing date", () => {
  it("at 01:30 Baku the two day sources really do differ", () => {
    expect(operationalToday(SPLIT)).toBe("2026-08-02");
    expect(utcDay(SPLIT)).toBe("2026-08-01");
    expect(operationalToday(SPLIT)).not.toBe(utcDay(SPLIT));
  });

  it("an offer sent in that band is now filed under today, not yesterday", () => {
    expect(operationalToday(SPLIT), "what sent_at now records").toBe("2026-08-02");
    expect(utcDay(SPLIT), "what it used to record — a day early, on a record a partner may quote back").toBe("2026-08-01");
  });

  it("outside the band both agree, so the change is four hours and not a new rule", () => {
    for (const iso of ["2026-08-01T09:00:00Z", "2026-08-01T19:59:00Z", "2026-12-15T06:00:00Z", "2026-02-28T10:00:00Z"]) {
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

  it("the value is still a bare day string, the shape the column stores", () => {
    expect(operationalToday(SPLIT)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(operationalToday(SPLIT), "not an instant").not.toContain("T");
  });
});

describe("FULL INSTANTS are untouched — the line this package must not cross", () => {
  it("all five updated_at stamps survive verbatim", () => {
    const a = ACTIONS();
    expect((a.match(/updated_at: new Date\(\)\.toISOString\(\)/g) ?? []).length).toBe(5);
    expect(a, "none narrowed to a day").not.toMatch(/updated_at: new Date\(\)\.toISOString\(\)\.slice/);
    expect(a, "none replaced by the operational day").not.toMatch(/updated_at:\s*operationalToday/);
  });

  it("both sale-ranges approval instants survive verbatim", () => {
    const a = ACTIONS();
    // Anchored on the approval call's own context: a bare /at:/ is a SUBSTRING of "updated_at:",
    // so it silently counted the five audit stamps as well.
    expect((a.match(/\{ userId, officeId, at: new Date\(\)\.toISOString\(\) \}/g) ?? []).length,
      "one per insert path").toBe(2);
    expect(a, "the approval stamp is an instant, not a day").not.toMatch(/officeId, at:\s*operationalToday/);
  });

  it("seven full instants in total, and exactly zero day-narrowed clocks", () => {
    const a = ACTIONS();
    expect((a.match(/new Date\(\)\.toISOString\(\)/g) ?? []).length, "5 updated_at + 2 approval at:").toBe(7);
    expect((a.match(/new Date\(\)\.toISOString\(\)\.slice\(0, 10\)/g) ?? []).length, "no day narrowing left").toBe(0);
  });

  it("an instant and a day are different questions, and only one of them moved", () => {
    const instant = SPLIT.toISOString();
    expect(instant).toBe("2026-08-01T21:30:00.000Z");
    expect(instant.slice(0, 10), "the UTC day inside it is NOT the operational day").not.toBe(operationalToday(SPLIT));
  });
});

describe("quote and template save semantics are neither loosened nor tightened", () => {
  it("PR #99's blank start-date refusal is intact — the builder still refuses", () => {
    const q = read("app/quote/QuoteClient.tsx");
    expect(q).toContain('const [startDate, setStartDate] = useState(init?.startDate ?? "");');
    expect(q).toContain("const startDateOk = hasStartDate(startDate);");
    expect(q).toContain("if (!startDateOk) { setSavedTone(\"err\"); setSavedMsg(`Save failed: ${START_DATE_REQUIRED}`); return; }");
    expect(q).toContain("disabled={saving || !startDateOk || !durationDecision.ok || tiersReadOnly}");
    expect(read("lib/quote/snapshot.ts"), "and the reader still invents nothing").toContain("startDate: str(o.startDate),");
  });

  it("PR #100's undated-template name is intact", () => {
    const q = read("app/quote/QuoteClient.tsx");
    expect(q).toContain("const name = (title || partnerName || templateAutoName(startDate)).trim();");
    const sd = read("lib/quote/startDate.ts");
    expect(sd).toContain('export const TEMPLATE_NO_DATE_LABEL = "no date";');
    expect(sd).toContain("hasStartDate(startDate) ? startDate : TEMPLATE_NO_DATE_LABEL");
  });

  it("Save Template is still allowed without a start date", () => {
    const q = read("app/quote/QuoteClient.tsx");
    const btn = q.slice(q.indexOf("<button onClick={onSaveTemplate}"));
    const disabledExpr = btn.slice(btn.indexOf("disabled={"), btn.indexOf("}", btn.indexOf("disabled={")) + 1);
    expect(disabledExpr).toBe("disabled={saving || tiersReadOnly}");
  });

  it("A-008 QUOTE-02 INVERTED — the marked-refusal vocabulary has left this action file", () => {
    const a = ACTIONS();
    // A-008 QUOTE-02 INVERTED. This pin read "marked refusals still marked", and it was right for
    // the date sweep that wrote it — that slice changed clocks, not transports. It is false now, on
    // purpose, and by the widest margin of any pin in the project: QUOTE-01 converted the two
    // quotation saves, QUOTE-02 the two template saves, and with them the LAST user of
    // `refuse` / `asRefusal` / `safeDatabaseMessage` in this file. Marking never worked on a thrown
    // server-action message — Next replaces it in a production build with generic page text plus a
    // digest — so what this pin was protecting had never actually reached an operator.
    expect(a, "the marked-refusal vocabulary is gone from this file entirely")
      .not.toMatch(/\brefuse\(|asRefusal|safeDatabaseMessage/);
    // What it was really guarding — that the file speaks ONE outcome vocabulary — is asserted here.
    expect(a).toContain('from "@/lib/ui/saveResult"');
    expect(a, "revalidatePath deliberately kept, per W3-002-A").toContain('revalidatePath("/quotations")');
  });

  it("no status, transition, duration or money rule was touched", () => {
    const a = ACTIONS();
    // PFR-AH4 RESTATED. The GUARD is untouched — same function, same arguments, same position
    // above the update — and that is all this pin was ever about. What changed is how its refusal
    // travels: it used to be `throw new Error(\`Invalid quotation transition ${from} → ${to}\`)`,
    // developer prose carrying the DATABASE spelling of two statuses, which Next then replaced in
    // production with its own generic page text plus a digest. It is RETURNED now, in the
    // operator's own vocabulary. Both halves are pinned, so neither the guard nor its transport
    // can be dropped quietly.
    expect(a).toContain("if (!isValidQuotationTransition(from, to)) return quotationRefused(quotationTransitionRefusedText(from, to));");
    expect(a, "and the developer sentence is gone for good").not.toContain("Invalid quotation transition");
    expect(a).toContain('from "@/lib/quote/status"');
    expect(a, "duration is still the delegated decision").toContain("normalizeSnapshotDuration(input.snapshot, duration.tourDuration)");
    expect(a, "start/end dates still come from that decision").toContain("start_date: duration.startDate,");
    expect(a, "validity is still the operator's own value").toContain("valid_until: input.validUntil || null,");
  });
});

describe("the deferred lists shrank by quote/actions.ts only", () => {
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

  it("quote/actions.ts has left the server deferred list", () => {
    expect(SERVER_LIST()).not.toContain("app/quote/actions.ts");
    expect(SERVER_LIST().length, "the slice really is the list, and it is not empty").toBeGreaterThan(40);
  });

  it("what remains is now NOTHING - PACK-D closed the last four", () => {
    // This asserted set equality with the four reservation money actions when PACK-C shipped.
    // PACK-D fixed them, so the expectation is superseded, not relaxed: same set-equality
    // check, against the empty set.
    const list = SERVER_LIST();
    const entries = (list.match(/\["(app\/[^"]+)"/g) ?? []).map((m) => m.slice(2, -1));
    expect(entries.sort()).toEqual([]);
    expect(list.length, "the slice really is the list, not an empty string").toBeGreaterThan(40);
  });

  it("if an entry is ever added back, it must still carry a real reason", () => {
    // Vacuous while the list is empty, and kept on purpose - see the same pairing in the
    // app-wide guard. The empty-set assertion above is what has teeth today.
    const list = SERVER_LIST();
    for (const m of list.match(/\["app\/[^"]+",\s*"([^"]*)"\]/g) ?? []) {
      const why = /,\s*"([^"]*)"\]/.exec(m)?.[1] ?? "";
      expect(why.length, m.slice(0, 60)).toBeGreaterThan(40);
      expect(why, m.slice(0, 60)).toMatch(/money|owner|persisted|product decision|out of scope/i);
    }
  });

  it("the client list is untouched by this slice", () => {
    for (const kept of ["app/quote/QuoteClient.tsx", "app/quote/multi/MultiQuoteClient.tsx"]) {
      expect(CLIENT_LIST(), kept).toContain(kept);
    }
  });
});
