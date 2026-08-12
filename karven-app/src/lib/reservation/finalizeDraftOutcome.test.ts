// PFR-FD1 — the finalize outcome module, EXECUTED. `finalizeDirectReservation` is a "use server"
// file no test can import, so every claim about it is pinned in
// app/reservations/directDraftFinalizeRawDigestPfrFd1.test.ts — but the SENTENCES, the classifier
// and the bar's reaction are pure, and they are run here.
//
// The debt this closes: finalize reported ALL of its decisions by throwing. Eleven of those were
// authored sentences an operator could act on ("A partner or company name is required…"), and in a
// production build every one of them was replaced by Next's generic page text plus a `digest`.

import { describe, it, expect } from "vitest";
import {
  type FinalizeDraftOutcome, FINALIZE_SENTENCES, finalizeWriteFailure, finalizeDraftReaction,
  FINALIZE_NOT_PERMITTED, FINALIZE_FINANCE_READ_ONLY, FINALIZE_READ_FAILED, FINALIZE_NOT_DIRECT,
  FINALIZE_ALREADY_CANCELLED, FINALIZE_PARTNER_REQUIRED, FINALIZE_PARTNER_NOT_VISIBLE,
  FINALIZE_DATES_REQUIRED, FINALIZE_DATES_ORDER, FINALIZE_PAX_REQUIRED, FINALIZE_SALE_CURRENCY,
  FINALIZE_NOT_FOUND, FINALIZE_WRITE_REFUSED, FINALIZE_WRITE_UNCONFIRMED,
  FINALIZE_ACTION_UNCONFIRMED,
} from "./finalizeDraftOutcome";
import {
  reservationSaved, reservationRefused, reservationUnconfirmed, reservationWriteTone,
  RESERVATION_WRITE_KINDS,
} from "./reservationWriteOutcome";
import { discardDraftReaction, discardDiscarded } from "./discardDraftOutcome";

const msg = (o: FinalizeDraftOutcome): string => (o.kind === "saved" ? "" : o.message);

describe("§1 the union is REUSED, not re-declared", () => {
  it("finalize answers over the same three kinds as every other reservation write", () => {
    // PR #144's module promised the shape would be lifted "the moment a THIRD screen needs it" and
    // then declined, because its payload carried an extra `offerCancel`. Finalize's does not, so
    // the debt is paid the cheap way: this module adds vocabulary and nothing else.
    expect(RESERVATION_WRITE_KINDS).toEqual(["saved", "refused", "unconfirmed"]);
    const ok: FinalizeDraftOutcome = reservationSaved();
    expect(ok).toEqual({ kind: "saved" });
    expect(reservationRefused(FINALIZE_NOT_FOUND)).toEqual({ kind: "refused", message: FINALIZE_NOT_FOUND });
    expect(reservationUnconfirmed(FINALIZE_WRITE_UNCONFIRMED))
      .toEqual({ kind: "unconfirmed", message: FINALIZE_WRITE_UNCONFIRMED });
  });

  it("and therefore inherits the one tone mapping, rather than spelling amber a second time", () => {
    expect(reservationWriteTone(reservationSaved())).toBe("ok");
    expect(reservationWriteTone(reservationRefused("m"))).toBe("err");
    expect(reservationWriteTone(reservationUnconfirmed("m"))).toBe("warn");
  });
});

describe("§2 the classifier — decided, or never heard back", () => {
  it("a coded answer is a REFUSAL: the database processed the statement and rejected it", () => {
    for (const code of ["42501", "23505", "P0001", "PGRST116", "23514"]) {
      const out = finalizeWriteFailure({ code });
      expect(out.kind, code).toBe("refused");
      expect(msg(out)).toBe(FINALIZE_WRITE_REFUSED);
      expect(reservationWriteTone(out)).toBe("err");
    }
  });

  it("NO code means NO answer — amber, and it must not claim nothing was changed", () => {
    for (const err of [{ code: "" }, { code: null }, {}, null, undefined]) {
      const out = finalizeWriteFailure(err);
      expect(out.kind, JSON.stringify(err)).toBe("unconfirmed");
      expect(msg(out)).toBe(FINALIZE_WRITE_UNCONFIRMED);
      expect(reservationWriteTone(out), "a lost answer is NEVER a red decision").toBe("warn");
      expect(msg(out).toLowerCase()).not.toContain("nothing was changed");
    }
  });

  it("it reads the CODE and never the message — that is the door the digest came through", () => {
    const out = finalizeWriteFailure({
      code: "42501",
      message: 'permission denied for table reservation',
    } as { code: string });
    expect(JSON.stringify(out)).not.toContain("permission denied");
    expect(JSON.stringify(out)).not.toContain("42501");
    expect(msg(out)).toBe(FINALIZE_WRITE_REFUSED);
  });
});

describe("§3 the bar's reaction — only a real `saved` refreshes the page", () => {
  it("a finalized draft is `done`, with no message and no colour to argue about", () => {
    expect(finalizeDraftReaction(reservationSaved()))
      .toEqual({ done: true, message: "", tone: "ok" });
  });

  it("every refusal keeps the operator here, in red, with its own sentence", () => {
    for (const sentence of [
      FINALIZE_NOT_PERMITTED, FINALIZE_FINANCE_READ_ONLY, FINALIZE_READ_FAILED, FINALIZE_NOT_DIRECT,
      FINALIZE_ALREADY_CANCELLED, FINALIZE_PARTNER_REQUIRED, FINALIZE_PARTNER_NOT_VISIBLE,
      FINALIZE_DATES_REQUIRED, FINALIZE_DATES_ORDER, FINALIZE_PAX_REQUIRED, FINALIZE_SALE_CURRENCY,
      FINALIZE_NOT_FOUND, FINALIZE_WRITE_REFUSED,
    ]) {
      const r = finalizeDraftReaction(reservationRefused(sentence));
      expect(r.done, `NOTHING WAS CHANGED — ${sentence}`).toBe(false);
      expect(r.message).toBe(sentence);
      expect(r.tone).toBe("err");
    }
  });

  it("a lost answer is AMBER, never the red of a decision", () => {
    for (const sentence of [FINALIZE_WRITE_UNCONFIRMED, FINALIZE_ACTION_UNCONFIRMED]) {
      const r = finalizeDraftReaction(reservationUnconfirmed(sentence));
      expect(r).toEqual({ done: false, message: sentence, tone: "warn" });
    }
  });

  it("ANYTHING it does not recognise is a lost answer, never a success", () => {
    // The `void`-returning action this replaced resolved with `undefined` on success. If an old
    // build, a cached bundle or a future refactor ever hands that back, the bar must NOT refresh
    // as though a draft with no partner and no dates had just become a live reservation.
    for (const junk of [undefined, null, "", "ok", 0, 1, true, {}, [], { kind: "discarded" },
      { kind: "refused" }, { kind: "unconfirmed" }, { message: "m" }]) {
      const r = finalizeDraftReaction(junk);
      expect(r.done, `${JSON.stringify(junk)} must not be read as a finalize`).toBe(false);
      expect(r.message).toBe(FINALIZE_ACTION_UNCONFIRMED);
      expect(r.tone).toBe("warn");
    }
  });

  it("it never reads `.message` off a thrown Error", () => {
    const digest = new Error(
      "An error occurred in the Server Components render. The specific message is omitted in "
      + "production builds to avoid leaking sensitive details. A digest property is included on "
      + "this error instance which may provide more details about the nature of the error.");
    const r = finalizeDraftReaction(digest);
    expect(r).toEqual({ done: false, message: FINALIZE_ACTION_UNCONFIRMED, tone: "warn" });
    expect(r.message).not.toContain("digest");
  });

  it("…and it agrees with the discard reaction it was modelled on, shape for shape", () => {
    const f = finalizeDraftReaction(reservationSaved());
    const d = discardDraftReaction(discardDiscarded());
    expect(Object.keys(f).sort()).toEqual(["done", "message", "tone"]);
    expect(f.done).toBe(d.done);
    expect(f.tone).toBe(d.tone);
    // Both treat an unrecognised value as a lost answer rather than a success — the property that
    // stops a stale bundle from silently completing a write that never happened.
    expect(finalizeDraftReaction(undefined).done).toBe(false);
    expect(discardDraftReaction(undefined).done).toBe(false);
  });
});

describe("§4 no sentence this module can print carries database or framework text", () => {
  const BANNED = [
    "digest", "application error", "client-side exception", "server components",
    "omitted in production", "an error occurred in the",
    "pgrst", "42501", "23505", "p0001", "sqlstate", "row-level security", "permission denied",
    "quotation_id", "expected_pax", "start_date", "end_date", "partner_id", "snapshot",
    "public.reservation", "reservation_status_check", "yyyy-mm-dd", "null", "undefined", "error:",
  ];

  it("all fifteen are operator prose, and the list really is all of them", () => {
    expect(FINALIZE_SENTENCES).toHaveLength(15);
    expect(new Set(FINALIZE_SENTENCES).size, "no two sentences are the same string").toBe(15);
    for (const s of FINALIZE_SENTENCES) {
      const low = s.toLowerCase();
      for (const bad of BANNED) expect(low, `a sentence must not carry "${bad}"`).not.toContain(bad);
      expect(s.length, `long enough to be a sentence: ${s}`).toBeGreaterThan(45);
      expect(s.length, `short enough to read: ${s}`).toBeLessThan(230);
      expect(s, `punctuated: ${s}`).toMatch(/[.!?]$/);
    }
  });

  it("the eleven authored refusals the action used to THROW are all still here, re-homed", () => {
    // One per validation the ticket enumerated. Written as a checklist so a future edit that drops
    // a mapping loses a named guarantee rather than a line of code nobody misses.
    const REHOMED = {
      "not signed in / no profile / no office": FINALIZE_NOT_PERMITTED,
      "finance read-only": FINALIZE_FINANCE_READ_ONLY,
      "not a direct draft": FINALIZE_NOT_DIRECT,
      "already cancelled": FINALIZE_ALREADY_CANCELLED,
      "missing partner/company name": FINALIZE_PARTNER_REQUIRED,
      "partner not found/not visible": FINALIZE_PARTNER_NOT_VISIBLE,
      "missing start/end dates": FINALIZE_DATES_REQUIRED,
      "end date before start": FINALIZE_DATES_ORDER,
      "pax below 1": FINALIZE_PAX_REQUIRED,
      "invalid sale currency": FINALIZE_SALE_CURRENCY,
      "not found / not permitted": FINALIZE_NOT_FOUND,
    };
    expect(Object.keys(REHOMED)).toHaveLength(11);
    for (const [what, sentence] of Object.entries(REHOMED)) {
      expect(FINALIZE_SENTENCES, `${what} has a sentence`).toContain(sentence);
      expect(finalizeDraftReaction(reservationRefused(sentence)).tone, what).toBe("err");
    }
  });

  it("every refusal states its own harmlessness; the two unconfirmed ones deliberately do not", () => {
    for (const s of FINALIZE_SENTENCES) {
      const isLost = s === FINALIZE_WRITE_UNCONFIRMED || s === FINALIZE_ACTION_UNCONFIRMED;
      if (isLost) {
        expect(s.toLowerCase(), `a lost answer must claim nothing: ${s}`).not.toContain("nothing was changed");
        expect(s.toLowerCase(), "it says GO AND LOOK instead").toContain("look before you try again");
      } else {
        expect(s.toLowerCase(), `a refusal states nothing was changed: ${s}`).toContain("nothing was changed");
      }
    }
  });

  it("each refusal names ONE next move, and none of them names a control that is not there", () => {
    for (const s of FINALIZE_SENTENCES) {
      expect(s.toLowerCase(), `a next move: ${s}`).toMatch(/try again|sign in again|refresh the page|ask (your administrator|the office)/);
    }
    // The bar's only two other buttons are Discard and Cancel. Finalize must never send an
    // operator to "cancel it instead" — that is the DISCARD guard's advice, not this one's.
    for (const s of FINALIZE_SENTENCES)
      expect(s.toLowerCase(), `finalize must not borrow the discard advice: ${s}`)
        .not.toContain("cancel it instead");
  });
});
