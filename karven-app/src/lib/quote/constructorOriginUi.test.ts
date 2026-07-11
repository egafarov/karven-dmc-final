// CORE-2B B3 — pure Constructor-origin UI helper tests.
import { describe, it, expect } from "vitest";
import { constructorOriginUi, constructorQuoteHref } from "./constructorOriginUi";

describe("constructorOriginUi", () => {
  it("initial import returns a title-specific label + independent-copy description", () => {
    const ui = constructorOriginUi({ kind: "constructor", title: "AZ 4N classic" });
    expect(ui?.label).toBe("Imported from Constructor: AZ 4N classic");
    expect(ui?.description).toContain("Independent quotation draft");
    expect(ui?.description).toContain("do not affect the Constructor draft");
  });

  it("trims the title safely", () => {
    expect(constructorOriginUi({ kind: "constructor", title: "  Trip  " })?.label)
      .toBe("Imported from Constructor: Trip");
  });

  it("blank/missing title falls back to the generic import label", () => {
    expect(constructorOriginUi({ kind: "constructor", title: "   " })?.label).toBe("Imported from Constructor");
    expect(constructorOriginUi({ kind: "constructor", title: null })?.label).toBe("Imported from Constructor");
    expect(constructorOriginUi({ kind: "constructor" })?.label).toBe("Imported from Constructor");
  });

  it("saved version with constructor source returns a generic badge, no title, no description", () => {
    const ui = constructorOriginUi({ kind: "version", title: "should-not-show", persistedSource: "constructor" });
    expect(ui).toEqual({ label: "Constructor origin", description: null });
    expect(ui?.label).not.toContain("should-not-show");
  });

  it("manual / legacy version, template, and new flow return no Constructor UI", () => {
    expect(constructorOriginUi({ kind: "version", persistedSource: "manual" })).toBeNull();
    expect(constructorOriginUi({ kind: "version", persistedSource: "legacy" })).toBeNull();
    expect(constructorOriginUi({ kind: "template", title: "T", persistedSource: "template" })).toBeNull();
    expect(constructorOriginUi({ kind: undefined })).toBeNull();
  });

  it("a template load never shows a constructor badge (version-only gate)", () => {
    expect(constructorOriginUi({ kind: "template", persistedSource: "constructor" })).toBeNull();
  });

  it("does not mutate its input", () => {
    const input = { kind: "constructor" as const, title: "X" };
    const before = JSON.stringify(input);
    constructorOriginUi(input);
    expect(JSON.stringify(input)).toBe(before);
  });
});

describe("constructorQuoteHref", () => {
  it("builds the same-tab import route on the canonical constructorId param", () => {
    expect(constructorQuoteHref("abc-123")).toBe("/quote?constructorId=abc-123");
  });
  it("URL-encodes unsafe ids", () => {
    expect(constructorQuoteHref("a b/c&d")).toBe("/quote?constructorId=a%20b%2Fc%26d");
  });
  it("empty id yields a safe, non-injectable href (route resolves to not-found)", () => {
    expect(constructorQuoteHref("")).toBe("/quote?constructorId=");
  });
  it("never emits the legacy `?constructor=` param (Object.prototype collision)", () => {
    expect(constructorQuoteHref("abc-123")).not.toContain("constructor=");
  });
});
