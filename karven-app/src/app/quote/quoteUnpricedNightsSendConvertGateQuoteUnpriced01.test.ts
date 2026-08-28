// QUOTEUNPRICED01 — AN UNPRICED QUOTATION MAY BE SAVED. IT MAY NOT LEAVE THE DESK.
//
// THE DEFECT, in one sentence: PR #200 taught the builder to CLASSIFY an unfinished hotel night as
// unpriced, which lit the warning banner, the amber chip and D0's range guard — and nothing else.
// Detection with no gate behind it is a smoke alarm nobody wired to anything: the same quotation
// could still be marked Sent to a customer, and could still be converted into a reservation, where
// the unpriced night stops looking like a hole and starts looking like a figure somebody agreed.
//
// THE SHAPE OF THE FIX, and each part is pinned below:
//   §1  ONE definition of "unpriced night", exported from build.ts and applied everywhere.
//   §2  The gate reads the SAVED SNAPSHOT. Never a client array, never a hidden control.
//   §3  SAVING STAYS OPEN. An unfinished quotation is ordinary work in progress.
//   §4  SENDING is refused, server-side, above the only write in that action.
//   §5  CONVERTING is refused, server-side, above the reservation insert.
//   §6  One sentence, authored once, in operator language, red.
//   §7  Nothing is thrown from a "use server" module — a thrown sentence never arrives.
//   §8  Every legitimate quotation still passes.
//   §9  The ✓ banner stops claiming a source it cannot know.
//
// WHAT THIS SLICE DELIBERATELY DOES NOT DO, so a later reader does not read it as an oversight:
//   · it does not gate SAVE. That was raised as PR #200's residual and answered here as "no";
//   · it does not name the offending dates in the refusal. The /quote screen already names them on
//     the night chip and in the warning line, and the refusal's job is to send the operator there;
//   · it does not judge a snapshot whose night rows carry no `source` key at all. That is absence
//     of evidence, not evidence of a hole, and a gate that refuses on silence refuses at random.

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  buildQuoteHotels, unpricedNights, isUnpricedNightRow, UNPRICED_NIGHT_SOURCE,
  type Stay, type QuoteContext, type BuiltQuote,
} from "../../lib/quote/build";
import { snapshotHasUnpricedNights } from "../../lib/quote/unpricedNightsGate";
import {
  CONVERT_QUOTATION_KINDS, CONVERT_UNPRICED_NIGHTS, convertQuotationMessage, convertQuotationTone,
  mayHaveCreatedReservation, convertedReservationId,
  type ConvertQuotationResult, type ConvertSuccessText,
} from "../../lib/quote/convertOutcome";
import {
  quotationWriteTone, quotationRefused, QUOTATION_UNPRICED_NIGHTS,
} from "../../lib/quote/quotationWriteOutcome";
import { QUOTATION_STATUSES, nextQuotationStatuses, canConvert } from "../../lib/quote/status";
// ADDENDUM — the builder's own save vocabulary, where the third refusal lives.
import {
  QUOTATION_UNPRICED_NIGHTS_SAVE, QUOTATION_SAVE_MESSAGES,
} from "../../lib/quote/quotationSaveOutcome";
import { type RateRow } from "../../lib/rates/resolve";

/* ─────────────────────────────────────────────────────────────────────────────
   0 · HARNESS — and it is checked for vacuity before anything relies on it
   ────────────────────────────────────────────────────────────────────────── */

const read = (...p: string[]) => readFileSync(join(process.cwd(), "src", ...p), "utf8");
/** LINE comments first. QuoteClient carries a line comment ending in "lib/pricing-range/" plus a
 *  star; a block-first stripper reads that as an opener and follows it for 396 lines, silently
 *  deleting 27,023 characters and making every `not.toContain` below pass for the wrong reason. */
const strip = (s: string) => s.replace(/\/\/[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");

const CLIENT = () => read("app", "quote", "QuoteClient.tsx");
const CODE = () => strip(CLIENT());
const ACTIONS = () => read("app", "quote", "actions.ts");
const ACODE = () => strip(ACTIONS());
const BUILD = () => read("lib", "quote", "build.ts");
const GATE = () => read("lib", "quote", "unpricedNightsGate.ts");
const GCODE = () => strip(GATE());
const OUTCOME = () => read("lib", "quote", "convertOutcome.ts");
const STATUS_MODULE = () => read("lib", "quote", "status.ts");

/** A function body, brace-matched from the declaration. A naive "first { after the name" would
 *  stop inside an inline object type in the parameter list and make every negative pin vacuous. */
const body = (src: string, signature: string): string => {
  const at = src.indexOf(signature);
  expect(at, `signature present: ${signature}`).toBeGreaterThan(-1);
  let i = src.indexOf("(", at);
  let paren = 0;
  for (; i < src.length; i++) {
    if (src[i] === "(") paren++;
    else if (src[i] === ")") { paren--; if (paren === 0) { i++; break; } }
  }
  const open = src.indexOf("{", i);
  expect(open, `body brace found for ${signature}`).toBeGreaterThan(-1);
  let depth = 0;
  for (let k = open; k < src.length; k++) {
    if (src[k] === "{") depth++;
    else if (src[k] === "}") { depth--; if (depth === 0) return src.slice(open, k + 1); }
  }
  throw new Error(`unbalanced braces after ${signature}`);
};

const sendAction = () => body(ACODE(), "export async function setQuotationStatus(");
const convertAction = () => body(ACODE(), "export async function convertToReservation(");
const saveAction = () => body(ACODE(), "export async function saveQuotation(");
const onSave = () => body(CODE(), "async function onSave(");
const saveVersionAction = () => body(ACODE(), "export async function saveQuotationVersion(");

/* Fixtures — the same vocabulary PR #200's file uses, so the two slices cannot drift apart. */
const MANUAL = "__manual__";
const NO_RATES: QuoteContext = { market: "group", ratesByHotel: {}, stopsByHotel: {} };
const rate = (o: Partial<RateRow> & Pick<RateRow, "id" | "sgl" | "dbl_twin" | "exb" | "valid_from" | "valid_to" | "created_at">): RateRow =>
  ({ market: "group", board: "BB", currency: "USD", trpl: null, active: true, ...o });
const COVERING = rate({ id: "r1", sgl: 200, dbl_twin: 120, exb: 60, valid_from: "2026-01-01", valid_to: "2026-12-31", created_at: "2026-01-01" });
const WITH_RATES: QuoteContext = { market: "group", ratesByHotel: { "hotel-a": [COVERING] }, stopsByHotel: {} };

type UIStay = { hotelId: string; hotelName: string; nights: number; board: string; useManual: boolean; mCur: string; mSingle: number; mSuppl: number; mExb: number };
const addStayRow = (): UIStay =>
  ({ hotelId: MANUAL, hotelName: "", nights: 1, board: "any", useManual: false, mCur: "USD", mSingle: 0, mSuppl: 0, mExb: 0 });
const toApiStay = (s: UIStay, checkIn: string): Stay => ({
  hotelId: s.hotelId === MANUAL ? "" : s.hotelId,
  hotelName: s.hotelName,
  checkIn,
  nights: s.nights,
  board: s.board === "any" ? undefined : (s.board as Stay["board"]),
  manual: s.useManual || s.hotelId === MANUAL ? { cur: s.mCur, single: s.mSingle, suppl: s.mSuppl, exb: s.mExb } : undefined,
});

const blankRow = (checkIn = "2026-11-10") => toApiStay(addStayRow(), checkIn);
const namedManualZero = (checkIn = "2026-11-10"): Stay =>
  toApiStay({ ...addStayRow(), hotelName: "Guesthouse Xinaliq" }, checkIn);
const namedManualPriced = (checkIn = "2026-11-10"): Stay =>
  toApiStay({ ...addStayRow(), hotelName: "Guesthouse Xinaliq", mSingle: 60, mSuppl: 15, mExb: 20 }, checkIn);
const cataloguePriced = (checkIn = "2026-11-10"): Stay =>
  ({ hotelId: "hotel-a", hotelName: "ZZ ALPHA TEST Hotel", checkIn, nights: 1 });
/** A CATALOGUE hotel whose rate does not cover the date — the original unpriced case, older than
 *  PR #200's blank row and the one D0 was written for. */
const catalogueUncovered = (checkIn = "2027-11-10"): Stay =>
  ({ hotelId: "hotel-a", hotelName: "ZZ ALPHA TEST Hotel", checkIn, nights: 1 });

/** WHAT THE DATABASE ACTUALLY HOLDS. QuoteClient saves `nights: built.nights` inside the snapshot
 *  object, so the gate's real input is that array after a JSON round trip — not a live NightLine
 *  with its class identity and its undefineds intact. Every §8 case goes through here. */
const asSavedSnapshot = (built: BuiltQuote): unknown =>
  JSON.parse(JSON.stringify({ market: "group", startDate: "2026-11-10", nights: built.nights }));

const buildFrom = (stays: Stay[], ctx: QuoteContext = NO_RATES) => buildQuoteHotels(stays, ctx);
const gateOn = (stays: Stay[], ctx: QuoteContext = NO_RATES) =>
  snapshotHasUnpricedNights(asSavedSnapshot(buildFrom(stays, ctx)));

const SUCCESS: ConvertSuccessText = { withCostLines: "ok-with", withoutCostLines: "ok-without" };

/* ─────────────────────────────────────────────────────────────────────────────
   0b · THE SCANS ARE NOT VACUOUS
   ────────────────────────────────────────────────────────────────────────── */

describe("QUOTEUNPRICED01 §0 — the harness proves itself before anything leans on it", () => {
  it("the comment stripper removes comments and keeps code", () => {
    const raw = CLIENT();
    const code = CODE();
    expect(raw.length, "the client file loaded").toBeGreaterThan(50_000);
    // The runaway-block hazard, measured rather than hoped for: stripping must cost a slice of the
    // file, not a third of it. PR #198's broken stripper ate 27,023 characters here.
    expect(code.length / raw.length, "stripping must not swallow the file").toBeGreaterThan(0.5);
    expect(code, "code survives").toContain("{allWarnings.length > 0 ? (");
    expect(code, "comments do not").not.toContain("Q-SD - the start date is the more fundamental");
  });

  it("every extracted region really is the function it claims to be", () => {
    expect(ACTIONS()).toMatch(/^\s*["']use server["']/);
    expect(CLIENT()).toMatch(/^\s*["']use client["']/);
    expect(sendAction()).toContain("isValidQuotationTransition");
    expect(convertAction()).toContain("snapshotHasStopSale");
    expect(saveAction()).toContain("quotationSaveContext(input.snapshot)");
    expect(onSave()).toContain("buildSaleRangesForSave()");
    // and the four regions are genuinely different slices of the file
    expect(sendAction()).not.toContain("snapshotHasStopSale");
    expect(convertAction()).not.toContain("isValidQuotationTransition");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   1 · ONE DEFINITION OF "UNPRICED NIGHT"
   ────────────────────────────────────────────────────────────────────────── */

describe("QUOTEUNPRICED01 §1 — the rule is written once and applied twice", () => {
  it("the value and the predicate are exported from the module that decides them", () => {
    const b = BUILD();
    expect(b).toContain('export const UNPRICED_NIGHT_SOURCE = "none" as const;');
    expect(b).toContain("export const isUnpricedNightRow = (row: unknown): boolean =>");
    expect(b).toContain(".source === UNPRICED_NIGHT_SOURCE");
    expect(UNPRICED_NIGHT_SOURCE).toBe("none");
  });

  it("D0's detector now reads through that one predicate instead of its own literal", () => {
    expect(BUILD()).toContain("built.nights.filter(isUnpricedNightRow)");
    // …and still answers exactly as it did: the guarantee, not the spelling, is what is pinned.
    expect(unpricedNights(buildFrom([blankRow("2026-11-10")]))).toEqual(["2026-11-10"]);
    expect(unpricedNights(buildFrom([cataloguePriced()], WITH_RATES))).toEqual([]);
  });

  it("the gate imports the rule; it does not restate it", () => {
    const g = GCODE();
    expect(g).toContain('import { isUnpricedNightRow } from "./build";');
    expect(g, "no second spelling of the rule").not.toContain('=== "none"');
    expect(g, "no second spelling of the rule").not.toContain('"none"');
  });

  it("the same predicate judges a live night line and a JSON row from the database", () => {
    const built = buildFrom([blankRow("2026-11-10")]);
    const live = built.nights[0];
    const stored = JSON.parse(JSON.stringify(live));
    expect(isUnpricedNightRow(live)).toBe(true);
    expect(isUnpricedNightRow(stored)).toBe(true);
    expect(live).not.toBe(stored);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   2 · THE GATE READS THE SAVED SNAPSHOT, AND REFUSES ONLY ON EVIDENCE
   ────────────────────────────────────────────────────────────────────────── */

describe("QUOTEUNPRICED01 §2 — what the gate will and will not treat as proof", () => {
  it("an unpriced night in a stored snapshot is proof", () => {
    expect(snapshotHasUnpricedNights({ nights: [{ date: "2026-11-10", source: "none" }] })).toBe(true);
    expect(snapshotHasUnpricedNights({ nights: [
      { date: "2026-11-10", source: "catalogue" },
      { date: "2026-11-11", source: "none" },
    ] }), "one bad night among good ones still blocks").toBe(true);
  });

  it("a priced night is not", () => {
    expect(snapshotHasUnpricedNights({ nights: [{ source: "catalogue" }] })).toBe(false);
    expect(snapshotHasUnpricedNights({ nights: [{ source: "manual" }] })).toBe(false);
  });

  it("SILENCE IS NOT PROOF — a row with no source at all is unknown, never unpriced", () => {
    // Quotations saved before the field existed must not be retro-refused on a guess. This is the
    // difference between a gate and a nuisance, and it is why the predicate tests for the value
    // rather than for "not catalogue and not manual".
    expect(snapshotHasUnpricedNights({ nights: [{ date: "2026-11-10" }] })).toBe(false);
    expect(snapshotHasUnpricedNights({ nights: [{ source: null }] })).toBe(false);
    expect(snapshotHasUnpricedNights({ nights: [{ source: "" }] })).toBe(false);
    expect(snapshotHasUnpricedNights({ nights: [{ source: "None" }] }), "case matters").toBe(false);
  });

  it("nothing that is not a snapshot can make it throw, and nothing makes it guess", () => {
    for (const junk of [null, undefined, 0, 42, "", "none", true, [], [{ source: "none" }]]) {
      expect(snapshotHasUnpricedNights(junk), String(junk)).toBe(false);
    }
    expect(snapshotHasUnpricedNights({})).toBe(false);
    expect(snapshotHasUnpricedNights({ nights: null })).toBe(false);
    expect(snapshotHasUnpricedNights({ nights: "none" })).toBe(false);
    expect(snapshotHasUnpricedNights({ nights: [] }), "no nights = nothing unpriced").toBe(false);
    expect(snapshotHasUnpricedNights({ nights: [null, "x", 7, { source: "none" }] }),
      "junk beside a real hole still finds the hole").toBe(true);
    expect(snapshotHasUnpricedNights({ nights: [null, "x", 7] })).toBe(false);
  });

  it("it reads `nights`, not the warning prose beside it", () => {
    // A guard a reword can switch off is not a guard — D0's rule, inherited.
    expect(snapshotHasUnpricedNights({
      nights: [{ source: "catalogue" }],
      warnings: ["hotel 1: no rate for 2026-11-10 (missing/expired) — priced at 0"],
    })).toBe(false);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   3 · SAVING STAYS OPEN — the residual PR #200 left, answered as "no gate"
   ────────────────────────────────────────────────────────────────────────── */

describe("QUOTEUNPRICED01 §3 — an unfinished quotation is still saveable", () => {
  it("the screen's own Save refuses for exactly two reasons, and neither is a price", () => {
    const s = onSave();
    expect(s).toContain("if (!startDateOk)");
    expect(s).toContain("if (!durationDecision.ok)");
    expect(s, "no price gate on Save").not.toContain("snapshotHasUnpricedNights");
    expect(s, "no price gate on Save").not.toContain("unpricedNights(");
  });

  it("the client never runs the gate at all — it is a server rule, not a disabled button", () => {
    const c = CODE();
    expect(c).not.toContain("snapshotHasUnpricedNights");
    expect(c).not.toContain("UNPRICED_NIGHTS_SEND_REFUSED");
    expect(c).not.toContain("unpricedNightsGate");
  });

  it("SAVING IS NOT GENERALLY GATED — only saving with requested status `sent` is refused", () => {
    // RESTATED, not deleted. This test used to claim the save actions contained no gate at all.
    // That claim was WRONG, and the Revisor of PR #201 caught it: the builder's own Status dropdown
    // offers Sent, and both save actions wrote `sent` and stamped `sent_at` without ever asking
    // whether the nights were priced — a third door into exactly what the other two gates exist to
    // prevent. The guarantee this test really owns is unchanged and is what it now asserts: an
    // unfinished quotation is still saveable; what it may not do is leave the desk.
    for (const fn of [saveAction(), saveVersionAction()]) {
      expect(fn, "the gate is on the STATUS").toContain('if ((input.status ?? "draft") === "sent" && snapshotHasUnpricedNights(persistedSnapshot))');
      expect(fn, "and on nothing else — no blanket refusal of an unfinished save")
        .not.toMatch(/if \(snapshotHasUnpricedNights\(persistedSnapshot\)\)/);
    }
  });

  it("and the snapshot a save writes is exactly what the gate will later read", () => {
    // The whole server-side rule rests on this one line: the nights array, with its per-night
    // source, is persisted. If a later slice stops saving it, this fails rather than the gate
    // silently passing everything.
    expect(CODE()).toContain("nights: built.nights");
    const snapshot = asSavedSnapshot(buildFrom([blankRow("2026-11-10")]));
    expect((snapshot as { nights: { source: string }[] }).nights[0].source).toBe("none");
    expect(snapshotHasUnpricedNights(snapshot)).toBe(true);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   4 · SENDING IS REFUSED, ABOVE THE ONLY WRITE IN THAT ACTION
   ────────────────────────────────────────────────────────────────────────── */

describe("QUOTEUNPRICED01 §4 — the send gate, and the order it runs in", () => {
  it("the action reads the snapshot in the read it was already making", () => {
    expect(sendAction()).toContain('.select("status, snapshot")');
    expect(sendAction(), "one read, not two").not.toContain('.select("snapshot")');
  });

  it("it refuses only the transition that MEANS sending", () => {
    const s = sendAction();
    expect(s).toContain('if (to === "sent" && snapshotHasUnpricedNights(');
    expect(s).toContain("return quotationRefused(QUOTATION_UNPRICED_NIGHTS);");
  });

  it("`sent` really is the only send-equivalent transition an operator can choose", () => {
    // EXECUTED off the state machine rather than assumed. `won` is no one's manual target —
    // conversion alone reaches it — and every other target is internal desk state, which must stay
    // reachable or an operator cannot tidy a half-built quotation off their own list.
    const targets = new Set(QUOTATION_STATUSES.flatMap((s) => nextQuotationStatuses(s)));
    expect(targets.has("won"), "won is reached by converting, never by the status list").toBe(false);
    expect(targets.has("sent")).toBe(true);
    expect([...targets].sort()).toEqual(["expired", "follow_up", "lost", "revised", "sent"]);
    expect(canConvert("won"), "a converted quotation never reaches this gate").toBe(false);
    expect(canConvert("lost")).toBe(false);
    expect(canConvert("draft")).toBe(true);
    // and the module comment that says so is still there, for the next reader
    expect(STATUS_MODULE()).toContain("won is reached only via convert, not manual");
  });

  it("EVALUATION ORDER: the gate decides above the update, which is the first and only write", () => {
    const s = sendAction();
    const transition = s.indexOf("isValidQuotationTransition");
    const gate = s.indexOf("snapshotHasUnpricedNights");
    const patch = s.indexOf("const patch: Record<string, unknown>");
    const write = s.indexOf(".update(patch)");
    expect(transition, "the state machine still answers first").toBeGreaterThan(-1);
    expect(gate).toBeGreaterThan(transition);
    expect(patch, "the patch is not even built yet").toBeGreaterThan(gate);
    expect(write).toBeGreaterThan(gate);
    // …and there is genuinely nothing else that writes in this action, so "nothing was changed"
    // is a fact and not a hope. `.select("status, snapshot")` and `.select("id")` are reads.
    expect(s.split(".update(").length - 1, "exactly one update").toBe(1);
    expect(s).not.toContain(".insert(");
    expect(s).not.toContain(".delete(");
    expect(s).not.toContain(".upsert(");
  });

  it("the refusal is RED, and it is a decision rather than a lost answer", () => {
    expect(quotationWriteTone(quotationRefused(QUOTATION_UNPRICED_NIGHTS))).toBe("err");
    expect(sendAction(), "never amber — the write provably did not happen")
      .not.toContain("quotationUnconfirmed(QUOTATION_UNPRICED_NIGHTS)");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   5 · CONVERTING IS REFUSED, ABOVE THE RESERVATION INSERT
   ────────────────────────────────────────────────────────────────────────── */

describe("QUOTEUNPRICED01 §5 — the convert gate, and the order it runs in", () => {
  it("the refusal is a KIND on the existing union, not a new transport", () => {
    expect(OUTCOME()).toContain('| { kind: "unpriced_nights" }');
    expect(CONVERT_QUOTATION_KINDS).toContain("unpriced_nights");
    expect(convertAction()).toContain('return { kind: "unpriced_nights" };');
  });

  it("EVALUATION ORDER: it decides beside stop-sale, above preparation, above the insert", () => {
    const c = convertAction();
    const stop = c.indexOf("snapshotHasStopSale");
    const gate = c.indexOf("snapshotHasUnpricedNights");
    const picks = c.indexOf("applyPicksToSnapshot");
    const insert = c.indexOf('from("reservation").insert(');
    expect(stop, "the stop-sale guard is still first").toBeGreaterThan(-1);
    expect(gate).toBeGreaterThan(stop);
    expect(picks, "nothing is even prepared yet").toBeGreaterThan(gate);
    expect(insert, "and the booking is not created").toBeGreaterThan(gate);
    // NOTHING writes between the top of the action and the gate. The two statements above it are
    // reads (the quotation, and the reservation code lookup on the already-won branch), which is
    // what lets this refusal promise that nothing was created.
    const above = c.slice(0, gate);
    expect(above).not.toContain(".insert(");
    expect(above).not.toContain(".update(");
    expect(above).not.toContain(".delete(");
    expect(above).not.toContain(".upsert(");
  });

  it("the screen paints it red and never suggests a booking might exist", () => {
    const refusal: ConvertQuotationResult = { kind: "unpriced_nights" };
    expect(convertQuotationTone(refusal)).toBe("err");
    expect(convertQuotationMessage(refusal, SUCCESS)).toBe(CONVERT_UNPRICED_NIGHTS);
    expect(mayHaveCreatedReservation(refusal), "nothing was created, so do not send them looking")
      .toBe(false);
    expect(convertedReservationId(refusal)).toBeNull();
  });

  it("the mapping stayed TOTAL — every kind still has a sentence and a tone", () => {
    for (const kind of CONVERT_QUOTATION_KINDS) {
      const result = {
        converted: { kind, reservationId: "r1", costLinesDrafted: true },
        already_converted: { kind, code: "R-1" },
        not_convertible: { kind, status: "lost" },
        converted_not_marked_won: { kind, code: "R-1" },
      }[kind as string] ?? { kind };
      const text = convertQuotationMessage(result as ConvertQuotationResult, SUCCESS);
      expect(text, `${kind} has a sentence`).toBeTruthy();
      expect(["ok", "warn", "err"], `${kind} has a tone`)
        .toContain(convertQuotationTone(result as ConvertQuotationResult));
    }
    // and the switches still have no `default`, so kind twelve must fail to compile rather than
    // fall through to somebody else's sentence.
    const o = strip(OUTCOME());
    expect(o.split("default:").length - 1, "no default branch anywhere in the mapping").toBe(0);
    expect(o, "the two switches are still exhaustive by construction")
      .toContain('case "unpriced_nights": return CONVERT_UNPRICED_NIGHTS;');
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   6 · THE SENTENCE — authored once, in the operator's language
   ────────────────────────────────────────────────────────────────────────── */

describe("QUOTEUNPRICED01 §6 — one refusal, two tails, no drift", () => {
  /** THE sentence both screens must open with, written HERE on purpose.
   *
   *  The two production constants live in their own screen's vocabulary module — the conversion's
   *  in convertOutcome, the list write's in quotationWriteOutcome — because convertOutcome is
   *  pinned to exactly one import and that import is TYPE-ONLY, so no sentence an operator reads
   *  can be stubbed or swapped at runtime (convertRemainingDigestPathsPfrAh3). A shared constant
   *  would have bought convenience with that guarantee. THIS TEST is what replaces the import:
   *  the two must open with the same words, and only the tail may differ. */
  const CORE = "This quotation has unpriced hotel nights. Price every night before sending or converting it.";

  it("THE COPY, pinned exactly", () => {
    expect(QUOTATION_UNPRICED_NIGHTS).toBe(
      "This quotation has unpriced hotel nights. Price every night before sending or converting it. Nothing was changed.");
    expect(CONVERT_UNPRICED_NIGHTS).toBe(
      "This quotation has unpriced hotel nights. Price every night before sending or converting it. Nothing was created.");
  });

  it("both screens open with the SAME sentence and differ only in what did not happen", () => {
    expect(QUOTATION_UNPRICED_NIGHTS.startsWith(CORE), "the list write").toBe(true);
    expect(CONVERT_UNPRICED_NIGHTS.startsWith(CORE), "the conversion").toBe(true);
    expect(QUOTATION_UNPRICED_NIGHTS.slice(CORE.length)).toBe(" Nothing was changed.");
    expect(CONVERT_UNPRICED_NIGHTS.slice(CORE.length)).toBe(" Nothing was created.");
    // A status write CHANGES; a conversion CREATES. Swapping the tails would tell an operator to
    // go looking for a booking that was never attempted — the exact confusion PFR-AH3 removed.
    expect(QUOTATION_UNPRICED_NIGHTS).not.toContain("created");
    expect(CONVERT_UNPRICED_NIGHTS).not.toContain("changed");
  });

  it("each sentence is written once, in the module that owns its screen's vocabulary", () => {
    const w = strip(read("lib", "quote", "quotationWriteOutcome.ts"));
    const o = strip(OUTCOME());
    const s = strip(read("lib", "quote", "quotationSaveOutcome.ts"));
    expect(w.split("unpriced hotel nights").length - 1, "once on the list write").toBe(1);
    expect(o.split("unpriced hotel nights").length - 1, "once on the conversion").toBe(1);
    // ADDENDUM — and once on the builder's save, in ITS vocabulary module, beside its siblings.
    expect(s.split("unpriced hotel nights").length - 1, "once on the save").toBe(1);
    expect(GCODE(), "and never in the rule module, which owns no words at all")
      .not.toContain("unpriced hotel nights");
  });

  it("it says what happened, and the one next move", () => {
    expect(CORE).toContain("Price every night");
    expect(CORE).toMatch(/^This quotation has/);
  });

  it("NO RAW TECHNICAL TEXT reaches the operator", () => {
    const banned = [
      "digest", "Application error", "PGRST", "42501", "permission denied", "row-level",
      "constraint", "foreign key", "TypeError", "Failed to fetch", "client-side exception",
      "server-side exception", "Internal Server Error", "KARVEN_REFUSED", "undefined", "null",
      "snapshot", "JSON", "array", "source", "database", "server", "RLS", "supabase",
    ];
    for (const sentence of [QUOTATION_UNPRICED_NIGHTS, CONVERT_UNPRICED_NIGHTS]) {
      for (const bad of banned) {
        expect(sentence.toLowerCase(), `"${bad}" must never reach an operator`)
          .not.toContain(bad.toLowerCase());
      }
      expect(sentence, "no braces, brackets or code punctuation").not.toMatch(/[_{}()[\]<>]/);
    }
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   7 · NOTHING IS THROWN — a thrown sentence never arrives
   ────────────────────────────────────────────────────────────────────────── */

describe("QUOTEUNPRICED01 §7 — the transport is a RETURNED value, as A-008 requires", () => {
  it("neither gated action throws anything at all", () => {
    // A sentence thrown from a server action is replaced by Next in a production build with its
    // generic page text plus a digest, which is what an operator would actually read. Both of
    // these already answered instead; this slice must not be the one that reintroduces a throw.
    expect(sendAction()).not.toMatch(/\bthrow /);
    expect(convertAction()).not.toMatch(/\bthrow /);
  });

  it("the shared gate module is PURE — no framework, no client, no database", () => {
    const g = GATE();
    expect(g).not.toMatch(/^\s*["']use server["']/);
    expect(g).not.toMatch(/^\s*["']use client["']/);
    expect(g).not.toContain("next/");
    expect(g).not.toContain("supabase");
    expect(g).not.toContain("react");
    // exactly one import, and it is the rule it applies
    expect(GCODE().split("import ").length - 1, "one import only").toBe(1);
  });

  it("the gate is reachable from a plain node test — which is why these assertions can exist", () => {
    expect(typeof snapshotHasUnpricedNights).toBe("function");
    expect(snapshotHasUnpricedNights({ nights: [{ source: "none" }] })).toBe(true);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   8 · THE WHOLE MATRIX — every legitimate quotation still leaves the desk
   ────────────────────────────────────────────────────────────────────────── */

describe("QUOTEUNPRICED01 §8 — what passes and what does not, end to end", () => {
  it("PASSES · every night priced from the catalogue", () => {
    expect(gateOn([cataloguePriced("2026-11-10")], WITH_RATES)).toBe(false);
  });

  it("PASSES · every night priced by hand — a typed price is a real price", () => {
    expect(gateOn([namedManualPriced("2026-11-10")])).toBe(false);
  });

  it("PASSES · a NAMED manual stay at zero — PR #200's deliberate distinction, still standing", () => {
    // Naming a hotel and leaving the figure at zero is something the operator SAID. An untouched
    // row is not. Breaking this would silently outlaw a quotation the app has always allowed —
    // a complimentary night, a hosted stay, a cost the partner carries.
    expect(gateOn([namedManualZero("2026-11-10")])).toBe(false);
  });

  it("PASSES · a mixed quotation, catalogue and hand-typed together", () => {
    expect(gateOn([cataloguePriced("2026-11-10"), namedManualPriced("2026-11-11")], WITH_RATES)).toBe(false);
  });

  it("PASSES · a quotation with no hotel nights at all", () => {
    // DISCOVERED, then pinned. A transfer-only or guide-only programme builds zero night rows, so
    // there is nothing unpriced in it and nothing for this gate to say. Refusing it would block a
    // legitimate product on the absence of a hotel — the opposite of the rule's purpose.
    const built = buildFrom([]);
    expect(built.nights).toHaveLength(0);
    expect(gateOn([])).toBe(false);
  });

  it("BLOCKED · the untouched `+ Add stay` row — the case PR #200 learned to see", () => {
    expect(gateOn([blankRow("2026-11-10")])).toBe(true);
  });

  it("BLOCKED · a catalogue hotel whose rate does not cover the date — D0's original case", () => {
    const built = buildFrom([catalogueUncovered("2027-11-10")], WITH_RATES);
    expect(built.nights[0].source).toBe("none");
    expect(gateOn([catalogueUncovered("2027-11-10")], WITH_RATES)).toBe(true);
  });

  it("BLOCKED · one hole in an otherwise complete quotation", () => {
    // The expensive case: fourteen good nights and one nobody finished. A gate that only looked at
    // the first night, or at a total, would wave this through.
    const stays = [cataloguePriced("2026-11-10"), blankRow("2026-11-11"), namedManualPriced("2026-11-12")];
    const built = buildFrom(stays, WITH_RATES);
    expect(built.nights).toHaveLength(3);
    expect(unpricedNights(built)).toEqual(["2026-11-11"]);
    expect(gateOn(stays, WITH_RATES)).toBe(true);
  });

  it("the gate agrees with the screen, night for night, on every case above", () => {
    // One rule, two readers: whatever the /quote screen paints amber is exactly what the server
    // refuses to send. If these ever disagree, an operator is told to fix a night the screen says
    // is fine — the failure mode this slice exists to prevent.
    const cases: Array<[string, Stay[], QuoteContext]> = [
      ["catalogue", [cataloguePriced()], WITH_RATES],
      ["manual priced", [namedManualPriced()], NO_RATES],
      ["named zero", [namedManualZero()], NO_RATES],
      ["blank row", [blankRow()], NO_RATES],
      ["uncovered date", [catalogueUncovered()], WITH_RATES],
      ["empty", [], NO_RATES],
    ];
    for (const [label, stays, ctx] of cases) {
      const built = buildFrom(stays, ctx);
      expect(gateOn(stays, ctx), label).toBe(unpricedNights(built).length > 0);
    }
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   9 · THE BANNER STOPS CLAIMING A SOURCE IT CANNOT KNOW
   ────────────────────────────────────────────────────────────────────────── */

describe("QUOTEUNPRICED01 §9 — the ✓ line says what the screen can actually stand behind", () => {
  it("THE COPY, pinned exactly", () => {
    expect(CLIENT()).toContain("✓ Every hotel night is priced — no warnings.");
  });

  it("the old claim cannot come back", () => {
    // It was false in the ordinary case: an operator who types a manual price has a real price,
    // and it did not come from the catalogue. PR #200 made the sentence unreachable for a BLANK
    // row; it was still wrong for a priced one.
    expect(CLIENT()).not.toContain("Every night priced from the catalogue");
  });

  it("nothing else about the banner moved — it is still the else-branch of the warning count", () => {
    const c = CODE();
    expect(c).toContain("const allWarnings = [...built.warnings, ...engineWarnings(input)];");
    expect(c).toContain("{allWarnings.length > 0 ? (");
    expect(c).toContain("border-emerald-200 bg-emerald-50");
    // and executed: a quotation with a hole still warns, so the ✓ line cannot render over it
    expect(buildFrom([blankRow()]).warnings.length).toBeGreaterThan(0);
    expect(buildFrom([cataloguePriced()], WITH_RATES).warnings).toHaveLength(0);
  });

  it("the amber night chip still reads the structured source, unchanged by this slice", () => {
    expect(CODE()).toContain('nn.stopped ? " ⛔" : nn.source === "manual" ? " ✎" : nn.source === "none" ? " ⚠" : ""');
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   10 · SCOPE — this slice is app-only and touches nothing it was told to leave alone
   ────────────────────────────────────────────────────────────────────────── */

describe("QUOTEUNPRICED01 §10 — the blast radius", () => {
  it("no pricing formula, pax rule or conversion row shape was touched", () => {
    const b = BUILD();
    // the three arms of the classifier are exactly PR #200's, plus nothing
    expect(b).toContain("} else if (stay.manual && !blank) {");
    expect(b).toContain('source = "manual";');
    expect(b).toContain("export function isBlankManualStay(stay: Stay): boolean {");
    // and the conversion still builds its rows the way it did
    expect(convertAction()).toContain("...prep.paymentSnapshot");
    expect(convertAction()).toContain("buildTruthOnConvert");
  });

  it("the gate is the only new module, and exactly four call sites use it", () => {
    const a = ACODE();
    expect(a).toContain('import { snapshotHasUnpricedNights } from "@/lib/quote/unpricedNightsGate";');
    expect(a).toContain("QUOTATION_UNPRICED_NIGHTS,");
    // RESTATED: the count was 3 (one import + the send and convert guards) while the save actions
    // were still an open door. The addendum closed it, so the same rule now appears at four call
    // sites and the claim this line owns — that nothing ELSE quietly acquired one — is unchanged.
    expect(a.split("snapshotHasUnpricedNights").length - 1, "one import + four guards").toBe(5);
    expect(sendAction()).toContain("snapshotHasUnpricedNights");
    expect(convertAction()).toContain("snapshotHasUnpricedNights");
    expect(saveAction()).toContain("snapshotHasUnpricedNights");
    expect(saveVersionAction()).toContain("snapshotHasUnpricedNights");
    expect(body(ACODE(), "export async function setQuotationDates(")).not.toContain("snapshotHasUnpricedNights");
  });

  it("the conversion vocabulary is still unmockable — the invariant this slice nearly spent", () => {
    // An earlier draft of this slice imported the refusal sentence into convertOutcome and the
    // suite refused it, correctly: that module is pinned to exactly ONE import line, and it must be
    // type-only, so nothing an operator reads can be stubbed at runtime. The sentence moved rather
    // than the pin. Restated here so this slice owns the constraint it learned about.
    const o = OUTCOME();
    expect([...o.matchAll(/^\s*import\s/gm)], "exactly one import line").toHaveLength(1);
    expect(o).toContain('import { type ScreenMessage, type ScreenTone } from "../ui/saveOutcome";');
    expect(o, "no value import").not.toMatch(/^\s*import\s+(?!\{\s*type\s)/m);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   11 · ADDENDUM — THE THIRD DOOR: SAVING A QUOTATION *AS SENT*
   ────────────────────────────────────────────────────────────────────────────

   THE BYPASS, as the Revisor of PR #201 found it. The two gates above are correct and hold. They
   were not the only way a quotation reaches status `sent`: the builder's own Status dropdown
   offers every status except Won, `onSave` puts the chosen one in the payload, and BOTH save
   actions wrote it — and stamped `sent_at` — without ever consulting the rule. An operator could
   pick Sent on a quotation with an unpriced night and press Save, and the row went out with a hole
   in it. A gate with a second door is not a gate; this section is the third and last door.

   WHAT IS AND IS NOT REFUSED. The gate is on the requested STATUS, never on Save itself. Draft,
   Follow-up, Revised, Lost and Expired all still save with unpriced nights, because parking
   unfinished work is the whole point of a draft — and a fully priced quotation still saves as
   Sent, because there is nothing wrong with it.
   ────────────────────────────────────────────────────────────────────────── */

/** The addendum sentence, transcribed once here and pinned against the module below. */
const SAVE_CORE = "This quotation has unpriced hotel nights. Price every night before sending or converting it.";

/** Where each guard sits inside its action, by character index of the stripped body. */
const saveOrder = (fnBody: string) => ({
  gate: fnBody.indexOf("snapshotHasUnpricedNights"),
  refusal: fnBody.indexOf("QUOTATION_UNPRICED_NIGHTS_SAVE"),
  sentAt: fnBody.indexOf("sent_at:"),
  insert: fnBody.indexOf('.from("quotation").insert('),
  revalidate: fnBody.indexOf("revalidatePath("),
});

describe("QUOTEUNPRICED01 ADDENDUM §11a — both save actions carry the guard, in the right place", () => {
  for (const [label, get] of [["saveQuotation", saveAction], ["saveQuotationVersion", saveVersionAction]] as const) {
    it(`${label}: the guard exists, and reads the snapshot THIS action persists`, () => {
      const b = get();
      expect(b).toContain("const persistedSnapshot = stampSaleRangesApproval(");
      expect(b).toContain('if ((input.status ?? "draft") === "sent" && snapshotHasUnpricedNights(persistedSnapshot))');
      expect(b, "the insert writes the very object the guard judged").toContain("snapshot: persistedSnapshot,");
    });

    it(`${label}: EVALUATION ORDER — guard, then sent_at, then the insert, then revalidation`, () => {
      const o = saveOrder(get());
      expect(o.gate, "the guard is present").toBeGreaterThan(-1);
      expect(o.refusal).toBeGreaterThan(o.gate);
      expect(o.sentAt, "above the sent_at expression").toBeGreaterThan(o.refusal);
      expect(o.insert, "above the insert").toBeGreaterThan(o.refusal);
      expect(o.revalidate, "above any revalidation").toBeGreaterThan(o.refusal);
      // NOTHING writes between the top of the action and the guard.
      const above = get().slice(0, o.gate);
      expect(above).not.toContain(".insert(");
      expect(above).not.toContain(".update(");
      expect(above).not.toContain(".delete(");
      expect(above).not.toContain(".upsert(");
      expect(above).not.toContain("revalidatePath(");
      // …and the guard runs AFTER the normal permission/context preparation, not instead of it.
      expect(above, "context first").toContain("quotationSaveContext(input.snapshot)");
    });

    it(`${label}: the refusal is RETURNED and red — never thrown, never amber`, () => {
      const b = get();
      expect(b).toContain('return deny("NOT_PERMITTED", QUOTATION_UNPRICED_NIGHTS_SAVE);');
      // The only throw either action may still contain is the LOST-ANSWER one, which is amber by
      // design and lives strictly below the insert.
      const throwAt = b.indexOf("throw ");
      if (throwAt > -1) expect(throwAt, "the only throw is the lost answer, below the insert")
        .toBeGreaterThan(b.indexOf('.from("quotation").insert('));
      expect(b, "no marked refusal is thrown").not.toContain("throw refuse(");
      expect(b, "a refusal is never reported as unconfirmed").not.toContain("quotationUnconfirmed(");
    });
  }
});

describe("QUOTEUNPRICED01 ADDENDUM §11b — the status matrix, executed", () => {
  /** The decision both save actions make, transcribed from the shipped line and pinned against it
   *  in §11a. Executed here over every status the builder can actually request, so the matrix is
   *  a result rather than a claim. */
  const saveRefused = (status: string | undefined, snapshot: unknown) =>
    (status ?? "draft") === "sent" && snapshotHasUnpricedNights(snapshot);

  const UNPRICED = asSavedSnapshot(buildFrom([blankRow("2026-11-10")]));
  const PRICED = asSavedSnapshot(buildFrom([cataloguePriced("2026-11-10")], WITH_RATES));

  it("the builder can request every status except Won, so every one of them is tested", () => {
    expect(CODE()).toContain('<Sel value={qStatus} options={QUOTATION_STATUSES.filter((s) => s !== "won")}');
    expect(CODE(), "and the chosen status really is what the payload carries").toContain("status: qStatus, snapshot,");
    expect(QUOTATION_STATUSES.filter((s) => s !== "won"))
      .toEqual(["draft", "sent", "follow_up", "revised", "lost", "expired"]);
  });

  it("WITH unpriced nights: only Sent is refused — every work-in-progress status still saves", () => {
    expect(saveRefused("draft", UNPRICED), "draft is work in progress").toBe(false);
    expect(saveRefused("follow_up", UNPRICED), "follow-up is work in progress").toBe(false);
    expect(saveRefused("revised", UNPRICED), "revised is work in progress").toBe(false);
    expect(saveRefused("lost", UNPRICED), "lost behaviour is unchanged").toBe(false);
    expect(saveRefused("expired", UNPRICED), "expired behaviour is unchanged").toBe(false);
    expect(saveRefused(undefined, UNPRICED), "an omitted status defaults to draft").toBe(false);
    expect(saveRefused("sent", UNPRICED), "THE ONE THAT IS REFUSED").toBe(true);
  });

  it("FULLY PRICED: every status saves, Sent included", () => {
    for (const s of [...QUOTATION_STATUSES.filter((x) => x !== "won"), undefined])
      expect(saveRefused(s, PRICED), String(s)).toBe(false);
  });

  it("a NAMED manual zero and a hotel-free quotation both still save as Sent", () => {
    expect(saveRefused("sent", asSavedSnapshot(buildFrom([namedManualZero("2026-11-10")])))).toBe(false);
    expect(saveRefused("sent", asSavedSnapshot(buildFrom([])))).toBe(false);
    expect(saveRefused("sent", asSavedSnapshot(buildFrom([namedManualPriced("2026-11-10")])))).toBe(false);
  });

  it("a missing or unknown `source` stays FAIL-OPEN, exactly as the Revisor accepted", () => {
    expect(saveRefused("sent", { nights: [{ date: "2026-11-10" }] })).toBe(false);
    expect(saveRefused("sent", { nights: [{ date: "2026-11-10", source: null }] })).toBe(false);
    expect(saveRefused("sent", {})).toBe(false);
    expect(saveRefused("sent", null)).toBe(false);
  });
});

describe("QUOTEUNPRICED01 ADDENDUM §11c — no sibling key may overrule the nights", () => {
  it("a cached or client-supplied verdict cannot suppress proof carried by the night rows", () => {
    // THE ATTACK THIS CLOSES, stated plainly: a snapshot is client-authored JSON. If the gate ever
    // consulted a summary field beside the nights — `clientAllPriced`, `allPriced`, a cached
    // verdict, a "validated" flag — then whoever writes the snapshot decides whether the gate
    // fires, and the gate is decoration. Proof lives in the rows; a sibling key is an opinion.
    const poisoned = {
      nights: [{ date: "2026-11-10", source: "none" }],
      clientAllPriced: true, allPriced: true, unpriced: false, unpricedNights: [],
      verdict: "priced", validated: true, warnings: [],
    };
    expect(snapshotHasUnpricedNights(poisoned), "the nights are the evidence").toBe(true);
    // …and the same object refuses each of the three write paths.
    expect((("sent") === "sent") && snapshotHasUnpricedNights(poisoned), "save as Sent").toBe(true);
  });

  it("the rule module reads `nights` and consults nothing else", () => {
    const g = GCODE();
    expect(g).toContain('const nights = (raw as Record<string, unknown>).nights;');
    for (const key of ["clientAllPriced", "allPriced", "unpriced", "verdict", "validated", "warnings"])
      expect(g, `${key} must not be consulted`).not.toContain(key);
  });
});

describe("QUOTEUNPRICED01 ADDENDUM §11d — one refusal, three tails, still no drift", () => {
  it("THE SAVE COPY, pinned exactly", () => {
    expect(QUOTATION_UNPRICED_NIGHTS_SAVE).toBe(
      "This quotation has unpriced hotel nights. Price every night before sending or converting it. "
      + "Set the status back to Draft to save it as work in progress. Nothing was saved.");
  });

  it("all THREE sentences open with the same core, and each ends in its own single tail", () => {
    // The executed invariant that replaces a shared import — see §6. The save path adds a middle
    // clause because it has a recovery the other two do not: change the status back and it saves.
    for (const [label, s] of [
      ["save", QUOTATION_UNPRICED_NIGHTS_SAVE],
      ["list write", QUOTATION_UNPRICED_NIGHTS],
      ["conversion", CONVERT_UNPRICED_NIGHTS],
    ] as const) expect(s.startsWith(SAVE_CORE), label).toBe(true);
    expect(QUOTATION_UNPRICED_NIGHTS_SAVE.endsWith(" Nothing was saved.")).toBe(true);
    // NO TAIL DUPLICATION: exactly one "Nothing was …" clause per sentence.
    for (const s of [QUOTATION_UNPRICED_NIGHTS_SAVE, QUOTATION_UNPRICED_NIGHTS, CONVERT_UNPRICED_NIGHTS])
      expect(s.split("Nothing was").length - 1, s.slice(-40)).toBe(1);
    // …and the three tails are distinct claims, because they are three different facts.
    expect(QUOTATION_UNPRICED_NIGHTS_SAVE).not.toContain("changed");
    expect(QUOTATION_UNPRICED_NIGHTS_SAVE).not.toContain("created");
  });

  it("it names the recovery, and carries no technical text", () => {
    expect(QUOTATION_UNPRICED_NIGHTS_SAVE).toContain("Set the status back to Draft");
    for (const bad of ["digest", "PGRST", "42501", "permission denied", "row-level", "constraint",
      "KARVEN_REFUSED", "snapshot", "null", "undefined", "server", "database"])
      expect(QUOTATION_UNPRICED_NIGHTS_SAVE.toLowerCase()).not.toContain(bad.toLowerCase());
    expect(QUOTATION_UNPRICED_NIGHTS_SAVE).not.toMatch(/[_{}()[\]<>]/);
  });

  it("it is registered as one of the sentences this module can show", () => {
    expect(QUOTATION_SAVE_MESSAGES).toContain(QUOTATION_UNPRICED_NIGHTS_SAVE);
  });
});

describe("QUOTEUNPRICED01 ADDENDUM §11e — the two original gates are untouched", () => {
  it("the pipeline Send refusal still stands, in the same place and the same words", () => {
    const s = sendAction();
    expect(s).toContain('if (to === "sent" && snapshotHasUnpricedNights(');
    expect(s).toContain("return quotationRefused(QUOTATION_UNPRICED_NIGHTS);");
    expect(s.indexOf("snapshotHasUnpricedNights")).toBeLessThan(s.indexOf(".update(patch)"));
  });

  it("the conversion refusal still stands, above every preparation step and the insert", () => {
    const c = convertAction();
    expect(c).toContain('return { kind: "unpriced_nights" };');
    const gate = c.indexOf("snapshotHasUnpricedNights");
    expect(gate).toBeLessThan(c.indexOf("applyPicksToSnapshot"));
    expect(gate).toBeLessThan(c.indexOf('from("reservation").insert('));
  });

  it("save, pipeline Send and Convert all judge by the SAME business definition", () => {
    // Not three readings of "unpriced" — one predicate, one module, three call sites.
    expect(GCODE()).toContain('import { isUnpricedNightRow } from "./build";');
    const a = ACODE();
    expect(a.split("snapshotHasUnpricedNights(").length - 1, "four call sites, one rule").toBe(4);
    const unpriced = asSavedSnapshot(buildFrom([blankRow("2026-11-10")]));
    const priced = asSavedSnapshot(buildFrom([cataloguePriced("2026-11-10")], WITH_RATES));
    expect(snapshotHasUnpricedNights(unpriced)).toBe(true);
    expect(snapshotHasUnpricedNights(priced)).toBe(false);
  });
});
