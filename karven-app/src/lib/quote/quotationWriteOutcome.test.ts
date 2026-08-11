// PFR-AH4 — the quotation LIST's write answers and their sentences, EXECUTED.
//
// The two actions and the screen cannot be imported under the node environment ("use server" /
// "use client"); they are pinned in app/quote/quoteScreenRawDigestPathsPfrAh4.test.ts. Everything
// here is behaviour: the sentences, the tones, and the whole of `run`'s decision.
import { describe, it, expect } from "vitest";
import {
  QUOTATION_WRITE_KINDS, quotationSaved, quotationRefused, quotationUnconfirmed,
  isQuotationWriteOutcome, quotationWriteTone, quotationWriteMessage, quotationWriteScreenMessage,
  quotationActionScreenMessage, isScreenMessage, quotationTransitionRefusedText,
  QUOTATION_NOT_PERMITTED, QUOTATION_READ_FAILED, QUOTATION_NOT_FOUND,
  QUOTATION_WRITE_REFUSED, QUOTATION_WRITE_UNCONFIRMED, QUOTATION_ACTION_UNCONFIRMED,
  QUOTATION_WON_ONLY_BY_CONVERT, type QuotationWriteOutcome,
} from "./quotationWriteOutcome";
import { QUOTATION_STATUSES, QUOTATION_LABEL, isValidQuotationTransition } from "./status";
import { isDatabaseInternalMessage } from "../ui/saveOutcome";

const OK = "Status → Sent";

/** Everything an operator must never be shown on this screen. The first four are what the raw
 *  `catch (e) { setMsg(e.message) }` was actually delivering. */
const FORBIDDEN = [
  "digest", "application error", "pgrst", "42501", "23505", "row-level security",
  "permission denied", "violates", "constraint", "relation \"", "server components", "error:",
  "invalid quotation transition", "not found or not permitted",
];

/** Every sentence this module can put in front of a human. */
const SENTENCES = [
  QUOTATION_NOT_PERMITTED, QUOTATION_READ_FAILED, QUOTATION_NOT_FOUND,
  QUOTATION_WRITE_REFUSED, QUOTATION_WRITE_UNCONFIRMED, QUOTATION_ACTION_UNCONFIRMED,
  QUOTATION_WON_ONLY_BY_CONVERT,
];

/* ─────────────────────────────────────────────────────────────────────────────
   1 · THE UNION
   ────────────────────────────────────────────────────────────────────────── */
describe("PFR-AH4 §1 — three answers, and only three", () => {
  it("names all three kinds, in reading order, frozen", () => {
    expect(QUOTATION_WRITE_KINDS).toEqual(["saved", "refused", "unconfirmed"]);
    expect(Object.isFrozen(QUOTATION_WRITE_KINDS)).toBe(true);
  });

  it("the builders produce exactly those kinds and carry their sentence", () => {
    expect(quotationSaved()).toEqual({ kind: "saved" });
    expect(quotationRefused("no")).toEqual({ kind: "refused", message: "no" });
    expect(quotationUnconfirmed("maybe")).toEqual({ kind: "unconfirmed", message: "maybe" });
  });

  it("both mappings are TOTAL over the union", () => {
    const all: QuotationWriteOutcome[] = [
      quotationSaved(), quotationRefused("r"), quotationUnconfirmed("u"),
    ];
    expect([...new Set(all.map((o) => o.kind))].sort()).toEqual([...QUOTATION_WRITE_KINDS].sort());
    for (const o of all) {
      expect(quotationWriteMessage(o, OK), o.kind).toBeTruthy();
      expect(["ok", "warn", "err"]).toContain(quotationWriteTone(o));
    }
  });

  it("the tone says what the kind means — a refusal is never painted as a success", () => {
    expect(quotationWriteTone(quotationSaved())).toBe("ok");
    expect(quotationWriteTone(quotationRefused("r"))).toBe("err");
    // "we do not know" is amber, never red and never green. Painting it red would tell an operator
    // that a change which may well be on the record is not, on the screen they act from.
    expect(quotationWriteTone(quotationUnconfirmed("u"))).toBe("warn");
  });

  it("only success prints the SCREEN's own sentence; the others print the server's", () => {
    expect(quotationWriteMessage(quotationSaved(), OK)).toBe(OK);
    expect(quotationWriteMessage(quotationSaved(), "ANOTHER ONE")).toBe("ANOTHER ONE");
    expect(quotationWriteMessage(quotationRefused("R."), OK)).toBe("R.");
    expect(quotationWriteMessage(quotationUnconfirmed("U."), OK)).toBe("U.");
  });

  it("the type guard accepts only real outcomes — a stray value can never read as a decision", () => {
    expect(isQuotationWriteOutcome({ kind: "saved" })).toBe(true);
    expect(isQuotationWriteOutcome({ kind: "refused", message: "x" })).toBe(true);
    for (const junk of [
      null, undefined, "saved", 0, [], {}, { kind: "nope" },
      { kind: "refused" }, { kind: "refused", message: 7 }, { kind: "unconfirmed", message: null },
    ]) {
      expect(isQuotationWriteOutcome(junk), JSON.stringify(junk) ?? "undefined").toBe(false);
    }
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   2 · THE TRANSITION REFUSAL — the sentence that used to be developer prose
   ────────────────────────────────────────────────────────────────────────── */
describe("PFR-AH4 §2 — a refused transition is explained in the operator's own vocabulary", () => {
  it("names both states the way the rest of the screen names them", () => {
    const t = quotationTransitionRefusedText("follow_up", "expired");
    expect(t).toContain("Follow-up Needed");
    expect(t).toContain("Expired");
    expect(t, "and it says nothing happened").toContain("Nothing was changed");
    expect(t, "…and where to look, because the usual cause is another tab")
      .toContain("refresh the list");
  });

  it("NEVER echoes a raw database status — that was the whole defect", () => {
    // The old sentence was `Invalid quotation transition ${from} → ${to}`, straight from the row.
    for (const from of QUOTATION_STATUSES) {
      for (const to of QUOTATION_STATUSES) {
        if (isValidQuotationTransition(from, to) || from === to) continue;
        const t = quotationTransitionRefusedText(from, to);
        if (to !== "won") {
          expect(t, `${from}→${to} must render the labels`).toContain(QUOTATION_LABEL[from]);
          expect(t, `${from}→${to} must render the labels`).toContain(QUOTATION_LABEL[to]);
        }
        expect(t, `${from}→${to} leaked a raw status`).not.toMatch(/follow_up|in_operation|stop_sale/);
        expect(t, `${from}→${to} kept the developer sentence`).not.toContain("Invalid quotation transition");
      }
    }
  });

  it("a status with no label renders as a phrase, not as its database spelling", () => {
    const t = quotationTransitionRefusedText("some_new_status", "another_new_one");
    expect(t).not.toContain("some_new_status");
    expect(t).not.toContain("another_new_one");
    expect(t).toContain("in another state");
  });

  it("WON GETS ITS OWN SENTENCE, and it never asks for the impossible", () => {
    // `Q_NEXT` lists `won` as nobody's target — "won is reached only via convert, not manual" —
    // so an instruction to set it by hand sends an operator hunting for a control the app does
    // not have. This is the same defect PR #139 had to remove from the conversion copy.
    for (const from of QUOTATION_STATUSES) {
      expect(quotationTransitionRefusedText(from, "won")).toBe(QUOTATION_WON_ONLY_BY_CONVERT);
    }
    const low = QUOTATION_WON_ONLY_BY_CONVERT.toLowerCase();
    expect(low, "it names the control that DOES exist").toContain("convert");
    expect(low, "and says plainly the list cannot do it").toContain("cannot set won");
    for (const impossible of [
      "set it to won by hand", "set it to won", "mark it as won yourself",
      "change the status to won", "set the status to won", "mark the quotation won", "by hand",
    ]) {
      expect(low, `impossible instruction: "${impossible}"`).not.toContain(impossible);
    }
  });

  it("and NO refused transition, to any target, smuggles that instruction back in", () => {
    // The `won` branch above is the obvious place for it. This sweep is the non-obvious one: the
    // ordinary sentence is what an operator meets a dozen times a day, and it is where a helpful
    // edit would most plausibly add "if you need Won, set it by hand".
    for (const from of QUOTATION_STATUSES) {
      for (const to of QUOTATION_STATUSES) {
        if (isValidQuotationTransition(from, to) || from === to) continue;
        const low = quotationTransitionRefusedText(from, to).toLowerCase();
        for (const impossible of [
          "set it to won", "set the status to won", "change the status to won",
          "mark it as won", "mark the quotation won", "by hand",
        ]) {
          expect(low, `${from}→${to} must not say "${impossible}"`).not.toContain(impossible);
        }
      }
    }
  });

  it("the state machine itself is untouched — this module only WORDS its refusal", () => {
    expect(isValidQuotationTransition("draft", "sent")).toBe(true);
    expect(isValidQuotationTransition("draft", "won"), "won is nobody's manual target").toBe(false);
    expect(isValidQuotationTransition("won", "draft"), "won is terminal").toBe(false);
    expect(isValidQuotationTransition("lost", "sent"), "lost is terminal").toBe(false);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   3 · NO SENTENCE MAY CARRY TECHNICAL TEXT
   ────────────────────────────────────────────────────────────────────────── */
describe("PFR-AH4 §3 — every sentence is authored, and none of them is a database", () => {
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

  it("the ones that CAN promise nothing changed do, and the one that cannot does not", () => {
    for (const s of [QUOTATION_NOT_PERMITTED, QUOTATION_READ_FAILED, QUOTATION_NOT_FOUND,
      QUOTATION_WRITE_REFUSED, QUOTATION_WON_ONLY_BY_CONVERT]) {
      expect(s.toLowerCase(), `${s.slice(0, 30)}… must say nothing was changed`).toContain("nothing was changed");
    }
    // The two unconfirmed sentences are the duplicate-guard of this screen: they must NOT claim an
    // outcome, and they must send the operator to LOOK rather than to press the control again.
    for (const s of [QUOTATION_WRITE_UNCONFIRMED, QUOTATION_ACTION_UNCONFIRMED]) {
      const low = s.toLowerCase();
      expect(low).not.toContain("nothing was changed");
      expect(low, "it admits it does not know").toContain("cannot tell");
      expect(low, "and names the safe move").toContain("look");
    }
  });

  it("no sentence blames the operator or names a screen that does not exist", () => {
    for (const s of SENTENCES) {
      expect(s.toLowerCase(), s.slice(0, 30)).not.toMatch(/you (must|failed|did)|your fault|invalid input/);
    }
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   4 · `run`'s WHOLE DECISION, EXECUTED — this is the client logic, out of the client
   ────────────────────────────────────────────────────────────────────────── */
describe("PFR-AH4 §4 — what the list screen shows for anything an action returns", () => {
  it("an outcome is mapped to its sentence AND its tone", () => {
    expect(quotationActionScreenMessage(quotationSaved(), OK)).toEqual({ text: OK, tone: "ok" });
    expect(quotationActionScreenMessage(quotationRefused("R."), OK)).toEqual({ text: "R.", tone: "err" });
    expect(quotationActionScreenMessage(quotationUnconfirmed("U."), OK)).toEqual({ text: "U.", tone: "warn" });
    expect(quotationWriteScreenMessage(quotationRefused("R."), OK)).toEqual({ text: "R.", tone: "err" });
  });

  it("a ready-made message (conversion's) passes through untouched, tone and all", () => {
    const made = { text: "This quotation has already been converted.", tone: "warn" } as const;
    expect(quotationActionScreenMessage(made, OK)).toBe(made);
    expect(isScreenMessage(made)).toBe(true);
    for (const junk of [null, undefined, "text", { text: "x" }, { text: 1, tone: "ok" }, { text: "x", tone: "loud" }])
      expect(isScreenMessage(junk), JSON.stringify(junk) ?? "undefined").toBe(false);
  });

  it("a bare sentence is a success, and so is nothing at all", () => {
    expect(quotationActionScreenMessage("Follow-up date updated.", OK)).toEqual({ text: "Follow-up date updated.", tone: "ok" });
    for (const nothing of [undefined, null, "", "   ", 0, [], {}]) {
      expect(quotationActionScreenMessage(nothing, OK), JSON.stringify(nothing) ?? "undefined")
        .toEqual({ text: OK, tone: "ok" });
    }
  });

  it("IT NEVER READS AN ERROR — the door the raw text and the digest came through", () => {
    // Whatever an Error carries, this function must not put it on the screen: in production that
    // text is Next's own generic page sentence plus a digest, and before that it was PostgREST.
    const err = new Error('relation "quotation" does not exist (digest 1a2b3c)');
    expect(quotationActionScreenMessage(err, OK)).toEqual({ text: OK, tone: "ok" });
    const shown = quotationActionScreenMessage(err, OK).text;
    expect(shown).not.toContain("digest");
    expect(shown).not.toContain("relation");
    // An object that merely LOOKS like an outcome without a real message is not one either.
    expect(quotationActionScreenMessage({ kind: "refused" }, OK)).toEqual({ text: OK, tone: "ok" });
  });

  it("every tone it can produce is one of the three, always", () => {
    for (const input of [quotationSaved(), quotationRefused("r"), quotationUnconfirmed("u"),
      "s", "", null, undefined, 42, new Error("x"), { text: "t", tone: "err" as const }]) {
      expect(["ok", "warn", "err"]).toContain(quotationActionScreenMessage(input, OK).tone);
      expect(typeof quotationActionScreenMessage(input, OK).text).toBe("string");
    }
  });
});
