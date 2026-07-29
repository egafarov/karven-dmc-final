// W3-002 / W3-004-A — the three-state table.
import { describe, it, expect } from "vitest";
import {
  REFUSAL_MARKER,
  DB_REFUSAL_TEXT,
  UNCONFIRMED_SERVICE_LINE,
  UNCONFIRMED_QUOTATION_SAVE,
  UNCONFIRMED_TEMPLATE_SAVE,
  refuse,
  asRefusal,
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
      // Real PostgREST sentences. The PGRST code lives in `error.code`, never in the message,
      // so these are what actually reaches the browser.
      "JSON object requested, multiple (or no) rows returned",
      "Cannot coerce the result to a single JSON object",
      "Could not find the function public.upsert_reservation_service_line(p_id, p_reservation_id) in the schema cache",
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
      // "does not exist" alone must NOT swallow an authored sentence that says what to fix
      "PARTNER_NOT_FOUND: partner does not exist in this tenant",
      "Template not found or not permitted.",
      "Your profile has no office assigned — ask an admin to set it.",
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
  const ALL = [
    ["service line", UNCONFIRMED_SERVICE_LINE],
    ["quotation", UNCONFIRMED_QUOTATION_SAVE],
    ["template", UNCONFIRMED_TEMPLATE_SAVE],
  ] as const;

  for (const [label, text] of ALL) {
    it(`${label}: says we do not know, says what to CHECK, and warns that pressing again duplicates`, () => {
      expect(text).toMatch(/may have completed/i);                 // we do not know
      expect(text).toMatch(/check/i);                              // go and look
      expect(text).toMatch(/twice/i);                              // pressing again is not free
      // Retry advice must always be CONDITIONED on checking first — never bare.
      expect(text).toMatch(/check[^.]*before you press/i);
      expect(text).not.toMatch(/\bsafe to retry\b|\bjust try again\b|\bsimply try again\b/i);
    });

    it(`${label}: promises nothing about a refresh it cannot guarantee`, () => {
      // The refresh reads the same heavy route that is the suspected root cause of the failure,
      // so claiming it already succeeded would move the false confidence rather than remove it.
      expect(text).not.toMatch(/has been refreshed|is now up to date|list is current/i);
    });
  }

  it("each sentence names its subject, so a non-native reader cannot parse it as an instruction", () => {
    // "Save may have completed" reads to an RU/TR speaker as "you may still complete the save".
    for (const [, text] of ALL) expect(text).toMatch(/^The save may have completed/);
  });

  it("each sentence names the button, not a vague 'again'", () => {
    expect(UNCONFIRMED_SERVICE_LINE).toContain("press Add again");
    expect(UNCONFIRMED_QUOTATION_SAVE).toContain("press Save again");
    expect(UNCONFIRMED_TEMPLATE_SAVE).toContain("press Save again");
  });

  it("each sentence names the screen where THAT object actually lives", () => {
    expect(UNCONFIRMED_SERVICE_LINE).toContain("Services list above");
    expect(UNCONFIRMED_QUOTATION_SAVE).toContain("Open Quotations in another tab");
    expect(UNCONFIRMED_TEMPLATE_SAVE).toContain("Open Templates in another tab");
    // …and never sends the operator to the wrong list
    expect(UNCONFIRMED_TEMPLATE_SAVE).not.toContain("Quotations");
    expect(UNCONFIRMED_QUOTATION_SAVE).not.toContain("Templates");
  });

  it("none of them claims the 503 itself is fixed", () => {
    for (const [, text] of ALL) expect(text).not.toMatch(/fixed|resolved|no longer happens/i);
  });
});

describe("W3-002/004-A — refuse()", () => {
  it("puts the marker first so classification cannot be fooled by the body", () => {
    expect(refuse("x").startsWith(REFUSAL_MARKER)).toBe(true);
    expect(refuse("x")).toBe(`${REFUSAL_MARKER} x`);
  });

  it("is idempotent — a guard re-wrapped by a caller does not grow a second marker", () => {
    const once = refuse("Finance is read-only for quotation authoring.");
    expect(refuse(once)).toBe(once);
    expect(refusalMessage(new Error(refuse(once)))).toBe("Finance is read-only for quotation authoring.");
    expect((refuse(once).match(new RegExp(REFUSAL_MARKER, "g")) ?? []).length).toBe(1);
  });

  it("asRefusal marks a guard thrown by SHARED code, and keeps its sentence", () => {
    // actionContext / assertCanApproveSaleRanges are deterministic refusals that write nothing,
    // but they are used by every screen — so they are marked at the call site, not at source.
    const shared = new Error("Your profile has no office assigned — ask an admin to set it.");
    expect(classifySaveError(asRefusal(shared))).toBe("refused");
    expect(refusalMessage(asRefusal(shared))).toBe("Your profile has no office assigned — ask an admin to set it.");
    // already-marked input survives one more wrap unchanged
    const already = new Error(refuse("Finance is read-only for quotation authoring."));
    expect(refusalMessage(asRefusal(already))).toBe("Finance is read-only for quotation authoring.");
    // non-Error input still becomes a refusal, never an empty box
    expect(classifySaveError(asRefusal("plain string"))).toBe("refused");
    expect(refusalMessage(asRefusal(null))).toBe(DB_REFUSAL_TEXT);
  });

  it("round-trips: what refuse() writes, refusalMessage() reads back", () => {
    const sentence = "Service lines are only for direct reservations — this reservation originates from a quotation.";
    expect(refusalMessage(new Error(refuse(sentence)))).toBe(sentence);
    expect(classifySaveError(new Error(refuse(sentence)))).toBe("refused");
  });
});
