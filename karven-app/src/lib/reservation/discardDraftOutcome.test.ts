// PFR-DD1 — the discard outcome module, EXECUTED. Every claim the "use server" and "use client"
// files can only be READ for is proved here by running the pure functions they call.
//
// The defect this covers: a stale second "Discard draft" produced an HTTP 500 and a red box
// containing Next's own production text — "An error occurred in the Server Components render… A
// digest property is included…" — because the action reported the RPC's refusal by THROWING.

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  type DiscardDraftOutcome, DISCARD_DRAFT_KINDS, DISCARD_RPC_SENTENCES,
  discardDiscarded, discardRefused, discardUnconfirmed, isDiscardDraftOutcome,
  discardDraftFailure, discardDraftTone, discardDraftReaction,
  DISCARD_NOT_PERMITTED, DISCARD_FINANCE_READ_ONLY, DISCARD_ALREADY_GONE,
  DISCARD_ALREADY_CANCELLED, DISCARD_FINALIZED, DISCARD_QUOTE_BASED, DISCARD_HAS_DATA,
  DISCARD_REFUSED, DISCARD_UNCONFIRMED, DISCARD_ACTION_UNCONFIRMED,
} from "./discardDraftOutcome";
import { reservationWriteTone } from "./reservationWriteOutcome";
import { quotationWriteTone } from "../quote/quotationWriteOutcome";

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, "..", "..", "..");
const MIGRATION = readFileSync(join(APP, "supabase", "migrations", "0074_direct_draft_discard.sql"), "utf8");

/** Every sentence this module can put in front of an operator. */
const SENTENCES = [
  DISCARD_NOT_PERMITTED, DISCARD_FINANCE_READ_ONLY, DISCARD_ALREADY_GONE,
  DISCARD_ALREADY_CANCELLED, DISCARD_FINALIZED, DISCARD_QUOTE_BASED, DISCARD_HAS_DATA,
  DISCARD_REFUSED, DISCARD_UNCONFIRMED, DISCARD_ACTION_UNCONFIRMED,
] as const;

describe("§1 the union and its guard", () => {
  it("has exactly three kinds and the constructors build them", () => {
    expect(DISCARD_DRAFT_KINDS).toEqual(["discarded", "refused", "unconfirmed"]);
    expect(discardDiscarded()).toEqual({ kind: "discarded" });
    expect(discardRefused("x", true)).toEqual({ kind: "refused", message: "x", offerCancel: true });
    expect(discardUnconfirmed("y")).toEqual({ kind: "unconfirmed", message: "y" });
  });

  it("the guard admits real outcomes and refuses everything else", () => {
    expect(isDiscardDraftOutcome({ kind: "discarded" })).toBe(true);
    expect(isDiscardDraftOutcome({ kind: "refused", message: "m", offerCancel: false })).toBe(true);
    expect(isDiscardDraftOutcome({ kind: "unconfirmed", message: "m" })).toBe(true);
    // a refusal WITHOUT the hint is not an outcome — the bar would silently lose the Cancel exit
    expect(isDiscardDraftOutcome({ kind: "refused", message: "m" })).toBe(false);
    expect(isDiscardDraftOutcome({ kind: "refused", offerCancel: true })).toBe(false);
    expect(isDiscardDraftOutcome({ kind: "unconfirmed" })).toBe(false);
    for (const junk of [null, undefined, "discarded", 0, 1, true, [], { kind: "saved" }, {}])
      expect(isDiscardDraftOutcome(junk), `${JSON.stringify(junk)} is not an outcome`).toBe(false);
  });
});

/** The sentence an outcome carries, if it carries one. A discard that SUCCEEDED has none — the
 *  bar navigates away — so the union genuinely does not have a `message` everywhere. */
const msg = (o: DiscardDraftOutcome): string => (o.kind === "discarded" ? "" : o.message);

describe("§2 the classifier — every answer the RPC can give", () => {
  const CASES: ReadonlyArray<readonly [string, string, boolean]> = [
    ["Not found or not permitted.", DISCARD_ALREADY_GONE, false],
    ["Finance is read-only for reservation authoring.", DISCARD_FINANCE_READ_ONLY, false],
    ["This reservation is already cancelled.", DISCARD_ALREADY_CANCELLED, false],
    ["Quote-based reservations cannot be discarded — cancel them instead.", DISCARD_QUOTE_BASED, true],
    ["This reservation is finalized — cancel it instead of discarding.", DISCARD_FINALIZED, true],
    ["This reservation already has operational or financial data. Cancel it instead.", DISCARD_HAS_DATA, true],
  ];

  it("THE LIVE REPRO: a stale second discard is an authored refusal, never a throw", () => {
    // Exactly what PostgREST hands back when 0074 raises on a row that is no longer there.
    const out = discardDraftFailure({ code: "P0001", message: "Not found or not permitted." });
    expect(out.kind).toBe("refused");
    expect(msg(out)).toBe(DISCARD_ALREADY_GONE);
    expect(msg(out)).toContain("already deleted");
    expect(msg(out)).toContain("refresh the page");
    expect(discardDraftTone(out), "a refusal is never green").toBe("err");
  });

  it("each raised sentence maps to ITS authored sentence and ITS Cancel-exit hint", () => {
    for (const [raised, text, offerCancel] of CASES) {
      const out = discardDraftFailure({ code: "P0001", message: raised });
      expect(out.kind, raised).toBe("refused");
      if (out.kind !== "refused") continue;
      expect(out.message, raised).toBe(text);
      expect(out.offerCancel, `${raised} → offerCancel`).toBe(offerCancel);
      expect(out.message, "the database's own words are never forwarded").not.toBe(raised);
    }
  });

  it("the raised sentences are the migration's, verbatim — a reword fails HERE, not in production", () => {
    expect(DISCARD_RPC_SENTENCES).toHaveLength(6);
    expect([...DISCARD_RPC_SENTENCES].sort()).toEqual([...CASES.map((c) => c[0])].sort());
    for (const raised of DISCARD_RPC_SENTENCES)
      expect(MIGRATION, `0074 must still raise: ${raised}`).toContain(`raise exception '${raised}'`);
  });

  it("an answer it does not recognise is refused generically — never echoed", () => {
    const raw = 'permission denied for table reservation';
    const out = discardDraftFailure({ code: "42501", message: raw });
    expect(out.kind).toBe("refused");
    expect(msg(out)).toBe(DISCARD_REFUSED);
    expect(JSON.stringify(out)).not.toContain(raw);
    expect(JSON.stringify(out)).not.toContain("42501");
  });

  it("an answer that merely CONTAINS a known sentence does not get that sentence's meaning", () => {
    // Substring matching here would let a longer database string steer the refusal — and, worse,
    // hand an operator the Cancel exit on a failure that has nothing to do with child rows.
    const out = discardDraftFailure({
      code: "P0001",
      message: 'ERROR: This reservation already has operational or financial data. Cancel it instead. CONTEXT: PL/pgSQL function',
    });
    expect(msg(out)).toBe(DISCARD_REFUSED);
    expect(out.kind === "refused" && out.offerCancel).toBe(false);
  });

  it("a sentence 0074 raises IS the answer, code or no code", () => {
    // Written after the first version of this test asserted the opposite and was wrong. One of
    // the six exact sentences can only have been produced by the RPC raising it — no transport
    // failure invents that string — so it is STRONGER evidence that the database decided than the
    // presence of a code is. The code check below is the fallback for everything else, not the
    // gate in front of this.
    const out = discardDraftFailure({ message: "Not found or not permitted." });
    expect(out.kind).toBe("refused");
    expect(msg(out)).toBe(DISCARD_ALREADY_GONE);
  });

  it("NO CODE means NO ANSWER — the one branch that must not claim nothing was deleted", () => {
    for (const err of [
      { code: "", message: "TypeError: fetch failed" },
      { code: null, message: null },
      null, undefined,
    ]) {
      const out = discardDraftFailure(err);
      expect(out.kind, JSON.stringify(err)).toBe("unconfirmed");
      expect(msg(out)).toBe(DISCARD_UNCONFIRMED);
      expect(discardDraftTone(out)).toBe("warn");
      expect(msg(out), "it must not claim an outcome it does not have")
        .not.toContain("nothing was deleted");
    }
  });
});

describe("§3 the bar's reaction — success is the ONLY thing that leaves the page", () => {
  it("a real discard, and nothing else, is `done`", () => {
    const ok = discardDraftReaction(discardDiscarded());
    expect(ok).toEqual({ done: true, message: "", tone: "ok", offerCancel: false });
  });

  it("a refusal keeps the operator here, in red, with the Cancel exit it was given", () => {
    const r = discardDraftReaction(discardRefused(DISCARD_HAS_DATA, true));
    expect(r.done, "NOTHING WAS DELETED — a refusal must never navigate").toBe(false);
    expect(r.message).toBe(DISCARD_HAS_DATA);
    expect(r.tone).toBe("err");
    expect(r.offerCancel, "the dead end the string sniff used to prevent").toBe(true);
    const plain = discardDraftReaction(discardRefused(DISCARD_ALREADY_GONE, false));
    expect(plain.offerCancel, "…and it is not offered where it makes no sense").toBe(false);
  });

  it("a lost answer keeps the operator here, in AMBER, and offers no exit it cannot justify", () => {
    const r = discardDraftReaction(discardUnconfirmed(DISCARD_UNCONFIRMED));
    expect(r).toEqual({ done: false, message: DISCARD_UNCONFIRMED, tone: "warn", offerCancel: false });
  });

  it("ANYTHING it does not recognise is a lost answer, never a success", () => {
    // The `void`-returning action this replaced resolved with `undefined` on success. If an old
    // build, a cached bundle or a future refactor ever hands that back, the bar must NOT read it
    // as "the draft is gone" and navigate away from a draft that is still there.
    for (const junk of [undefined, null, "", "ok", 0, 1, true, {}, { kind: "saved" },
      [], { kind: "refused", message: "m" }, { kind: "unconfirmed" }, { message: "m" }]) {
      const r = discardDraftReaction(junk);
      expect(r.done, `${JSON.stringify(junk)} must not be read as a deletion`).toBe(false);
      expect(r.message).toBe(DISCARD_ACTION_UNCONFIRMED);
      expect(r.tone).toBe("warn");
      expect(r.offerCancel).toBe(false);
    }
  });

  it("it never reads `.message` off a thrown Error — that is the door the digest came through", () => {
    const digest = new Error(
      "An error occurred in the Server Components render. The specific message is omitted in "
      + "production builds to avoid leaking sensitive details. A digest property is included on "
      + "this error instance which may provide more details about the nature of the error.");
    const r = discardDraftReaction(digest);
    expect(r.done).toBe(false);
    expect(r.message).toBe(DISCARD_ACTION_UNCONFIRMED);
    expect(r.message).not.toContain("digest");
    expect(r.message).not.toContain("Server Components");
  });
});

describe("§4 tone is total, and the three write modules agree kind for kind", () => {
  it("every kind has a tone and none of them is green except a completed delete", () => {
    const all: DiscardDraftOutcome[] = [
      discardDiscarded(), discardRefused("m", false), discardRefused("m", true), discardUnconfirmed("m"),
    ];
    for (const o of all) expect(["ok", "warn", "err"]).toContain(discardDraftTone(o));
    expect(discardDraftTone(discardDiscarded())).toBe("ok");
    expect(all.filter((o) => discardDraftTone(o) === "ok")).toHaveLength(1);
  });

  it("the promised generalisation is not here yet, so the agreement is ASSERTED instead", () => {
    // lib/reservation/reservationWriteOutcome says the shape should be lifted into one module the
    // moment a THIRD screen needs it. This is that third screen, and the debt is deliberately not
    // paid inside a one-button ticket (see this module's header). This test is what stands in for
    // it: the three mappings must agree, kind for kind, or one screen starts spelling "amber"
    // differently from the others.
    expect(discardDraftTone(discardDiscarded())).toBe(reservationWriteTone({ kind: "saved" }));
    expect(discardDraftTone(discardDiscarded())).toBe(quotationWriteTone({ kind: "saved" }));
    expect(discardDraftTone(discardRefused("m", false))).toBe(reservationWriteTone({ kind: "refused", message: "m" }));
    expect(discardDraftTone(discardRefused("m", false))).toBe(quotationWriteTone({ kind: "refused", message: "m" }));
    expect(discardDraftTone(discardUnconfirmed("m"))).toBe(reservationWriteTone({ kind: "unconfirmed", message: "m" }));
    expect(discardDraftTone(discardUnconfirmed("m"))).toBe(quotationWriteTone({ kind: "unconfirmed", message: "m" }));
  });
});

describe("§5 no sentence this module can print carries database or framework text", () => {
  const BANNED = [
    "digest", "application error", "client-side exception", "server components",
    "omitted in production", "an error occurred in the",
    "pgrst", "42501", "23505", "p0001", "sqlstate", "row-level security", "permission denied",
    "reservation_service_line", "reservation_hold", "auth_can_manage_office", "public.reservation",
    "null", "undefined", "error:",
  ];

  it("every authored sentence is operator prose, and there are ten of them", () => {
    expect(new Set(SENTENCES).size, "no two sentences are the same string").toBe(SENTENCES.length);
    expect(SENTENCES).toHaveLength(10);
    for (const s of SENTENCES) {
      const low = s.toLowerCase();
      for (const bad of BANNED) expect(low, `a sentence must not carry "${bad}"`).not.toContain(bad);
      expect(s.length, `long enough to be a sentence: ${s}`).toBeGreaterThan(45);
      expect(s.length, `short enough to read: ${s}`).toBeLessThan(220);
      expect(s, `punctuated: ${s}`).toMatch(/[.!?]$/);
    }
  });

  it("THE ANTI-PROBE SENTENCE KEEPS BOTH CAUSES — it must never collapse to one", () => {
    // PFR-DD2. A mutation run on this slice found the hole: `DISCARD_ALREADY_GONE` could be cut
    // down to "This draft was already deleted." and every test in this file still passed — it
    // would still be long, punctuated, free of database text and still say "nothing was deleted".
    //
    // That collapse matters. 0074's RPC deliberately raises ONE sentence for two different facts:
    // the row is gone, or it exists and this operator may not see it. Saying only "already
    // deleted" confirms that no such reservation exists; saying only "not yours" confirms that it
    // DOES exist and belongs to someone else. Either half alone turns Discard draft into a probe
    // for other offices' bookings. Both halves and the disjunction that keeps them undecided are
    // pinned here, and PR #148 pinned the identical property on the Templates screen's twin.
    expect(DISCARD_ALREADY_GONE, "the gone half").toContain("was already deleted");
    expect(DISCARD_ALREADY_GONE, "the not-yours half").toContain("not yours to delete");
    expect(DISCARD_ALREADY_GONE, "…and neither is asserted over the other")
      .toContain("already deleted, or it is not yours to delete");
    for (const tell of ["does not exist", "no such", "was never", "belongs to"])
      expect(DISCARD_ALREADY_GONE.toLowerCase(), `"${tell}" would answer the probe`).not.toContain(tell);
    // The RPC really does answer both with one raised sentence — the property this pin protects
    // is worthless if the server ever starts distinguishing them.
    expect(DISCARD_RPC_SENTENCES).toContain("Not found or not permitted.");
  });

  it("every refusal says nothing was deleted; the two unconfirmed ones deliberately do not", () => {
    for (const s of [DISCARD_NOT_PERMITTED, DISCARD_FINANCE_READ_ONLY, DISCARD_ALREADY_GONE,
      DISCARD_FINALIZED, DISCARD_QUOTE_BASED, DISCARD_HAS_DATA, DISCARD_REFUSED])
      expect(s.toLowerCase(), `a refusal states its own harmlessness: ${s}`)
        .toContain("nothing was deleted");
    expect(DISCARD_ALREADY_CANCELLED.toLowerCase(), "…and the cancelled one says there was nothing to delete")
      .toContain("nothing to delete");
    for (const s of [DISCARD_UNCONFIRMED, DISCARD_ACTION_UNCONFIRMED]) {
      expect(s.toLowerCase()).not.toContain("nothing was deleted");
      expect(s.toLowerCase(), "it says GO AND LOOK instead").toContain("look before you try again");
    }
  });

  it("the three refusals that offer the Cancel exit say so in words too", () => {
    for (const s of [DISCARD_FINALIZED, DISCARD_QUOTE_BASED, DISCARD_HAS_DATA])
      expect(s.toLowerCase(), `the button swap must be explained: ${s}`).toContain("cancel it instead");
    // …and the sentence for a draft that is already gone must NOT send them to a button that is
    // not there — there is nothing left to cancel.
    expect(DISCARD_ALREADY_GONE.toLowerCase()).not.toContain("cancel it instead");
  });
});
