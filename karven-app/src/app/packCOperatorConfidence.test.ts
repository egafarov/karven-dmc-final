// PACK C — operator-confidence UX polish (2026-07-29). App-only, no migration.
// The theme is one sentence: a write that succeeded must SAY so. A silent success is
// indistinguishable from a click that did nothing, and an operator who cannot tell them apart
// saves twice — which is how duplicate service lines and duplicate holds are actually made.
// Source-pins only (no rendering), matching the repo's *StructuralGuard pattern.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const read = (...p: string[]) => readFileSync(join(process.cwd(), "src", ...p), "utf8");

const direct = read("app", "reservations", "[id]", "DirectServicesPanel.tsx");
const detail = read("app", "reservations", "[id]", "ReservationDetailClient.tsx");
const holdAlerts = read("lib", "reservation", "holdAlerts.ts");
const holdGuards = read("lib", "reservation", "holdGuards.ts");

describe("Pack C / C1 — direct service lines answer back when they save", () => {
  it("has a success channel that is SEPARATE from the amber problem box", () => {
    // Two channels, two meanings. Reusing the amber `role="alert"` box for good news is how a
    // screen teaches its users that amber means nothing in particular.
    expect(direct).toContain("const [ok, setOk] = useState<string | null>(null);");
    expect(direct).toContain('role="status" aria-live="polite"');
    expect(direct).toContain("border-emerald-300 bg-emerald-50");
    // …and the problem box keeps its own, assertive role.
    expect(direct).toContain('role="alert"');
  });

  it("names what actually happened — added vs saved vs cancelled", () => {
    expect(direct).toContain('setOk(isNew ? "Service added." : "Service saved.");');
    expect(direct).toContain('setOk("Service cancelled — it is kept in the cancelled list below.");');
    expect(direct).toContain('const isNew = editingId === "";');
  });

  it("the live region is permanently mounted so the announcement cannot be swallowed", () => {
    // A live region that is inserted into the DOM already containing its text is treated as
    // initial content by several screen-reader/browser pairs and never spoken — the one failure
    // that leaves a blind operator pressing Save a second time.
    expect(direct).toContain('<div role="status" aria-live="polite" aria-atomic="true">');
    expect(direct).not.toMatch(/\{ok && editingId === null && <div role="status"/);
  });

  it("a half-landed save stays amber — the green line never covers a catalog failure", () => {
    // The optional catalog copy can fail on its own while the service line itself is safely on the
    // reservation. Showing a green "Service saved." beside that amber sentence invites the reader
    // to take the green half and walk away believing the catalog entry exists.
    expect(direct).toContain("let catalogProblem: string | null = null;");
    expect(direct).toContain("if (catalogProblem) setMsg(`Service saved. ${catalogProblem}`);");
    expect(direct).toContain("else setOk(isNew");
  });

  it("clears the previous success before every new action, so a stale green line cannot linger", () => {
    // A success from the LAST save sitting above a form that just refused is a lie by adjacency.
    expect(direct).toContain("setBusy(true); setMsg(null); setOk(null);");
    expect((direct.match(/setOk\(null\)/g) ?? []).length).toBeGreaterThanOrEqual(4); // openNew, openEdit, save, cancel
  });

  it("changes NO pricing arithmetic and keeps the money-separation wording", () => {
    // Pack C is feedback only. The line totals still come from the shared pure helper, per-line
    // computed differences still do not exist on this panel, and the RP4 sentence that keeps
    // margin words off an operator screen is untouched.
    expect(direct).toContain("lineTotal, effectiveQty, emptyServiceLineDraft, validateServiceLineDraft,");
    expect(direct).toContain("there is no automatic markup");
    // Every money figure on this panel is still the shared pure helper's answer — Pack C added no
    // arithmetic of its own, and the panel still computes no per-line difference.
    expect(direct).toContain("const totalSale = active.reduce((s, l) => s + lineTotal(l.sell_basis, Number(l.sell_qty), Number(l.sell_unit_price)), 0);");
    // A per-line difference would be written as one lineTotal minus another (the raw columns are
    // never used bare here), so THAT is the shape to ban — across newlines, and by the words such a
    // column would have to be labelled with.
    expect(direct).not.toMatch(/lineTotal\([\s\S]{0,120}?\)\s*-\s*lineTotal\(/);
    expect(direct).not.toMatch(/\b(margin|uplift|spread)\b/i);
  });
});

describe("Pack C / C2 — the hold form finally says the hold landed (S3e-3 deferred)", () => {
  it("keeps the guarded bare-thunk wrap() shape AND adds a guarded success line", () => {
    expect(detail).toContain("if (await wrap(() => addHold(r.id,");
    expect(detail).not.toContain("wrap(async () => { await addHold(");
    expect(detail).toContain('if (kind === "saved") setMsg("Hold added.");');
  });

  it("the success flag is a LOCAL of the call, never shared screen state", () => {
    // This is the whole safety of the success line, and the first draft of Pack C got it wrong.
    // `wrap` returns LANDED, which is true for a saved-but-incomplete write too, so printing a
    // success on LANDED would paint over the amber sentence wrap had just written. A screen-wide
    // ref does not fix that: the hold-row cells write on blur and are NOT disabled while busy, so
    // a row edit started first can resolve first and arm the flag — carrying its clean outcome
    // into this message and erasing the very warning the flag exists to protect. The flag must
    // therefore belong to this invocation and be set by the action's own promise.
    //   A-008 SLICE 1 — the flag is still a LOCAL set by the action's OWN promise, which is the
    // whole point of this test and is unchanged. What moved is only what the promise now carries:
    // `addHold` RETURNS its lost-answer sentence instead of throwing it, so the `.then` reads that
    // value rather than assuming a resolve means a clean write. `clean` is still armed only when
    // the database actually confirmed (`u === null`), so a lost answer can no longer print
    // "Hold added." — which the old `clean = true` on any resolve would now have done.
    // UPDATED BY THE A-008 HOLD TRANSPORT SLICE. `clean` was a boolean because the only two
    // outcomes the call site could tell apart were "resolved" and "lost answer". There are three,
    // and the third — the hold LANDED but the option-release recompute after it failed — used to
    // arrive by throwing, which is why it never needed a flag here. It cannot arrive that way any
    // more: Next replaces a thrown server-action message in production, so the prefix `wrap`
    // matched on never came, and a saved hold was reported RED. The action returns its outcome now
    // and the flag is that outcome. The protection this test exists for is unchanged: the value is
    // still a LOCAL of this invocation, still set by the action's OWN promise, so a row edit that
    // resolves first cannot carry its result into this message.
    expect(detail).toContain("let outcome: HoldWriteOutcome | null = null;");
    expect(detail).toContain(".then((o) => { outcome = o; return o; })");
    expect(detail, "the outcome must be RETURNED too, or wrap cannot render its amber")
      .toMatch(/\.then\(\(o\) => \{ outcome = o; return o; \}\)/);
    expect(detail, "a bare resolve must no longer count as a clean write").not.toContain(".then(() => { clean = true; })");
    expect(detail).not.toContain("cleanWrite");
    // …and `wrap` itself is back to exactly what s3e2 pins — Pack C left its contract alone.
    expect(detail).toMatch(/setSaving\(true\); setMsg\(null\); setMsgErr\(false\); setMsgWarn\(false\);\s*\r?\n/);
    // `wrap` now inspects the RESOLVED value as well as the thrown one, because a hold write
    // reports its outcome instead of throwing it. The renderer is type-guarded, so every other
    // panel sharing this wrapper is untouched — which is what Pack C cared about.
    // HHR-01 RESTATED — `wrap` now takes its LANDED answer from the renderer too, because the
    // outcome gained a `refused` kind that did not land. Same call, same place, same try; the
    // type guard that keeps every other panel out of it is untouched, which is Pack C's concern.
    expect(detail).toContain("try { landed = renderHoldOutcome(await fn()); }");
    expect(detail).toContain("landed = m.startsWith(SAVED_BUT); setMsg(m); setMsgErr(!landed); setMsgWarn(landed);");
  });

  it("the deadline field says it saved, in the status-aware words", () => {
    // "Save deadline" writes the one date every hold alert on four screens derives from, and said
    // nothing. The heading is vocabulary-aware, so a confirmed booking never reads "option".
    expect(detail).toContain("setMsg(optDate ? `${deadlineHeading} saved: ${optDate}.` : `${deadlineHeading} cleared.`);");
  });

  it("'Draft from the booking' answers, and does not oversell what it created", () => {
    // PFR-E1-C moved the three sentences into lib/reservation/draftHoldsResult.ts, because the
    // action now reports WHICH decision it reached and the wording is part of that answer. The
    // literals below therefore assert the module, not the component — same words, one owner. The
    // client is pinned to render them rather than re-type them, which is the stronger claim.
    expect(detail).toContain("const res = await createDefaultHolds(r.id);");
    expect(detail).toContain("const said = draftHoldsMessage(res);");
    const copy = read("lib", "reservation", "draftHoldsResult.ts");
    // The seeded lines carry 0 rooms and status Waiting (holdActions seeds `rooms: 0`), while the
    // add form beside this button REFUSES a 0-room hold. Announcing a bare count would hand the
    // operator N rows that look like held space and hold none, so the count names its own caveat.
    expect(copy).toContain("Drafted ${count} hold line(s) from the booking — each one still shows 0 rooms and is Waiting.");
    // …and the no-hotel answer is now reachable ONLY when the booking really names no hotel: the
    // "it already has holds" case has its own sentence, so the two can no longer be confused. That
    // ambiguity — one message for two decisions — is exactly what PFR-E1-C removed.
    expect(copy).toContain("Nothing to draft — the booking does not name a hotel yet.");
    expect(copy).toContain("This reservation already has hotel holds, so nothing was drafted.");
    expect(detail).not.toContain("this reservation already has holds, or the booking names no hotels");
  });

  it("the holds panel has a real heading and closed rows are readable", () => {
    // A styled <div> is not a heading to anything but the eye, so heading navigation skipped the
    // whole hold table. Same classes → no visual change.
    expect(detail).toContain('<h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Hotel holds</h2>');
    // slate-400 on white is ~2.6:1 — below the 4.5:1 floor — and a released hold line is a record
    // an operator has to be able to read. slate-600 clears the floor on white AND on the red-50 /
    // amber-50 the whole card takes when the deadline is overdue or due soon, which slate-500 did
    // not (4.35:1). The strike-through carries the distinction without relying on colour.
    expect(detail).toContain('"text-slate-600 line-through decoration-slate-400"');
    // Scoped to the hold row, not the file: other tables here legitimately strike rows through.
    const row = detail.slice(detail.indexOf("<tr key={h.id}"), detail.indexOf("aria-label=\"Hotel name\""));
    expect(row.length, "the hold-row slice must be bounded and non-empty").toBeGreaterThan(60);
    expect(row).not.toContain("text-slate-400");
  });
});

describe("Pack C / C3 — S3e-4 deferred: the stale time-zone note is corrected", () => {
  it("drops the claim that the zone question is still open, without overclaiming the fix", () => {
    // This is a COMMENT pin by design — holdGuards is pinned pure, so it cannot import the seam.
    // The value is that the note no longer tells the next reader the question is unanswered, and
    // no longer claims more than the hold surfaces (quotation expiry still reads a UTC day).
    expect(holdGuards).not.toContain("owner Q-b defers TZ hardening");
    expect(holdGuards).toContain("S3e-4 settled it for every hold clock, chip and countdown");
    expect(holdGuards).toContain("Elsewhere in the app the seam is still");
  });
});

describe("Pack C — Pack B hold vocabulary is untouched", () => {
  it("both vocabularies, the heading map and the shared actionability gate are still exported", () => {
    for (const s of [
      "export const HOLD_ALERT_TEXT = Object.freeze({",
      "export const HOLD_ALERT_TEXT_OPERATIONAL = Object.freeze({",
      "export const HOLD_DEADLINE_HEADING = Object.freeze({",
      "export const holdDeadlineActionable = (",
      'due_soon: "Hotel release due soon"',
      'overdue: "Hotel release overdue"',
      'unbacked: "No held rooms behind this deadline"',
      'operational: "Hotel hold deadline"',
    ]) expect(holdAlerts).toContain(s);
  });

  it("the detail screen still picks its words from the classifier, never by hard-coding one", () => {
    expect(detail).toContain("const deadlineVocab = holdAlertVocabulary(r.status);");
    expect(detail).toContain('const deadlineHeading = deadlineVocab === "option" ? HOLD_DEADLINE_HEADING.option : HOLD_DEADLINE_HEADING.operational;');
    expect(detail).toContain("const deadlineLive = holdDeadlineActionable(r.status, r.start_date, today);");
  });

  it("Pack C's new success strings say nothing about deadlines, releases or options", () => {
    // Read the literals OUT OF THE SOURCE — a list retyped in the test would pass even if the
    // screen said "Service saved — option released."
    const oks = [...direct.matchAll(/setOk\("([^"]+)"\)/g)].map((m) => m[1])
      .concat([...direct.matchAll(/setOk\(isNew \? "([^"]+)" : "([^"]+)"\)/g)].flatMap((m) => [m[1], m[2]]))
      .concat([...detail.matchAll(/setMsg\("(Hold added\.[^"]*)"\)/g)].map((m) => m[1]));
    expect(oks.length, "the success strings must actually have been found in source").toBeGreaterThanOrEqual(4);
    for (const s of oks) expect(s.toLowerCase(), s).not.toMatch(/\b(option|overdue|due soon)\b/);
  });
});

// The broad anti-leak sweep (all five partner documents + both invoice files, and the money
// tokens) already lives in s3e4StructuralGuard.test.ts and directReservationDocs.test.ts. This
// block deliberately guards only the NEW surface Pack C created — the operator success strings —
// so it does not advertise coverage it is not providing.
describe("Pack C — Pack C's own strings never reach a partner document", () => {
  const DOCS = [
    ["app", "reservations", "[id]", "voucher", "page.tsx"],
    ["app", "reservations", "[id]", "rooming-list", "page.tsx"],
    ["app", "reservations", "[id]", "final-itinerary", "page.tsx"],
    ["app", "reservations", "[id]", "guide-sheet", "page.tsx"],
    ["app", "quotations", "[id]", "sales-itinerary", "page.tsx"],
  ];
  it("no document carries an operator success line, the services panel or the hold vocabulary", () => {
    for (const p of DOCS) {
      const src = read(...p);
      for (const banned of [
        "DirectServicesPanel", "holdAlerts", "holdDisplay", "holdsBoard",
        "HOLD_ALERT_TEXT", "HOLD_DEADLINE_HEADING",
        "Service added.", "Service saved.", "Service cancelled", "Hold added.",
        "Drafted", "hold line(s)",
      ]) expect(src, `${p.join("/")} must not contain ${banned}`).not.toContain(banned);
    }
  });
});

describe("Pack C — app-only: zero new migrations", () => {
  it("adds no migration file (highest stays 0078)", () => {
    const migs = readdirSync(join(process.cwd(), "supabase", "migrations")).filter((f) => f.endsWith(".sql"));
    const highest = Math.max(...migs.map((f) => parseInt(f.slice(0, 4), 10)).filter((n) => !Number.isNaN(n)));
    // Ceiling only. A count equality would additionally assert the numbering is gapless and that
    // no supplementary .sql may ever exist — assumptions this pack has no business making, and
    // which would fail the first legitimate 0079 under a heading that names the wrong pack.
    // That 0079 has now arrived (PCL-01), so the ceiling assertion becomes a REGISTER: every file
    // above 0078 is named, and one that is not named still fails under this pack's heading.
    void highest;
    const above = migs.filter((f) => Number(f.slice(0, 4)) > 78).sort();
    expect(above, "Pack C is app-only — it must add no migration").toEqual([
      "0079_partner_catalogue_lockdown.sql", // PCL-01 — partner catalogue RLS. NOT Pack C.
      "0080_partner_binding_visibility.sql", // PCL-02 — partner binding visibility. NOT Pack C.
      "0081_itinerary_readview_anon_revoke.sql", // SEC-01 — anon EXECUTE revoke. NOT Pack C.
      "0082_old_write_rpcs_anon_revoke.sql", // SEC-02 — anon revoke, four write RPCs. NOT Pack C.
      "0083_hotel_catalogue_role_write.sql", // HOTEL-RLS-01 — hotel catalogue write RLS. NOT Pack C.
      "0084_hotel_catalogue_audit.sql", // HOTEL-AUDIT-01 — hotel catalogue audit trail. NOT Pack C.
    ]);
  });
});
