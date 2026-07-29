// W3-002 / W3-004-A — the three-state table.
import { describe, it, expect } from "vitest";
import {
  REFUSAL_MARKER,
  DB_REFUSAL_TEXT,
  UNCONFIRMED_SERVICE_LINE,
  UNCONFIRMED_QUOTATION_SAVE,
  refuse,
  classifySaveError,
  refusalMessage,
  isDatabaseInternalMessage,
  safeDatabaseMessage,
} from "./saveOutcome";

describe("W3-002/004-A — classifySaveError", () => {
  it("calls a MARKED error a refusal — the server decided, nothing was written", () => {
    expect(classifySaveError(new Error(refuse("Tour has started.")))).toBe("refused");
    expect(classifySaveError(new Error(`${REFUSAL_MARKER} Service name is required.`))).toBe("refused");
  });

  it("calls every unmarked error UNCONFIRMED — the write may already have landed", () => {
    // The exact shapes W3-002 and W3-004 arrive as in production.
    for (const shape of [
      new Error("An unexpected response was received from the server."),
      new Error("Failed to fetch"),
      new Error("NetworkError when attempting to fetch resource."),
      new Error("Load failed"),
      new Error("503 Service Unavailable"),
      new Error("The operation was aborted."),
      new Error("An error occurred in the Server Components render."),
      new Error(""),
      new Error("something nobody predicted"),
    ]) {
      expect(classifySaveError(shape), shape.message).toBe("unconfirmed");
    }
  });

  it("never guesses 'saved' — the two states it can return are the two it is allowed to", () => {
    const outcomes = new Set(
      [new Error(refuse("no")), new Error("503"), "raw string", null, undefined, 42, {}].map(classifySaveError),
    );
    for (const o of outcomes) expect(["refused", "unconfirmed"]).toContain(o);
  });

  it("defaults to unconfirmed for non-Error throws, because a lost answer looks like nothing", () => {
    expect(classifySaveError(null)).toBe("unconfirmed");
    expect(classifySaveError(undefined)).toBe("unconfirmed");
    expect(classifySaveError({ digest: "1234567890" })).toBe("unconfirmed");
    expect(classifySaveError("plain string")).toBe("unconfirmed");
  });

  it("a marker in the MIDDLE of a message is not a refusal — only the server can put it first", () => {
    // Otherwise a supplier called "KARVEN_REFUSED: Ltd" typed into a form could flip the tone.
    expect(classifySaveError(new Error(`Catalog says ${REFUSAL_MARKER} something`))).toBe("unconfirmed");
  });

  it("tolerates leading whitespace, which frameworks add and strip unpredictably", () => {
    expect(classifySaveError(new Error(`\n  ${REFUSAL_MARKER} Not found or not permitted.`))).toBe("refused");
  });
});

describe("W3-002/004-A — refusalMessage", () => {
  it("shows the server's own sentence, without the marker", () => {
    expect(refusalMessage(new Error(refuse("Tour has started — only Finance, Master or Admin can edit prices/costs."))))
      .toBe("Tour has started — only Finance, Master or Admin can edit prices/costs.");
    expect(refusalMessage(new Error(refuse("Service name is required.")))).not.toContain(REFUSAL_MARKER);
  });

  it("never echoes an unmarked error — that text was not written for an operator", () => {
    expect(refusalMessage(new Error("An unexpected response was received from the server."))).toBe(DB_REFUSAL_TEXT);
    expect(refusalMessage(null)).toBe(DB_REFUSAL_TEXT);
  });

  it("never leaks database internals even when they arrive marked", () => {
    expect(refusalMessage(new Error(refuse('new row violates row-level security policy for table "supplier"'))))
      .toBe(DB_REFUSAL_TEXT);
    expect(refusalMessage(new Error(refuse("duplicate key value violates unique constraint \"quotation_pkey\""))))
      .toBe(DB_REFUSAL_TEXT);
  });

  it("falls back rather than showing an empty box", () => {
    expect(refusalMessage(new Error(REFUSAL_MARKER))).toBe(DB_REFUSAL_TEXT);
    expect(refusalMessage(new Error(`${REFUSAL_MARKER}    `))).toBe(DB_REFUSAL_TEXT);
  });
});

describe("W3-002/004-A — database text is never shown raw", () => {
  it("recognises Postgres/PostgREST internals", () => {
    for (const m of [
      'new row violates row-level security policy for table "supplier"',
      'duplicate key value violates unique constraint "x"',
      'insert or update on table "y" violates foreign key constraint "z"',
      'new row for relation "q" violates check constraint "c"',
      'null value in column "name" violates not-null constraint',
      'invalid input syntax for type uuid: "abc"',
      "permission denied for table quotation",
      "could not serialize access due to concurrent update",
      "deadlock detected",
      'syntax error at or near "select"',
      'relation "public.nope" does not exist',
      "PGRST116: JSON object requested",
      "JWT expired",
    ]) {
      expect(isDatabaseInternalMessage(m), m).toBe(true);
      expect(safeDatabaseMessage(m)).toBe(DB_REFUSAL_TEXT);
    }
  });

  it("keeps our OWN authored guard sentences, which say what to fix", () => {
    for (const m of [
      "Supplier is required when the service has a supplier cost.",
      "Tour has started — only Finance, Master or Admin can edit prices/costs.",
      "That partner belongs to another office.",
      "Per-person quantity must be greater than zero.",
    ]) {
      expect(isDatabaseInternalMessage(m), m).toBe(false);
      expect(safeDatabaseMessage(m)).toBe(m);
    }
  });

  it("turns empty/blank database text into the neutral sentence, not an empty box", () => {
    expect(safeDatabaseMessage("")).toBe(DB_REFUSAL_TEXT);
    expect(safeDatabaseMessage("   ")).toBe(DB_REFUSAL_TEXT);
    expect(safeDatabaseMessage(null)).toBe(DB_REFUSAL_TEXT);
    expect(safeDatabaseMessage(undefined)).toBe(DB_REFUSAL_TEXT);
  });

  it("the neutral sentence names no table, column, policy or constraint", () => {
    expect(DB_REFUSAL_TEXT.toLowerCase()).not.toMatch(/table|column|constraint|policy|relation|sql|postgres/);
  });
});

describe("W3-002/004-A — the unconfirmed sentences do the three jobs they exist for", () => {
  for (const [label, text] of [
    ["service line", UNCONFIRMED_SERVICE_LINE],
    ["quotation", UNCONFIRMED_QUOTATION_SAVE],
  ] as const) {
    it(`${label}: says we do not know, says where to look, and warns that pressing again duplicates`, () => {
      expect(text).toMatch(/did not confirm|may already/i);       // we do not know
      expect(text).toMatch(/check/i);                              // go and look
      expect(text).toMatch(/twice|second line|two versions/i);     // pressing again is not free
      // and it must never suggest that simply retrying is safe
      expect(text).not.toMatch(/\btry again\b/i);
      expect(text).not.toMatch(/\bsafe to retry\b/i);
    });
  }

  it("the service-line sentence tells the operator the list was already refreshed", () => {
    expect(UNCONFIRMED_SERVICE_LINE).toContain("The list has been refreshed");
  });

  it("the quotation sentence does not promise a refresh the builder does not do", () => {
    expect(UNCONFIRMED_QUOTATION_SAVE).not.toContain("has been refreshed");
    expect(UNCONFIRMED_QUOTATION_SAVE).toContain("Open Quotations in another tab");
  });
});

describe("W3-002/004-A — refuse()", () => {
  it("puts the marker first so classification cannot be fooled by the body", () => {
    expect(refuse("x").startsWith(REFUSAL_MARKER)).toBe(true);
    expect(refuse("x")).toBe(`${REFUSAL_MARKER} x`);
  });

  it("round-trips: what refuse() writes, refusalMessage() reads back", () => {
    const sentence = "Service lines are only for direct reservations — this reservation originates from a quotation.";
    expect(refusalMessage(new Error(refuse(sentence)))).toBe(sentence);
    expect(classifySaveError(new Error(refuse(sentence)))).toBe("refused");
  });
});
