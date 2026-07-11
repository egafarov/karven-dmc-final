// CORE-2B B4 blocker fix — prototype-safe /quote search-param parser tests.
import { describe, it, expect } from "vitest";
import { parseQuoteSearchParams } from "./quoteSearchParams";

describe("parseQuoteSearchParams", () => {
  // 1 — plain empty object → new quote, all origins null.
  it("plain empty object → new quote with all origins null", () => {
    expect(parseQuoteSearchParams({})).toEqual({
      ok: true, from: null, template: null, constructorId: null, recalc: false,
    });
  });

  // 2 — the exact B4 trap: an ordinary {} inherits Object.prototype.constructor, but the parser
  // must NOT treat that inherited property as a legacy param.
  it("ordinary {} inherits Object.prototype.constructor yet is not treated as legacy", () => {
    const raw: Record<string, unknown> = {};
    expect((raw as { constructor?: unknown }).constructor).toBe(Object); // trap really exists
    const out = parseQuoteSearchParams(raw);
    expect(out.ok).toBe(true);
    if (out.ok) expect(out.constructorId).toBeNull();
  });

  // 3 — Object.create({constructor: Object}) must not produce a Constructor origin or legacy.
  it("Object.create({constructor: Object}) yields a plain new quote", () => {
    const raw = Object.create({ constructor: Object }) as Record<string, unknown>;
    expect(parseQuoteSearchParams(raw)).toEqual({
      ok: true, from: null, template: null, constructorId: null, recalc: false,
    });
  });

  // 4 — inherited truthy from/template/constructorId on the prototype are ignored.
  it("ignores inherited truthy from/template/constructorId on the prototype", () => {
    const raw = Object.create({ from: "P", template: "P", constructorId: "P" }) as Record<string, unknown>;
    expect(parseQuoteSearchParams(raw)).toEqual({
      ok: true, from: null, template: null, constructorId: null, recalc: false,
    });
  });

  // 5 — own constructorId string accepted.
  it("accepts an own constructorId string", () => {
    expect(parseQuoteSearchParams({ constructorId: "d29e-8984" })).toEqual({
      ok: true, from: null, template: null, constructorId: "d29e-8984", recalc: false,
    });
  });

  // 6 — own from string accepted.
  it("accepts an own from string", () => {
    expect(parseQuoteSearchParams({ from: "ver-1" })).toEqual({
      ok: true, from: "ver-1", template: null, constructorId: null, recalc: false,
    });
  });

  // 7 — own template string accepted.
  it("accepts an own template string", () => {
    expect(parseQuoteSearchParams({ template: "tpl-1" })).toEqual({
      ok: true, from: null, template: "tpl-1", constructorId: null, recalc: false,
    });
  });

  // 8 — two simultaneous origins → ambiguous_origin (all three pairwise combinations).
  it("two simultaneous origins → ambiguous_origin", () => {
    expect(parseQuoteSearchParams({ from: "a", template: "b" })).toEqual({ ok: false, reason: "ambiguous_origin" });
    expect(parseQuoteSearchParams({ from: "a", constructorId: "b" })).toEqual({ ok: false, reason: "ambiguous_origin" });
    expect(parseQuoteSearchParams({ template: "a", constructorId: "b" })).toEqual({ ok: false, reason: "ambiguous_origin" });
  });

  // 9 — all three origins → ambiguous_origin.
  it("all three origins → ambiguous_origin", () => {
    expect(parseQuoteSearchParams({ from: "a", template: "b", constructorId: "c" }))
      .toEqual({ ok: false, reason: "ambiguous_origin" });
  });

  // 10 — repeated / array origin value → invalid_value.
  it("repeated / array origin value → invalid_value", () => {
    expect(parseQuoteSearchParams({ constructorId: ["a", "b"] })).toEqual({ ok: false, reason: "invalid_value" });
    expect(parseQuoteSearchParams({ from: ["a"] })).toEqual({ ok: false, reason: "invalid_value" });
  });

  // 11 — empty / whitespace-only origin value → invalid_value.
  it("empty / whitespace-only origin value → invalid_value", () => {
    expect(parseQuoteSearchParams({ constructorId: "" })).toEqual({ ok: false, reason: "invalid_value" });
    expect(parseQuoteSearchParams({ from: "   " })).toEqual({ ok: false, reason: "invalid_value" });
  });

  // 12 — function / object / number origin value → invalid_value.
  it("function / object / number origin value → invalid_value", () => {
    expect(parseQuoteSearchParams({ constructorId: () => "x" })).toEqual({ ok: false, reason: "invalid_value" });
    expect(parseQuoteSearchParams({ template: { id: 1 } })).toEqual({ ok: false, reason: "invalid_value" });
    expect(parseQuoteSearchParams({ from: 123 })).toEqual({ ok: false, reason: "invalid_value" });
  });

  // 13 — own legacy `constructor` → legacy_constructor_param (even when empty).
  it("own legacy `constructor` → legacy_constructor_param (even when empty)", () => {
    expect(parseQuoteSearchParams({ constructor: "d29e-8984" })).toEqual({ ok: false, reason: "legacy_constructor_param" });
    expect(parseQuoteSearchParams({ constructor: "" })).toEqual({ ok: false, reason: "legacy_constructor_param" });
  });

  // 14 — inherited `constructor` does NOT trigger legacy handling.
  it("inherited `constructor` does NOT trigger legacy handling", () => {
    const raw: Record<string, unknown> = { from: "ver-1" }; // inherits Object.prototype.constructor
    expect(parseQuoteSearchParams(raw)).toEqual({
      ok: true, from: "ver-1", template: null, constructorId: null, recalc: false,
    });
  });

  // 15 — recalc parity with the pre-fix route (Boolean() of the own raw value).
  it("preserves pre-fix recalc semantics", () => {
    expect(parseQuoteSearchParams({ template: "t", recalc: "1" })).toEqual({
      ok: true, from: null, template: "t", constructorId: null, recalc: true,
    });
    expect(parseQuoteSearchParams({ template: "t", recalc: "" })).toMatchObject({ ok: true, recalc: false });
    expect(parseQuoteSearchParams({ template: "t" })).toMatchObject({ ok: true, recalc: false });
    expect(parseQuoteSearchParams({ recalc: "yes" })).toMatchObject({ ok: true, from: null, template: null, recalc: true });
  });

  // 16 — input object is not mutated.
  it("does not mutate its input", () => {
    const raw = { from: "a", recalc: "1" };
    const before = JSON.stringify(raw);
    parseQuoteSearchParams(raw);
    expect(JSON.stringify(raw)).toBe(before);
    expect(Object.keys(raw)).toEqual(["from", "recalc"]);
  });

  // Regression fixture — the precise B4 runtime trap: a request with ONLY ?from must not be
  // mis-read as also carrying a constructor origin (pre-fix that produced Object → route 404).
  it("REGRESSION: ?from alone is not poisoned by the phantom constructor (B4 trap)", () => {
    const raw = { from: "9d6796a7-4b4f-49b3-9f83-bb653699ad96" };
    expect(parseQuoteSearchParams(raw)).toEqual({
      ok: true, from: "9d6796a7-4b4f-49b3-9f83-bb653699ad96", template: null, constructorId: null, recalc: false,
    });
  });

  // Regression fixture — plain /quote (no params) must resolve to a NEW quote, not a 404.
  it("REGRESSION: plain /quote (empty params) resolves to a new quote", () => {
    expect(parseQuoteSearchParams({})).toMatchObject({
      ok: true, from: null, template: null, constructorId: null,
    });
  });

  // Legacy canonical import URL must resolve to not-found rather than a blank builder.
  it("REGRESSION: legacy ?constructor= is rejected (not a silent blank new quote)", () => {
    expect(parseQuoteSearchParams({ constructor: "abc-123" })).toEqual({
      ok: false, reason: "legacy_constructor_param",
    });
  });
});
