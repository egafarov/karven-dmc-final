// PFR-RS1 — the reservation LIST's write answers, their sentences and their tones, EXECUTED.
//
// The action and the two clients cannot be imported under the node environment ("use server" /
// "use client"); they are pinned in app/reservations/reservationsStatusRawDigestPfrRs1.test.ts.
// Everything here is behaviour: the sentences, the tones, the whole of `run`'s decision, and the
// boundary that stands between the invoices module's words and an operator.
import { describe, it, expect } from "vitest";
import {
  RESERVATION_WRITE_KINDS, reservationSaved, reservationRefused, reservationUnconfirmed,
  isReservationWriteOutcome, reservationWriteTone, reservationWriteMessage,
  reservationWriteScreenMessage, reservationActionScreenMessage, isScreenMessage,
  reservationTransitionRefusedText, invoiceOpenFailureText, invoiceOpenFailureMessage,
  RESERVATION_NOT_PERMITTED, RESERVATION_READ_FAILED, RESERVATION_NOT_FOUND,
  RESERVATION_WRITE_REFUSED, RESERVATION_WRITE_UNCONFIRMED, RESERVATION_ACTION_UNCONFIRMED,
  RESERVATION_DRAFT_IS_FINALIZED, INVOICE_OPEN_UNCONFIRMED,
  type ReservationWriteOutcome,
} from "./reservationWriteOutcome";
import {
  RESERVATION_STATUSES, RESERVATION_LABEL, isValidReservationTransition, nextReservationStatuses,
} from "../quote/status";
import { isDatabaseInternalMessage } from "../ui/saveOutcome";
import { quotationWriteTone } from "../quote/quotationWriteOutcome";

const OK = "Status → Confirmed";

/** Everything an operator must never be shown on this screen. The first four are what the raw
 *  `catch (e) { setMsg(e.message) }` was actually delivering. */
const FORBIDDEN = [
  "digest", "application error", "pgrst", "42501", "23505", "row-level security",
  "permission denied", "violates", "constraint", "relation \"", "server components", "error:",
  "invalid reservation transition", "not found or not permitted",
];

const SENTENCES = [
  RESERVATION_NOT_PERMITTED, RESERVATION_READ_FAILED, RESERVATION_NOT_FOUND,
  RESERVATION_WRITE_REFUSED, RESERVATION_WRITE_UNCONFIRMED, RESERVATION_ACTION_UNCONFIRMED,
  RESERVATION_DRAFT_IS_FINALIZED, INVOICE_OPEN_UNCONFIRMED,
];

/* ─────────────────────────────────────────────────────────────────────────────
   1 · THE UNION, AND THE FOUR OUTCOMES THE TICKET NAMES
   ────────────────────────────────────────────────────────────────────────── */
describe("PFR-RS1 §1 — three answers, and only three", () => {
  it("names all three kinds, in reading order, frozen", () => {
    expect(RESERVATION_WRITE_KINDS).toEqual(["saved", "refused", "unconfirmed"]);
    expect(Object.isFrozen(RESERVATION_WRITE_KINDS)).toBe(true);
  });

  it("A NORMAL STATUS CHANGE SUCCEEDS, and prints the screen's own sentence, in green", () => {
    expect(reservationSaved()).toEqual({ kind: "saved" });
    expect(reservationWriteScreenMessage(reservationSaved(), OK)).toEqual({ text: OK, tone: "ok" });
    expect(reservationWriteMessage(reservationSaved(), "Status → Cancelled")).toBe("Status → Cancelled");
  });

  it("A STALE OR IMPOSSIBLE TRANSITION is a refusal, in red, and says nothing changed", () => {
    const out = reservationRefused(reservationTransitionRefusedText("cancelled", "confirmed"));
    expect(reservationWriteTone(out)).toBe("err");
    expect(reservationWriteMessage(out, OK)).toContain("Nothing was changed");
    expect(reservationWriteMessage(out, OK)).not.toBe(OK);
  });

  it("A ZERO-ROW UPDATE is its own refusal — the row is gone, or not yours", () => {
    const out = reservationRefused(RESERVATION_NOT_FOUND);
    expect(reservationWriteTone(out)).toBe("err");
    expect(RESERVATION_NOT_FOUND).toContain("Nothing was changed");
    expect(RESERVATION_NOT_FOUND).toContain("refresh the list");
  });

  it("THE ANTI-PROBE SENTENCE KEEPS BOTH CAUSES — it must never collapse to one", () => {
    // PFR-DD2 ADDENDUM / MINOR-2. The title above has said "the row is gone, or not yours" since
    // PR #143, but nothing ASSERTED it: the only pins were "Nothing was changed" and "refresh the
    // list". Cutting the sentence down to "KARVEN could not find this reservation." — or to
    // "This reservation is not yours to change." — passed every test in the repository.
    //
    // That collapse matters, and it matters on a live path. A zero-row UPDATE has two causes the
    // server cannot tell apart and must not try to: the row moved or was deleted, or RLS hides
    // another office's row. Saying only "could not find" confirms that no such reservation
    // exists; saying only "not yours" confirms that it DOES exist and belongs to somebody else.
    // Either half alone turns the reservations list — and the draft bar's Cancel button, which
    // renders this exact sentence — into a probe for other offices' bookings.
    //
    // PR #149 pinned this property on the discard twin (DISCARD_ALREADY_GONE) and PR #148 pinned
    // it on the Templates twin. This is the same guard on the sentence the cancel path actually
    // shows.
    expect(RESERVATION_NOT_FOUND, "the gone half").toContain("could not find this reservation");
    expect(RESERVATION_NOT_FOUND, "the not-yours half").toContain("not yours to change");
    expect(RESERVATION_NOT_FOUND, "…and neither is asserted over the other")
      .toContain("could not find this reservation, or it is not yours to change");
    // Wording that would answer the probe from the other direction. Kept to the obvious phrases
    // rather than an open-ended vocabulary: this guards ONE sentence, it is not a copy review.
    for (const tell of ["belongs to", "another office", "does not exist", "no such reservation",
      "was never", "deleted by"])
      expect(RESERVATION_NOT_FOUND.toLowerCase(), `"${tell}" would answer the probe`)
        .not.toContain(tell);
  });

  it("A DATABASE-DECIDED REFUSAL may say nothing was changed, because the database said so", () => {
    expect(RESERVATION_WRITE_REFUSED).toContain("nothing was changed");
    expect(reservationWriteTone(reservationRefused(RESERVATION_WRITE_REFUSED))).toBe("err");
  });

  it("A LOST ANSWER is amber, and is the one sentence that must NOT claim an outcome", () => {
    const out = reservationUnconfirmed(RESERVATION_WRITE_UNCONFIRMED);
    expect(reservationWriteTone(out)).toBe("warn");
    const low = RESERVATION_WRITE_UNCONFIRMED.toLowerCase();
    expect(low).not.toContain("nothing was changed");
    expect(low, "it admits it does not know").toContain("cannot tell");
    expect(low, "and names the safe move").toContain("look");
  });

  it("the type guard accepts only real outcomes — a stray value is never read as a decision", () => {
    expect(isReservationWriteOutcome({ kind: "saved" })).toBe(true);
    expect(isReservationWriteOutcome({ kind: "unconfirmed", message: "x" })).toBe(true);
    for (const junk of [
      null, undefined, "saved", 0, [], {}, { kind: "nope" },
      { kind: "refused" }, { kind: "refused", message: 7 }, { kind: "unconfirmed", message: null },
    ]) expect(isReservationWriteOutcome(junk), JSON.stringify(junk) ?? "undefined").toBe(false);
  });

  it("both mappings are TOTAL over the union", () => {
    const all: ReservationWriteOutcome[] = [
      reservationSaved(), reservationRefused("r"), reservationUnconfirmed("u"),
    ];
    expect([...new Set(all.map((o) => o.kind))].sort()).toEqual([...RESERVATION_WRITE_KINDS].sort());
    for (const o of all) {
      expect(reservationWriteMessage(o, OK), o.kind).toBeTruthy();
      expect(["ok", "warn", "err"]).toContain(reservationWriteTone(o));
    }
  });

  it("IT AGREES WITH THE QUOTATION SIBLING, kind for kind — the two cannot drift", () => {
    // The shape is duplicated on purpose (see the module header); this is what stops the copy
    // becoming a divergence. If a later slice lifts the shape into one module, this test becomes
    // trivially true rather than wrong.
    for (const kind of RESERVATION_WRITE_KINDS) {
      const mine = reservationWriteTone({ kind, message: "m" } as ReservationWriteOutcome);
      const theirs = quotationWriteTone({ kind, message: "m" } as never);
      expect(mine, `${kind} must tone the same on both screens`).toBe(theirs);
    }
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   2 · THE TRANSITION REFUSAL — the sentence that used to be developer prose
   ────────────────────────────────────────────────────────────────────────── */
describe("PFR-RS1 §2 — a refused transition is explained in the operator's own vocabulary", () => {
  it("names both states the way the rest of the screen names them", () => {
    const t = reservationTransitionRefusedText("option", "archived");
    expect(t).toContain("Option / Waiting Confirmation");
    expect(t).toContain("Archived");
    expect(t).toContain("Nothing was changed");
    expect(t, "and where to look, because the usual cause is another tab").toContain("refresh the list");
  });

  it("NEVER echoes a raw database status — that was the whole defect", () => {
    // The old sentence was `Invalid reservation transition ${from} → ${to}`, straight from the row.
    for (const from of RESERVATION_STATUSES) {
      for (const to of RESERVATION_STATUSES) {
        if (isValidReservationTransition(from, to) || from === to) continue;
        const t = reservationTransitionRefusedText(from, to);
        if (from !== "draft") {
          expect(t, `${from}→${to} must render the labels`).toContain(RESERVATION_LABEL[from]);
          expect(t, `${from}→${to} must render the labels`).toContain(RESERVATION_LABEL[to]);
        }
        expect(t, `${from}→${to} leaked a raw status`).not.toMatch(/in_operation|\bfollow_up\b/);
        expect(t, `${from}→${to} kept the developer sentence`).not.toContain("Invalid reservation transition");
      }
    }
  });

  it("a status with no label renders as a phrase, not as its database spelling", () => {
    const t = reservationTransitionRefusedText("some_new_status", "another_new_one");
    expect(t).not.toContain("some_new_status");
    expect(t).not.toContain("another_new_one");
    expect(t).toContain("in another state");
  });

  it("A DRAFT GETS ITS OWN SENTENCE, and it never asks for the impossible", () => {
    // R_NEXT gives a draft exactly one machine transition — `cancelled` — because finalizing goes
    // through finalizeDirectReservation, "never a bare status button". Telling an operator to move
    // it forward from the status list would send them hunting for a control that does not exist.
    expect(nextReservationStatuses("draft")).toEqual(["cancelled"]);
    for (const to of RESERVATION_STATUSES) {
      if (to === "cancelled" || to === "draft") continue;
      expect(reservationTransitionRefusedText("draft", to), `draft→${to}`).toBe(RESERVATION_DRAFT_IS_FINALIZED);
    }
    const low = RESERVATION_DRAFT_IS_FINALIZED.toLowerCase();
    expect(low, "it names the control that DOES exist").toContain("finalize button");
    expect(low, "and the one status this list can set").toContain("cancelled");
    expect(low).toContain("nothing was changed");
  });

  it("no refused transition invents a control the reservations screen does not have", () => {
    for (const from of RESERVATION_STATUSES) {
      for (const to of RESERVATION_STATUSES) {
        if (isValidReservationTransition(from, to) || from === to) continue;
        const low = reservationTransitionRefusedText(from, to).toLowerCase();
        for (const impossible of [
          "reopen it", "set it back", "change it back to", "un-cancel", "restore it",
          "ask the database", "contact support",
        ]) expect(low, `${from}→${to} must not say "${impossible}"`).not.toContain(impossible);
      }
    }
  });

  it("THE STATE MACHINE IS UNTOUCHED — this module only WORDS its refusal", () => {
    expect(nextReservationStatuses("option")).toEqual(["confirmed", "cancelled"]);
    expect(nextReservationStatuses("confirmed")).toEqual(["in_operation", "cancelled"]);
    expect(nextReservationStatuses("in_operation")).toEqual(["completed", "cancelled"]);
    expect(nextReservationStatuses("completed")).toEqual(["archived"]);
    expect(nextReservationStatuses("cancelled"), "terminal").toEqual([]);
    expect(nextReservationStatuses("archived"), "terminal").toEqual([]);
    expect(isValidReservationTransition("draft", "option"), "finalize is not a status move").toBe(false);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   3 · NO SENTENCE MAY CARRY TECHNICAL TEXT
   ────────────────────────────────────────────────────────────────────────── */
describe("PFR-RS1 §3 — every sentence is authored, and none of them is a database", () => {
  it("checked against the forbidden list", () => {
    for (const s of SENTENCES) {
      const low = s.toLowerCase();
      for (const bad of FORBIDDEN) expect(low, `"${s.slice(0, 40)}…" leaked "${bad}"`).not.toContain(bad);
    }
  });

  it("and none of them trips the project's own database-text detector", () => {
    for (const s of SENTENCES) expect(isDatabaseInternalMessage(s), s.slice(0, 40)).toBe(false);
  });

  it("each one is a usable instruction, not a stub", () => {
    for (const s of SENTENCES) {
      expect(s.trim().length, s.slice(0, 30)).toBeGreaterThan(40);
      expect(s, "every sentence ends properly").toMatch(/[.!?]$/);
    }
  });

  it("the ones that CAN promise nothing changed do, and the ones that cannot do not", () => {
    for (const s of [RESERVATION_NOT_PERMITTED, RESERVATION_READ_FAILED, RESERVATION_NOT_FOUND,
      RESERVATION_WRITE_REFUSED, RESERVATION_DRAFT_IS_FINALIZED]) {
      expect(s.toLowerCase(), `${s.slice(0, 30)}…`).toContain("nothing was changed");
    }
    for (const s of [RESERVATION_WRITE_UNCONFIRMED, RESERVATION_ACTION_UNCONFIRMED, INVOICE_OPEN_UNCONFIRMED]) {
      const low = s.toLowerCase();
      expect(low).not.toContain("nothing was changed");
      expect(low, "it admits it does not know").toContain("cannot tell");
      expect(low, "and names the safe move").toContain("look");
    }
  });

  it("no sentence blames the operator", () => {
    for (const s of SENTENCES) {
      expect(s.toLowerCase(), s.slice(0, 30)).not.toMatch(/you (must|failed|did)|your fault|invalid input/);
    }
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   4 · `run`'s WHOLE DECISION, EXECUTED — the client logic, out of the client
   ────────────────────────────────────────────────────────────────────────── */
describe("PFR-RS1 §4 — what the list shows for anything the status action returns", () => {
  it("an outcome is mapped to its sentence AND its tone", () => {
    expect(reservationActionScreenMessage(reservationSaved(), OK)).toEqual({ text: OK, tone: "ok" });
    expect(reservationActionScreenMessage(reservationRefused("R."), OK)).toEqual({ text: "R.", tone: "err" });
    expect(reservationActionScreenMessage(reservationUnconfirmed("U."), OK)).toEqual({ text: "U.", tone: "warn" });
  });

  it("NO REFUSAL IS EVER PAINTED AS A SUCCESS — the neutral white box is gone", () => {
    for (const out of [reservationRefused("R."), reservationUnconfirmed("U.")]) {
      const shown = reservationActionScreenMessage(out, OK);
      expect(shown.tone, "never green").not.toBe("ok");
      expect(shown.text, "never the success sentence").not.toBe(OK);
    }
  });

  it("a ready-made message passes through untouched, tone and all", () => {
    const made = { text: "Already cancelled.", tone: "warn" } as const;
    expect(reservationActionScreenMessage(made, OK)).toBe(made);
    expect(isScreenMessage(made)).toBe(true);
    for (const junk of [null, undefined, "text", { text: "x" }, { text: 1, tone: "ok" }, { text: "x", tone: "loud" }])
      expect(isScreenMessage(junk), JSON.stringify(junk) ?? "undefined").toBe(false);
  });

  it("a bare sentence is a success, and so is nothing at all", () => {
    expect(reservationActionScreenMessage("Status → Archived", OK)).toEqual({ text: "Status → Archived", tone: "ok" });
    for (const nothing of [undefined, null, "", "   ", 0, [], {}]) {
      expect(reservationActionScreenMessage(nothing, OK), JSON.stringify(nothing) ?? "undefined")
        .toEqual({ text: OK, tone: "ok" });
    }
  });

  it("IT NEVER READS AN ERROR — the door the raw text and the digest came through", () => {
    const err = new Error('relation "reservation" does not exist (digest 1a2b3c)');
    const shown = reservationActionScreenMessage(err, OK);
    expect(shown).toEqual({ text: OK, tone: "ok" });
    expect(shown.text).not.toContain("digest");
    expect(shown.text).not.toContain("relation");
    expect(reservationActionScreenMessage({ kind: "refused" }, OK)).toEqual({ text: OK, tone: "ok" });
  });

  it("every tone it can produce is one of the three, always", () => {
    for (const input of [reservationSaved(), reservationRefused("r"), reservationUnconfirmed("u"),
      "s", "", null, undefined, 42, new Error("x"), { text: "t", tone: "err" as const }]) {
      expect(["ok", "warn", "err"]).toContain(reservationActionScreenMessage(input, OK).tone);
      expect(typeof reservationActionScreenMessage(input, OK).text).toBe("string");
    }
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   5 · THE INVOICE BOUNDARY — the one place reading the error is justified
   ────────────────────────────────────────────────────────────────────────── */
describe("PFR-RS1 §5 — the invoices module's words get through, its fingerprints do not", () => {
  it("an AUTHORED sentence is forwarded unchanged — that is why it reads the error at all", () => {
    for (const s of [
      "Finalize the reservation before issuing an invoice.",
      "This invoice is locked — only draft invoices can be edited.",
      "PARTNER_NOT_FOUND: partner does not exist in this tenant.",
      "A cancellation reason is required.",
    ]) expect(invoiceOpenFailureText(new Error(s))).toBe(s);
  });

  it("RAW DATABASE TEXT NEVER IS — the project's own detector decides", () => {
    for (const s of [
      'new row violates row-level security policy for table "invoice".',
      'relation "invoice" does not exist.',
      "duplicate key value violates unique constraint.",
      "permission denied for table invoice.",
    ]) {
      expect(isDatabaseInternalMessage(s), `${s} must look like a database`).toBe(true);
      expect(invoiceOpenFailureText(new Error(s))).toBe(INVOICE_OPEN_UNCONFIRMED);
    }
  });

  it("AND NEITHER DOES THE FRAMEWORK — this is what a production build substitutes", () => {
    for (const s of [
      "An error occurred in the Server Components render. The specific message is omitted in production builds to avoid leaking sensitive details.",
      "Application error: a client-side exception has occurred.",
      "Error digest 3820188593.",
    ]) expect(invoiceOpenFailureText(new Error(s)), s.slice(0, 30)).toBe(INVOICE_OPEN_UNCONFIRMED);
  });

  it("anything shapeless is refused too — a sentence is bounded and punctuated", () => {
    for (const junk of [
      new Error(""), new Error("   "), new Error("no full stop"), new Error("x".repeat(401) + "."),
      "not an error at all", null, undefined, 42, {},
    ]) expect(invoiceOpenFailureText(junk)).toBe(INVOICE_OPEN_UNCONFIRMED);
  });

  it("the tone is ALWAYS amber, and the reason is that no marker exists to prove otherwise", () => {
    // The invoices module deliberately carries no refusal marker, and one of its failures
    // (LOST_ISSUE_INVOICE) exists precisely because the invoice MAY already be on the record.
    // "Go and look before pressing it again" is the only claim true in every branch.
    for (const e of [new Error("Finalize the reservation before issuing an invoice."), new Error("boom"), null]) {
      expect(invoiceOpenFailureMessage(e).tone).toBe("warn");
    }
    expect(invoiceOpenFailureMessage(new Error("x")).text).toBe(INVOICE_OPEN_UNCONFIRMED);
  });

  it("the neutral sentence names the screen to look at, because no invoice is on this one", () => {
    expect(INVOICE_OPEN_UNCONFIRMED).toContain("Open Invoices");
    expect(INVOICE_OPEN_UNCONFIRMED).toContain("before you try again");
    expect(INVOICE_OPEN_UNCONFIRMED.toLowerCase()).not.toContain("nothing was");
  });
});
