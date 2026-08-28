// QUOTESALESDOC01 — A PARTNER-FACING DOCUMENT MUST NOT PRINT A PRICE THAT IS MISSING A NIGHT.
//
// THE DEFECT, and it is worse than an unfinished-looking page. An unpriced night contributes ZERO
// to the frozen `results` this document prints, so the Sales Itinerary did not look broken — it
// looked FINISHED, under our own logo, with a real, lower, entirely plausible price, a Print
// button beside it, and a URL that works for any quotation the operator may read, at any status
// including Won. PR #201 closed the three write paths (Send, Convert, save-as-Sent); this is the
// fourth way an offer reaches a partner, and the only one that needs no write at all.
//
// THE FIX, in one sentence: the page refuses on the SERVER, before it produces any document
// markup. Not a banner beside the price table — the part that leaves the building is the part with
// the price on it, so there must be no price table, no totals, no branding and no print control.
//
// WHAT THIS FILE PROVES:
//   §1 the document surface is the one route it claims to be, and there is no second one;
//   §2 the rule is PR #201's rule, imported, not a second opinion;
//   §3 the decision is server-side and correctly ordered (not-found → date → price → document);
//   §4 the refusal branch contains no document;
//   §5 the copy, and recovery links that point at routes this app really has;
//   §6 the executed matrix — what blocks, what stays legal;
//   §7 status independence;
//   §8 the page writes nothing;
//   §9 everything this slice must not disturb.

import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";
import { buildQuoteHotels, type Stay, type QuoteContext, type BuiltQuote } from "../../../../lib/quote/build";
import { snapshotHasUnpricedNights } from "../../../../lib/quote/unpricedNightsGate";
import {
  SALES_ITINERARY_UNPRICED_TITLE, SALES_ITINERARY_UNPRICED_BODY,
  SALES_ITINERARY_LIST_HREF, salesItineraryEditHref,
} from "../../../../lib/quote/salesItineraryDoc";
import { QUOTATION_STATUSES } from "../../../../lib/quote/status";
import { type RateRow } from "../../../../lib/rates/resolve";

/* ─────────────────────────────────────────────────────────────────────────────
   0 · HARNESS
   ────────────────────────────────────────────────────────────────────────── */

const SRC = join(process.cwd(), "src");
const read = (...p: string[]) => readFileSync(join(SRC, ...p), "utf8").replace(/\r\n/g, "\n");
/** LINE comments first — the order this repo settled on after a `//`-comment ending in a path plus
 *  a star made a block-first stripper swallow 396 lines of QuoteClient. */
const strip = (s: string) => s.replace(/\/\/[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");

const DOCPATH = ["app", "quotations", "[id]", "sales-itinerary", "page.tsx"];
const PAGE = () => read(...DOCPATH);
const PCODE = () => strip(PAGE());
const GATE = () => read("lib", "quote", "unpricedNightsGate.ts");
const COPY = () => read("lib", "quote", "salesItineraryDoc.ts");
const ACTIONS = () => strip(read("app", "quote", "actions.ts"));

/** Every `page.tsx` under src/app, repo-relative. */
const pages = (): string[] => {
  const out: string[] = [];
  const walk = (dir: string, rel: string) => {
    for (const e of readdirSync(dir)) {
      const abs = join(dir, e);
      if (statSync(abs).isDirectory()) walk(abs, rel + e + "/");
      else if (e === "page.tsx") out.push(rel + e);
    }
  };
  walk(join(SRC, "app"), "app/");
  return out.sort();
};
/** Every route handler under src/app — an API door a page gate would not cover. */
const routeHandlers = (): string[] => {
  const out: string[] = [];
  const walk = (dir: string, rel: string) => {
    for (const e of readdirSync(dir)) {
      const abs = join(dir, e);
      if (statSync(abs).isDirectory()) walk(abs, rel + e + "/");
      else if (e === "route.ts" || e === "route.tsx" || e === "route.js") out.push(rel + e);
    }
  };
  walk(join(SRC, "app"), "app/");
  return out.sort();
};

const at = (s: string, needle: string) => {
  const i = s.indexOf(needle);
  expect(i, `landmark present: ${needle}`).toBeGreaterThan(-1);
  return i;
};

/** The unpriced refusal branch of the page, from its `if` to the statement that follows it. */
const refusalBranch = (): string => {
  const c = PCODE();
  const from = at(c, "if (snapshotHasUnpricedNights(q.snapshot)) {");
  const to = at(c, 'const { data: ts } = await supabase.from("tenant_settings")');
  expect(to, "the branch really ends before the document work resumes").toBeGreaterThan(from);
  return c.slice(from, to);
};

/* Fixtures — PR #200/#201 vocabulary, so the four gates cannot drift apart in their test data. */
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
  hotelName: s.hotelName, checkIn, nights: s.nights,
  board: s.board === "any" ? undefined : (s.board as Stay["board"]),
  manual: s.useManual || s.hotelId === MANUAL ? { cur: s.mCur, single: s.mSingle, suppl: s.mSuppl, exb: s.mExb } : undefined,
});
const blankRow = (checkIn = "2026-11-10") => toApiStay(addStayRow(), checkIn);
const namedManualZero = (checkIn = "2026-11-10"): Stay => toApiStay({ ...addStayRow(), hotelName: "Guesthouse Xinaliq" }, checkIn);
const namedManualPriced = (checkIn = "2026-11-10"): Stay =>
  toApiStay({ ...addStayRow(), hotelName: "Guesthouse Xinaliq", mSingle: 60, mSuppl: 15, mExb: 20 }, checkIn);
const cataloguePriced = (checkIn = "2026-11-10"): Stay => ({ hotelId: "hotel-a", hotelName: "ZZ ALPHA TEST Hotel", checkIn, nights: 1 });
const catalogueUncovered = (checkIn = "2027-11-10"): Stay => ({ hotelId: "hotel-a", hotelName: "ZZ ALPHA TEST Hotel", checkIn, nights: 1 });

/** What the DATABASE actually holds: the nights array after a JSON round trip. */
const asSavedSnapshot = (built: BuiltQuote): unknown =>
  JSON.parse(JSON.stringify({ market: "group", startDate: "2026-11-10", stays: [], results: [{ pax: 10, sell: 640 }], nights: built.nights }));
const snapshotOf = (stays: Stay[], ctx: QuoteContext = NO_RATES) => asSavedSnapshot(buildQuoteHotels(stays, ctx));
/** The page's own decision, transcribed — pinned against the shipped source in §3. */
const documentRefused = (snapshot: unknown) => snapshotHasUnpricedNights(snapshot);

/* ─────────────────────────────────────────────────────────────────────────────
   0b · THE SCANS ARE NOT VACUOUS
   ────────────────────────────────────────────────────────────────────────── */

describe("QUOTESALESDOC01 §0 — the harness proves itself first", () => {
  it("the page loads, strips to code, and the branch slice really is the branch", () => {
    expect(PAGE().length).toBeGreaterThan(10_000);
    expect(PCODE().length / PAGE().length, "stripping must not swallow the file").toBeGreaterThan(0.5);
    expect(PCODE(), "code survives").toContain("priceBlocks.map");
    expect(PCODE(), "comments do not").not.toContain("the part that leaves the building");
    const b = refusalBranch();
    expect(b).toContain("SALES_ITINERARY_UNPRICED_TITLE");
    expect(b.length, "and it is a branch, not the whole file").toBeLessThan(PCODE().length / 3);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   1 · THE DOCUMENT SURFACE INVENTORY
   ────────────────────────────────────────────────────────────────────────── */

describe("QUOTESALESDOC01 §1 — there is exactly one partner-facing quotation document", () => {
  it("only ONE page prints partner-facing quotation sell figures, and it is this one", () => {
    // The identifying mark of the commercial quotation document is that it renders the frozen
    // per-range SELL blocks. Scanned across every route in the app rather than assumed, so a
    // second document surface added later fails here instead of shipping ungated.
    const printers = pages().filter((p) => read(...p.split("/")).includes("priceBlocksForDocument"));
    expect(printers).toEqual(["app/quotations/[id]/sales-itinerary/page.tsx"]);
  });

  it("there is NO route handler anywhere — no API door around the page gate", () => {
    expect(routeHandlers()).toEqual([]);
  });

  it("the Word/download export is a RESERVATION affordance and never touches this document", () => {
    // WordExportButton serializes a rendered container to a .doc; if it ever appeared on the
    // quotation document it would be a second way out of the building.
    const users = pages().filter((p) => read(...p.split("/")).includes("WordExportButton"));
    expect(users.every((p) => p.startsWith("app/reservations/")), users.join(",")).toBe(true);
    expect(PAGE(), "the quotation document has no export control").not.toContain("WordExportButton");
  });

  it("every link that opens the document points at that one route", () => {
    const openers = [
      ["app", "quotations", "QuotationsClient.tsx"],
      ["app", "quote", "QuoteClient.tsx"],
      ["app", "quote", "multi", "MultiQuoteClient.tsx"],
      ["app", "reservations", "[id]", "ReservationHeader.tsx"],
    ];
    for (const o of openers)
      expect(read(...o), o.join("/")).toContain("/sales-itinerary");
    // …and each of them opens the SAME route, so gating the page gates all of them.
    for (const o of openers)
      expect(read(...o), o.join("/")).toMatch(/quotations\/\$\{[^}]+\}\/sales-itinerary|quotations\/\$\{[^}]+\.id\}\/sales-itinerary/);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   2 · THE SAME RULE, NOT A SECOND OPINION
   ────────────────────────────────────────────────────────────────────────── */

describe("QUOTESALESDOC01 §2 — the document judges by PR #201's definition", () => {
  it("it imports the shared gate and calls it on the SAVED snapshot", () => {
    expect(PCODE()).toContain('import { snapshotHasUnpricedNights } from "@/lib/quote/unpricedNightsGate";');
    expect(PCODE()).toContain("if (snapshotHasUnpricedNights(q.snapshot)) {");
  });

  it("it invents no second definition from prices, warnings, names or rates", () => {
    const b = refusalBranch();
    for (const bad of ['source === "none"', "isUnpricedNightRow", "warnings", "sell === 0", "rateRef", "hotelName"])
      expect(b, `${bad} must not appear in the gate branch`).not.toContain(bad);
    // …and the whole page never reaches for a live catalogue rate to decide this.
    const gate = at(PCODE(), "snapshotHasUnpricedNights(q.snapshot)");
    expect(PCODE().slice(0, gate), "no rate lookup above the decision")
      .not.toMatch(/from\("hotel_rate"\)|from\("rate"\)|resolveRate/);
  });

  it("the rule module itself is unchanged and still owns no words", () => {
    expect(GATE()).toContain("export function snapshotHasUnpricedNights(raw: unknown): boolean {");
    expect(GATE()).toContain("return Array.isArray(nights) && nights.some(isUnpricedNightRow);");
    expect(strip(GATE()), "the document's copy did not leak into the rule")
      .not.toContain("sales itinerary");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   3 · SERVER-SIDE, AND IN THE RIGHT ORDER
   ────────────────────────────────────────────────────────────────────────── */

describe("QUOTESALESDOC01 §3 — where the decision happens, and when", () => {
  it("the page is a SERVER component — there is nothing to hydrate away", () => {
    expect(PAGE()).not.toMatch(/^\s*["']use client["']/);
    expect(PCODE()).toContain("export default async function SalesItineraryPage(");
    expect(PCODE(), "no client hook could re-decide this").not.toMatch(/useEffect|useState|onClick=\{/);
  });

  it("PRECEDENCE: not-found → missing start date → unpriced nights → the document", () => {
    const c = PCODE();
    const notFound = at(c, "if (!q) notFound();");
    const date = at(c, "if (!hasStartDate(q.start_date)) {");
    const price = at(c, "if (snapshotHasUnpricedNights(q.snapshot)) {");
    expect(date, "a row nobody may read never reveals its nights").toBeGreaterThan(notFound);
    expect(price, "a quotation with no date cannot be priced per night — name the date first")
      .toBeGreaterThan(date);
    // …and the price gate is above everything that would produce document markup.
    for (const landmark of [
      "blackoutsForRange((allBlackouts",
      "priceBlocksForDocument(q.snapshot, results)",
      "salesTourDurationLabel(q.snapshot",
      "<PrintButton />",
      "<article",
    ]) expect(price, `above ${landmark}`).toBeLessThan(at(c, landmark));
  });

  it("the refusal RETURNS — the document is not rendered underneath it", () => {
    expect(refusalBranch()).toContain("return (");
    const c = PCODE();
    const price = at(c, "if (snapshotHasUnpricedNights(q.snapshot)) {");
    const article = at(c, "<article");
    expect(c.slice(price, article), "one return between the gate and the document")
      .toContain("</main>");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   4 · THE REFUSAL CONTAINS NO DOCUMENT
   ────────────────────────────────────────────────────────────────────────── */

describe("QUOTESALESDOC01 §4 — nothing commercial survives the refusal", () => {
  it("no price table, no totals, no figure of any kind", () => {
    const b = refusalBranch();
    for (const bad of ["priceBlocks", "priceOf", "money(", "saleCcy", "Price per person",
      "results", "Group size", "totalNights", "Package includes"])
      expect(b, `${bad} must not be in the refusal`).not.toContain(bad);
  });

  it("no Print, Download or Share control, and no print stylesheet", () => {
    const b = refusalBranch();
    for (const bad of ["PrintButton", "WordExportButton", "window.print", "no-print", "@media print", "print:"])
      expect(b, `${bad} must not be in the refusal`).not.toContain(bad);
  });

  it("no branding — the panel must not look like a document at all", () => {
    const b = refusalBranch();
    for (const bad of ["BRAND.logo", "BRAND.name", "<article", "Sales Itinerary</div>", "quoteNumberFromSnapshot"])
      expect(b, `${bad} must not be in the refusal`).not.toContain(bad);
  });

  it("and it does not leak the partner, the programme or the dates either", () => {
    const b = refusalBranch();
    for (const bad of ["partner_name", "q.title", "fmtDate(q.start_date)", "metaRowsForDocument"])
      expect(b, `${bad} must not be in the refusal`).not.toContain(bad);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   5 · THE COPY, AND A WAY BACK THAT EXISTS
   ────────────────────────────────────────────────────────────────────────── */

describe("QUOTESALESDOC01 §5 — what the operator reads, and where it sends them", () => {
  it("THE COPY, pinned exactly", () => {
    expect(SALES_ITINERARY_UNPRICED_TITLE).toBe("Sales itinerary is not ready");
    expect(SALES_ITINERARY_UNPRICED_BODY).toBe(
      "This quotation has unpriced hotel nights. Price every night before generating a partner-facing sales itinerary.");
  });

  it("it opens with the SAME sentence the send, convert and save refusals open with", () => {
    // Four controls, one problem. The instruction differs because the refused action differs.
    const FIRST = "This quotation has unpriced hotel nights.";
    expect(SALES_ITINERARY_UNPRICED_BODY.startsWith(FIRST)).toBe(true);
    for (const f of [["lib", "quote", "quotationWriteOutcome.ts"], ["lib", "quote", "convertOutcome.ts"],
      ["lib", "quote", "quotationSaveOutcome.ts"]])
      expect(read(...f), f.join("/")).toContain(FIRST);
    expect(SALES_ITINERARY_UNPRICED_BODY, "and it names THIS action, not sending or converting")
      .toContain("before generating a partner-facing sales itinerary");
  });

  it("no technical text, no jargon, no code punctuation", () => {
    for (const s of [SALES_ITINERARY_UNPRICED_TITLE, SALES_ITINERARY_UNPRICED_BODY]) {
      for (const bad of ["digest", "PGRST", "42501", "permission denied", "row-level", "constraint",
        "KARVEN_REFUSED", "snapshot", "null", "undefined", "server", "database", "source"])
        expect(s.toLowerCase(), bad).not.toContain(bad.toLowerCase());
      expect(s).not.toMatch(/[_{}()[\]<>]/);
    }
  });

  it("both recovery links point at routes this app really serves", () => {
    expect(salesItineraryEditHref("abc-123")).toBe("/quote?from=abc-123");
    expect(SALES_ITINERARY_LIST_HREF).toBe("/quotations");
    // `/quote?from=<id>` is the pipeline's OWN reopen route, and /quote reads `from`.
    expect(read("app", "quotations", "QuotationsClient.tsx")).toContain("`/quote?from=${r.id}`");
    expect(read("app", "quote", "page.tsx")).toContain("const { from, template, constructorId, recalc } = parsed;");
    expect(existsSync(join(SRC, "app", "quote", "page.tsx"))).toBe(true);
    expect(existsSync(join(SRC, "app", "quotations", "page.tsx"))).toBe(true);
  });

  it("the panel uses those constants and those hrefs, not hand-typed copies", () => {
    const b = refusalBranch();
    expect(b).toContain("{SALES_ITINERARY_UNPRICED_TITLE}");
    expect(b).toContain("{SALES_ITINERARY_UNPRICED_BODY}");
    expect(b).toContain("href={salesItineraryEditHref(id)}");
    expect(b).toContain("href={SALES_ITINERARY_LIST_HREF}");
    expect(b).toContain(">Back to quotation<");
    expect(b).toContain(">Back to Quotations<");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   6 · THE EXECUTED MATRIX
   ────────────────────────────────────────────────────────────────────────── */

describe("QUOTESALESDOC01 §6 — what refuses and what stays legal", () => {
  it("REFUSES · a blank `+ Add stay` row", () => {
    expect(documentRefused(snapshotOf([blankRow()]))).toBe(true);
  });

  it("REFUSES · a catalogue hotel whose rate does not cover the date", () => {
    expect(documentRefused(snapshotOf([catalogueUncovered()], WITH_RATES))).toBe(true);
  });

  it("REFUSES · one unpriced night among priced ones — the expensive case", () => {
    const s = snapshotOf([cataloguePriced("2026-11-10"), blankRow("2026-11-11"), namedManualPriced("2026-11-12")], WITH_RATES);
    expect((s as { nights: unknown[] }).nights).toHaveLength(3);
    expect(documentRefused(s)).toBe(true);
  });

  it("LEGAL · fully catalogue-priced", () => {
    expect(documentRefused(snapshotOf([cataloguePriced()], WITH_RATES))).toBe(false);
  });

  it("LEGAL · fully hand-typed", () => {
    expect(documentRefused(snapshotOf([namedManualPriced()]))).toBe(false);
  });

  it("LEGAL · a NAMED manual stay at zero — PR #200's deliberate distinction", () => {
    expect(documentRefused(snapshotOf([namedManualZero()]))).toBe(false);
  });

  it("LEGAL · a fully priced mixed catalogue + manual document", () => {
    expect(documentRefused(snapshotOf([cataloguePriced("2026-11-10"), namedManualPriced("2026-11-11")], WITH_RATES))).toBe(false);
  });

  it("LEGAL · a quotation with no hotel nights at all keeps today's behaviour", () => {
    expect(documentRefused(snapshotOf([]))).toBe(false);
    expect(documentRefused({ stays: [], results: [] }), "and one with no nights key either").toBe(false);
    // …and the page still has its own empty-accommodation line for that document.
    expect(PAGE()).toContain("No accommodation in this quotation.");
  });

  it("FAIL-OPEN · a missing or unknown `source` is not proof, exactly as PR #201 accepted", () => {
    expect(documentRefused({ nights: [{ date: "2026-11-10" }] })).toBe(false);
    expect(documentRefused({ nights: [{ date: "2026-11-10", source: null }] })).toBe(false);
    expect(documentRefused({ nights: [{ source: "None" }] }), "case matters").toBe(false);
    expect(documentRefused(null)).toBe(false);
    expect(documentRefused({})).toBe(false);
  });

  it("NO SIBLING KEY may overrule the night rows", () => {
    // A snapshot is client-authored JSON. If a summary field beside the nights could suppress the
    // gate, whoever writes the snapshot decides whether the document prints — and the gate is
    // decoration. Proof lives in the rows.
    expect(documentRefused({
      nights: [{ date: "2026-11-10", source: "none" }],
      clientAllPriced: true, allPriced: true, validated: true, verdict: "priced",
      unpriced: false, unpricedNights: [], warnings: [],
    })).toBe(true);
    const g = strip(GATE());
    for (const key of ["clientAllPriced", "allPriced", "validated", "verdict", "warnings"])
      expect(g, `${key} must not be consulted`).not.toContain(key);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   7 · STATUS INDEPENDENCE
   ────────────────────────────────────────────────────────────────────────── */

describe("QUOTESALESDOC01 §7 — no history buys a pass", () => {
  it("the gate expression consults the snapshot and nothing else", () => {
    const b = refusalBranch();
    expect(b, "no status in the condition").not.toContain("q.status");
    expect(b).not.toContain("status ===");
    expect(b).not.toContain("canConvert");
  });

  it("every status refuses on the same unpriced snapshot, Won and Sent included", () => {
    const unpriced = snapshotOf([blankRow()]);
    const priced = snapshotOf([cataloguePriced()], WITH_RATES);
    for (const status of QUOTATION_STATUSES) {
      // The page reads `q.status` for the header only; the decision takes the snapshot alone, so
      // the status is executed here as the irrelevance it is.
      expect(documentRefused(unpriced), `${status} unpriced`).toBe(true);
      expect(documentRefused(priced), `${status} priced`).toBe(false);
    }
    expect(QUOTATION_STATUSES).toContain("won");
    expect(QUOTATION_STATUSES).toContain("sent");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   8 · THE DOCUMENT PAGE WRITES NOTHING
   ────────────────────────────────────────────────────────────────────────── */

describe("QUOTESALESDOC01 §8 — a read/render gate, and only that", () => {
  it("the page performs no write of any kind", () => {
    const c = PCODE();
    for (const bad of [".insert(", ".update(", ".delete(", ".upsert(", ".rpc(",
      "revalidatePath(", "audit", "setQuotationStatus", "convertToReservation",
      "saveQuotation", "saveQuotationVersion"])
      expect(c, `${bad} must not appear on a document page`).not.toContain(bad);
  });

  it("it imports no server action, and declares no server action of its own", () => {
    expect(PAGE()).not.toContain('"use server"');
    expect(PCODE()).not.toMatch(/from "@\/app\/[^"]*actions"/);
  });

  it("access is unchanged — same sign-in redirect, same not-found, same RLS client", () => {
    const c = PCODE();
    expect(c).toContain('const supabase = await createClient();');
    expect(c).toContain('if (!user) redirect("/login");');
    expect(c).toContain("if (!q) notFound();");
    expect(c, "no service-role bypass").not.toMatch(/service_role|SERVICE_ROLE|createAdminClient/);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   9 · WHAT THIS SLICE MUST NOT DISTURB
   ────────────────────────────────────────────────────────────────────────── */

describe("QUOTESALESDOC01 §9 — the neighbours are untouched", () => {
  it("the missing-start-date refusal is intact, word for word", () => {
    const c = PCODE();
    expect(c).toContain("if (!hasStartDate(q.start_date)) {");
    expect(c).toContain('from "@/lib/quote/startDate"');
    expect(c).toContain("{START_DATE_REQUIRED_DOCUMENT}");
    expect(c).toContain("This quotation has no start date");
    expect(read("lib", "quote", "startDate.ts")).toContain("A Sales Itinerary prints the travel dates");
  });

  it("the valid document is unchanged — same blocks, same wording, same print behaviour", () => {
    const c = PCODE();
    expect(c).toContain("const priceBlocks = priceBlocksForDocument(q.snapshot, results);");
    expect(c).toContain('saleCcy === "USD" ? r.sell : (r.sellLocal ?? r.sell)');
    expect(c).toContain("priceBlocks.length > 1");
    expect(c).toContain("<PrintButton />");
    expect(PAGE()).toContain("Price per person in {saleCcy}, based on double/twin sharing.");
    expect(PAGE(), "no automatic season terminology crept in").not.toMatch(/High season|Low season/i);
  });

  it("PR #201's three write gates are all still standing", () => {
    const a = ACTIONS();
    expect(a).toContain('if (to === "sent" && snapshotHasUnpricedNights(');            // pipeline Send
    expect(a).toContain('if (snapshotHasUnpricedNights(q.snapshot)) return { kind: "unpriced_nights" };'); // convert
    expect(a.split('if ((input.status ?? "draft") === "sent" && snapshotHasUnpricedNights(persistedSnapshot))').length - 1,
      "both save actions").toBe(2);
    expect(a.split("snapshotHasUnpricedNights(").length - 1, "four write-path call sites").toBe(4);
  });

  it("PR #202's linked-reservation read model is untouched", () => {
    expect(existsSync(join(SRC, "lib", "quote", "linkedReservations.ts"))).toBe(true);
    const p = strip(read("app", "quotations", "page.tsx"));
    expect(p, "the pipeline still groups every linked reservation").toContain("linkedReservations");
    expect(p, "and the lossy Map is still gone").not.toContain("new Map([quotation_id, code])");
  });

  it("this slice added exactly one module and touched exactly one page", () => {
    expect(existsSync(join(SRC, "lib", "quote", "salesItineraryDoc.ts"))).toBe(true);
    // The copy module holds WORDS, not judgement: its CODE calls nothing and branches on nothing.
    // (Its header prose names the rule it defers to, which is exactly what prose is for.)
    expect(strip(COPY()), "the copy module decides nothing").not.toContain("snapshotHasUnpricedNights");
    expect(strip(COPY())).not.toContain("if (");
    // the document route folder gained only this test and nothing else structural
    expect(readdirSync(join(SRC, "app", "quotations", "[id]", "sales-itinerary")).sort())
      .toEqual(["page.tsx", "priceLabels.test.ts",
        "salesItineraryUnpricedGateQuoteSalesDoc01.test.ts", "tourDuration.test.ts", "tourDuration.ts"]);
  });
});
