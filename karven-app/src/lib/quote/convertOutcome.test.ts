// PFR-AH2 — conversion's three answers and their sentences, EXECUTED.
// The action and the screen cannot be imported under the node environment; they are pinned in
// app/quote/convertDuplicateRefusalPfrAh2.test.ts. Everything here is behaviour.
import { describe, it, expect } from "vitest";
import {
  CONVERT_QUOTATION_KINDS, alreadyConvertedText, notConvertibleText,
  convertQuotationMessage, convertedReservationId, type ConvertQuotationResult,
  type ConvertSuccessText,
} from "./convertOutcome";

/** REVISOR MINOR-2 (PR #141) — the screen now owns TWO success sentences, and which one is printed
 *  depends on whether the server watched the hotel cost lines land. `OK` became this pair; every
 *  assertion that used to compare against the single string now names the branch it means. */
const OK: ConvertSuccessText = {
  withCostLines: "Converted → reservation created (Won). Its hotel cost lines were drafted.",
  withoutCostLines: "Converted → reservation created (Won). Open the reservation to check its hotel holds.",
};

/** Everything an operator must never be shown. Item 6 of the required tests. */
const FORBIDDEN = [
  "digest", "Application error", "PGRST", "42501", "row-level security",
  "permission denied", "stack", "server components", "Error:",
];

describe("PFR-AH2 · the three answers this slice introduced", () => {
  // PFR-AH3 widened the union from three kinds to eight when it converted the four remaining
  // throw/digest paths. This assertion used to read "the union is exactly three answers"; the part
  // it still owns is that AH2's OWN three exist, are first, and are still worded. The full union
  // and its totality are asserted in convertOutcomeAh3.test.ts.
  it("names AH2's three kinds, still first and in reading order", () => {
    expect([...CONVERT_QUOTATION_KINDS].slice(0, 3))
      .toEqual(["converted", "already_converted", "not_convertible"]);
  });
  it("is frozen, so a caller cannot append a fourth at runtime", () => {
    expect(Object.isFrozen(CONVERT_QUOTATION_KINDS)).toBe(true);
  });
  it("each of AH2's three kinds produces a usable sentence", () => {
    const all: ConvertQuotationResult[] = [
      { kind: "converted", reservationId: "r1", costLinesDrafted: true },
      { kind: "converted", reservationId: "r2", costLinesDrafted: false },
      { kind: "already_converted", code: "R-260810-AB12" },
      { kind: "not_convertible", status: "lost" },
    ];
    // Totality over the WHOLE union moved to convertOutcomeAh3.test.ts when AH3 widened it.
    for (const k of all.map((r) => r.kind)) expect(CONVERT_QUOTATION_KINDS).toContain(k);
    for (const r of all) {
      const t = convertQuotationMessage(r, OK);
      expect(t, `${r.kind} must be worded`).toBeTruthy();
      expect(t.trim().length, `${r.kind} must not be blank`).toBeGreaterThan(20);
    }
  });
});

describe("PFR-AH2 · the already-converted sentence is what the stale tab needed", () => {
  it("names the reservation that already exists, so the operator can go to it", () => {
    const t = alreadyConvertedText("R-260810-AB12");
    expect(t).toContain("already been converted to reservation R-260810-AB12");
    expect(t, "and says plainly that nothing was doubled").toContain("Nothing new was created");
  });
  it("still works when RLS hides the reservation from this user", () => {
    const t = alreadyConvertedText(null);
    expect(t).toContain("already been converted to a reservation");
    expect(t).toContain("Nothing new was created");
    expect(t, "no null or undefined leaks into the sentence").not.toMatch(/null|undefined/);
  });
  it("both forms are free of technical text", () => {
    for (const t of [alreadyConvertedText("R-1"), alreadyConvertedText(null)])
      for (const bad of FORBIDDEN) expect(t.toLowerCase()).not.toContain(bad.toLowerCase());
  });
});

describe("PFR-AH2 · a non-convertible quotation never echoes a raw status", () => {
  it("renders a known status through its operator-facing label", () => {
    expect(notConvertibleText("lost")).toContain("marked lost");
    expect(notConvertibleText("expired")).toContain("marked expired");
  });
  it("an UNKNOWN status falls back rather than reaching the screen", () => {
    for (const junk of ["some_new_status", "42501", "PGRST116"]) {
      const t = notConvertibleText(junk);
      expect(t, `"${junk}" must not be echoed`).not.toContain(junk);
      expect(t).toContain("can no longer be converted");
    }
    // Blank/whitespace cannot be checked with not.toContain (every string contains ""), so they
    // are asserted by the sentence they must produce instead.
    for (const blank of ["", "   "]) {
      expect(notConvertibleText(blank)).toContain("can no longer be converted");
    }
  });
  it("says nothing was written, because nothing was", () => {
    expect(notConvertibleText("lost")).toContain("Nothing was created");
  });
});

describe("PFR-AH2 · success is untouched, and only success reports a reservation", () => {
  // REVISOR MINOR-2 RESTATED, not deleted. This pin used to read "the converted answer prints the
  // SCREEN's own sentence, unchanged" and compared against ONE string. What it exists to guard —
  // that lib never invents the success wording — is unchanged and is asserted twice as hard below,
  // once per branch. What changed is that a successful conversion has two truths to tell, because
  // the cost-line step is fail-safe and can be refused by money RLS without failing the booking.
  it("the converted answer prints the SCREEN's own sentence, for each branch", () => {
    expect(convertQuotationMessage({ kind: "converted", reservationId: "r1", costLinesDrafted: true }, OK))
      .toBe(OK.withCostLines);
    expect(convertQuotationMessage({ kind: "converted", reservationId: "r1", costLinesDrafted: false }, OK))
      .toBe(OK.withoutCostLines);
  });
  it("the success wording is the caller's — the module never invents its own copy", () => {
    const other: ConvertSuccessText = {
      withCostLines: "A COMPLETELY DIFFERENT SUCCESS SENTENCE.",
      withoutCostLines: "AND A COMPLETELY DIFFERENT SECOND ONE.",
    };
    expect(convertQuotationMessage({ kind: "converted", reservationId: "r1", costLinesDrafted: true }, other))
      .toBe(other.withCostLines);
    expect(convertQuotationMessage({ kind: "converted", reservationId: "r1", costLinesDrafted: false }, other))
      .toBe(other.withoutCostLines);
  });
  it("a conversion that did NOT draft cost lines never gets the sentence that says it did", () => {
    // The whole of MINOR-2 in one assertion: money RLS refuses a Supervisor's cost lines on a tour
    // that has started, the fail-safe wrapper swallows it, the booking is real — and the operator
    // must not be sent looking for rows nobody wrote.
    expect(convertQuotationMessage({ kind: "converted", reservationId: "r1", costLinesDrafted: false }, OK))
      .not.toBe(OK.withCostLines);
  });
  it("only `converted` yields a reservation id — a refusal can never be read as one", () => {
    expect(convertedReservationId({ kind: "converted", reservationId: "r-9", costLinesDrafted: true })).toBe("r-9");
    expect(convertedReservationId({ kind: "already_converted", code: "R-1" })).toBeNull();
    expect(convertedReservationId({ kind: "not_convertible", status: "lost" })).toBeNull();
  });
  it("a refusal is NEVER the success sentence — swallowing a duplicate as success is visible", () => {
    for (const r of [
      { kind: "already_converted", code: "R-1" } as const,
      { kind: "already_converted", code: null } as const,
      { kind: "not_convertible", status: "lost" } as const,
    ]) {
      expect(convertQuotationMessage(r, OK)).not.toBe(OK.withCostLines);
      expect(convertQuotationMessage(r, OK)).not.toBe(OK.withoutCostLines);
    }
  });
});

describe("PFR-AH2 · no answer may carry technical text", () => {
  it("every kind, checked against the forbidden list", () => {
    const all: ConvertQuotationResult[] = [
      { kind: "converted", reservationId: "r1", costLinesDrafted: true },
      { kind: "converted", reservationId: "r1", costLinesDrafted: false },
      { kind: "already_converted", code: "R-260810-AB12" },
      { kind: "already_converted", code: null },
      { kind: "not_convertible", status: "lost" },
      { kind: "not_convertible", status: "PGRST116" },
    ];
    for (const r of all) {
      const t = convertQuotationMessage(r, OK).toLowerCase();
      for (const bad of FORBIDDEN) expect(t, `${r.kind} leaked "${bad}"`).not.toContain(bad.toLowerCase());
    }
  });
});
