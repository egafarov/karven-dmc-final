// PFR-DD2 — the cancel-draft reaction, EXECUTED rather than described.
//
// The bar that uses it is a "use client" component this runner cannot import, so every claim that
// file can only be READ for is proved here by running the pure function it calls.
//
// The defect: a lost answer was painted red on a bar where red means "the server decided against
// you", the browser's own "it cannot tell whether anything changed" sentence was printed in that
// same red, and an answer in an unrecognised shape fell through to a page refresh — a silent
// success.

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  type CancelDraftOutcome, CANCEL_SENTENCES, CANCEL_WRITE_UNCONFIRMED, CANCEL_ACTION_UNCONFIRMED,
  cancelDraftReaction,
} from "./cancelDraftOutcome";
import {
  reservationSaved, reservationRefused, reservationUnconfirmed, reservationWriteTone,
  RESERVATION_WRITE_UNCONFIRMED, RESERVATION_NOT_FOUND, RESERVATION_ACTION_UNCONFIRMED,
} from "./reservationWriteOutcome";
import { finalizeDraftReaction } from "./finalizeDraftOutcome";
import { discardDraftReaction } from "./discardDraftOutcome";

/** REC-1 (PR #147) — a Windows working tree is CRLF even though the repository stores LF, so any
 *  needle that spans a line break must be matched against normalised text. */
const normalizeSource = (s: string): string => s.split(/\r?\n/).join("\n");
const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
const ACTIONS = () => normalizeSource(readFileSync(join(SRC, "app", "quote", "actions.ts"), "utf8"));

describe("§1 the two sentences this bar owns", () => {
  const BANNED = [
    "digest", "application error", "server components", "client-side exception",
    "an error occurred in the", "omitted in production", "typeerror", "failed to fetch",
    "pgrst", "42501", "23503", "permission denied", "row-level", "violates", "constraint",
    "relation ", "column ", "reservation_", "supabase", "postgres", "undefined", "null",
  ];

  it("EVERY sentence, not a remembered subset, is free of database and framework text", () => {
    expect(CANCEL_SENTENCES).toHaveLength(2);
    for (const s of CANCEL_SENTENCES) {
      const low = s.toLowerCase();
      for (const bad of BANNED) expect(low, `"${s}" leaks "${bad}"`).not.toContain(bad);
    }
  });

  it("NEITHER of them claims an outcome — that is the whole point of amber", () => {
    for (const s of CANCEL_SENTENCES) {
      expect(s.toLowerCase(), `"${s}" must say it does not know`).toContain("cannot tell");
      expect(s.toLowerCase(), `"${s}" must not claim failure`).not.toContain("nothing was changed");
      expect(s.toLowerCase(), `"${s}" must not claim failure`).not.toContain("could not");
      // The cancellation is named only inside a "whether" — never asserted. Cancelling is
      // terminal, so an operator who reads "it was cancelled" and is wrong has been sent looking
      // for an undo that does not exist, and one who reads "it was not" may cancel a second time.
      expect(s, `"${s}" must keep the outcome hypothetical`).toContain("whether this reservation");
      expect(s, `"${s}" must not assert it happened`).not.toMatch(/reservation (has been|is now) cancelled/i);
    }
  });

  it("both name WHERE TO LOOK, and it is a place this operator can actually reach", () => {
    // The bar lives on reservation DETAIL. The server's own lost-answer sentence ends "Refresh the
    // list and look", which is written for the reservations LIST screen — there is no list on this
    // page to refresh. Sending an operator to a control that is not in front of them is the defect
    // PR #142 removed from the quotations screen, and it must not reappear here.
    for (const s of CANCEL_SENTENCES) {
      expect(s, `"${s}" must name the reservations list`).toContain("Open the reservations list");
      expect(s, `"${s}" must say what to look at`).toContain("check its status");
      expect(s, `"${s}" must not send them to a list they are not looking at`)
        .not.toContain("Refresh the list");
      expect(s.endsWith("."), `"${s}" is not punctuated`).toBe(true);
      expect(s.length, `"${s}" is too terse`).toBeGreaterThan(60);
    }
    // The two differ ONLY by where the silence happened, so an operator reads one voice.
    expect(CANCEL_ACTION_UNCONFIRMED).toContain("from the server");
    expect(CANCEL_WRITE_UNCONFIRMED).not.toContain("from the server");
    expect(CANCEL_ACTION_UNCONFIRMED.replace(" from the server", "")).toBe(CANCEL_WRITE_UNCONFIRMED);
  });

  it("they say CANCELLED, not the list's vocabulary, and not the sibling buttons'", () => {
    for (const s of CANCEL_SENTENCES) {
      expect(s, `"${s}" is about this button`).toContain("this reservation was cancelled");
      expect(s).not.toContain("status change");
      expect(s).not.toContain("finalized");
      expect(s).not.toContain("deleted");
      expect(s).not.toContain("discarded");
    }
  });
});

describe("§2 the reaction — what the bar does, computed here", () => {
  it("a real SAVED is the only thing that is done, and it says nothing", () => {
    expect(cancelDraftReaction(reservationSaved())).toEqual({ done: true, message: "", tone: "ok" });
  });

  it("A DECIDED REFUSAL PASSES THROUGH WORD FOR WORD, in red", () => {
    // The server's refusals are the SPECIFIC ones — "KARVEN could not find this reservation…",
    // the transition sentences — and they name the real reason. Substituting a generic sentence
    // here would throw away the most useful thing the server said.
    const r = cancelDraftReaction(reservationRefused(RESERVATION_NOT_FOUND));
    expect(r).toEqual({ done: false, message: RESERVATION_NOT_FOUND, tone: "err" });
    const custom = cancelDraftReaction(reservationRefused("A reservation that is confirmed cannot be moved to cancelled."));
    expect(custom.message).toBe("A reservation that is confirmed cannot be moved to cancelled.");
    expect(custom.tone, "a decision is red — the server really did decide").toBe("err");
    expect(custom.done).toBe(false);
  });

  it("THE DEFECT THIS SLICE EXISTS FOR: a lost answer is AMBER, never red", () => {
    const r = cancelDraftReaction(reservationUnconfirmed(RESERVATION_WRITE_UNCONFIRMED));
    expect(r.tone, "red would claim a decision the server never made").toBe("warn");
    expect(r.done, "…and it is certainly not a success").toBe(false);
    // The server's list-flavoured sentence is replaced by this bar's own. Asserted as an equality
    // rather than "not the old one", so a future edit cannot quietly reintroduce list wording.
    expect(r.message).toBe(CANCEL_WRITE_UNCONFIRMED);
    expect(r.message).not.toBe(RESERVATION_WRITE_UNCONFIRMED);
  });

  it("an UNRECOGNISED answer is amber and does NOT refresh — the silent success is closed", () => {
    // `isReservationWriteOutcome(out) && out.kind !== "saved"` used to let every one of these fall
    // straight through to `router.refresh()`, which is this screen's way of saying "it worked".
    for (const junk of [undefined, null, "saved", "", 0, 1, true, [], {}, { kind: "cancelled" },
      { kind: "SAVED" }, { kind: "refused" }, { kind: "unconfirmed" }]) {
      const r = cancelDraftReaction(junk);
      expect(r.done, String(junk)).toBe(false);
      expect(r.tone, String(junk)).toBe("warn");
      expect(r.message, String(junk)).toBe(CANCEL_ACTION_UNCONFIRMED);
    }
  });

  it("nothing but a recognised `saved` is ever done", () => {
    const all: unknown[] = [
      reservationSaved(), reservationRefused("m"), reservationUnconfirmed("m"), undefined, {},
    ];
    expect(all.filter((o) => cancelDraftReaction(o).done)).toHaveLength(1);
  });

  it("no reaction ever hands back an empty sentence except the success", () => {
    for (const o of [reservationRefused("m"), reservationUnconfirmed("m"), undefined, {}])
      expect(cancelDraftReaction(o).message.length, String(o)).toBeGreaterThan(0);
  });
});

describe("§3 the tones come from the shared mapping, and the bar's three buttons agree", () => {
  it("every kind maps the way lib/reservation/reservationWriteOutcome maps it", () => {
    const cases: CancelDraftOutcome[] = [
      reservationSaved(), reservationRefused("m"), reservationUnconfirmed("m"),
    ];
    for (const o of cases)
      expect(cancelDraftReaction(o).tone, o.kind).toBe(reservationWriteTone(o));
  });

  it("cancel, finalize and discard paint the same three states the same three colours", () => {
    // One component, three buttons. If they disagree, an operator learns that amber means
    // different things depending on which button they pressed — which is worse than no colour.
    expect(cancelDraftReaction(reservationSaved()).tone)
      .toBe(finalizeDraftReaction(reservationSaved()).tone);
    expect(cancelDraftReaction(reservationRefused("m")).tone)
      .toBe(finalizeDraftReaction(reservationRefused("m")).tone);
    expect(cancelDraftReaction(reservationUnconfirmed("m")).tone)
      .toBe(finalizeDraftReaction(reservationUnconfirmed("m")).tone);
    expect(cancelDraftReaction(undefined).tone, "an unrecognised answer is amber on all three")
      .toBe(finalizeDraftReaction(undefined).tone);
    expect(cancelDraftReaction(undefined).tone).toBe(discardDraftReaction(undefined).tone);
    expect(discardDraftReaction({ kind: "discarded" }).tone)
      .toBe(cancelDraftReaction(reservationSaved()).tone);
    expect(discardDraftReaction({ kind: "unconfirmed", message: "m" }).tone)
      .toBe(cancelDraftReaction(reservationUnconfirmed("m")).tone);
  });
});

describe("§4 coupling — the substitution is only safe while the server has ONE lost answer", () => {
  it("this bar's sentences are its own, and not the list's", () => {
    // The reservations LIST keeps its own wording; nothing here reaches it, and nothing it says
    // reaches this bar. Both directions asserted, because the whole reason this module exists is
    // that one sentence cannot serve two screens standing in different places.
    for (const s of CANCEL_SENTENCES) {
      expect(s).not.toBe(RESERVATION_ACTION_UNCONFIRMED);
      expect(s).not.toBe(RESERVATION_WRITE_UNCONFIRMED);
    }
    expect(RESERVATION_ACTION_UNCONFIRMED, "the list's own sentence is untouched")
      .toContain("Refresh the list and look before you try again.");
  });

  it("`setReservationStatus` still has exactly ONE unconfirmed exit, and this is it", () => {
    // `cancelDraftReaction` REPLACES the server's unconfirmed sentence with a bar-shaped one. That
    // is lossless only while the server has a single generic lost-answer sentence to lose. If a
    // second, more specific one is ever added, this pin must fail — otherwise the bar swallows it
    // in silence and an operator never reads the sentence somebody wrote for them.
    //
    // ADDENDUM / MINOR-1. The first version of this pin matched
    // `/reservationUnconfirmed\(([A-Z_]+)\)/g` and asserted one hit. That only sees arguments
    // spelled as an UPPER_SNAKE constant: a second exit written
    // `reservationUnconfirmed("KARVEN did not …")` or `reservationUnconfirmed(sentenceFor(to))`
    // matched nothing at all, the count stayed at one, and the pin went green while the hole it
    // exists to guard was open. The review proved it on a sample with three exits.
    //
    // So the count is now taken over CALL SITES, whatever shape the argument has, and the single
    // surviving argument is checked by name. `[^)]*` deliberately does not tolerate a nested
    // call: `reservationUnconfirmed(pick(x))` captures `pick(x` and fails the equality below,
    // which is the correct outcome — an argument this pin cannot read is an argument it cannot
    // vouch for.
    const a = ACTIONS();
    const sites = a.match(/reservationUnconfirmed\(/g) ?? [];
    expect(sites, "one unconfirmed CALL SITE in the whole action file, whatever it is passed")
      .toHaveLength(1);
    const args = [...a.matchAll(/reservationUnconfirmed\(([^)]*)\)/g)].map((m) => m[1].trim());
    expect(args, "and the pin could actually read that one argument").toHaveLength(1);
    expect(args[0], "the only lost-answer sentence the cancel bar may substitute for")
      .toBe("RESERVATION_WRITE_UNCONFIRMED");
    // Non-vacuity: the needle really is present, so a rename of the helper cannot turn this whole
    // test into a green no-op the way an empty match set would.
    expect(a, "the helper is still called by this name").toContain("reservationUnconfirmed(");
    // …and the cancel path really does reach it, through the shared classifier.
    expect(a).toContain("export async function setReservationStatus(id: string, to: ReservationStatus): Promise<ReservationWriteOutcome> {");
    expect(a).toContain("return reservationWriteFailure(error);");
  });

  it("the type alias is the shared union and nothing else — no second result language", () => {
    // ADDENDUM / NIT. The review noted that `CancelDraftOutcome`'s comment claims it "reads
    // correctly at the call site" while the call site (DirectDraftBar) never names it — only this
    // test does. The ticket allows leaving the wording alone and saying why, and that is what the
    // report does. What is added here is the fact the alias is actually FOR: it must stay the
    // shared union, so a later edit cannot quietly turn it into a fourth, incompatible result
    // language while every call site still reads `CancelDraftOutcome`.
    const all: CancelDraftOutcome[] = [
      reservationSaved(), reservationRefused("m"), reservationUnconfirmed("m"),
    ];
    expect(all.map((o) => o.kind)).toEqual(["saved", "refused", "unconfirmed"]);
    for (const o of all) expect(cancelDraftReaction(o).tone).toBe(reservationWriteTone(o));
  });
});
