// W3-003 — pure unit tests for the payable-supplier vocabulary.
// Every Unicode fixture is built with String.fromCharCode, never pasted as a literal: an editor,
// a copy-paste or a file-encoding conversion would silently normalize the literal away, and the
// test would then pass while proving nothing — which is exactly the bug class it guards.
import { describe, it, expect } from "vitest";
import {
  PAYABLE_SUPPLIER_CATEGORIES,
  PAYABLE_SUPPLIER_CATEGORY_LABEL,
  PAYABLE_SUPPLIER_CATEGORY_RULE,
  isPayableSupplierCategory,
  normalizeSupplierName,
  cleanSupplierName,
} from "./payable";

const ZWSP = String.fromCharCode(0x200b);
const ZWNJ = String.fromCharCode(0x200c);
const ZWJ = String.fromCharCode(0x200d);
const WJ = String.fromCharCode(0x2060);
const BOM = String.fromCharCode(0xfeff);
const S_CEDILLA = String.fromCharCode(0x015e);          // Ş precomposed
const COMBINING_CEDILLA = String.fromCharCode(0x0327);  // the combining mark

describe("W3-003 — registerable supplier categories", () => {
  it("is a strict subset of the 0006 supplier.category CHECK set (no migration implied)", () => {
    const CHECK_0006 = ["hotel", "transport", "restaurant", "guide", "entrance", "other"];
    for (const c of PAYABLE_SUPPLIER_CATEGORIES) expect(CHECK_0006).toContain(c);
  });

  it("excludes 'hotel' — hotels are registered on /hotels, not here", () => {
    expect(PAYABLE_SUPPLIER_CATEGORIES as readonly string[]).not.toContain("hotel");
  });

  it("covers every non-hotel bucket supplierFilterCategory can produce", () => {
    // supplierFilterCategory returns hotel | transport | guide | entrance | restaurant | other.
    // If a bucket were missing here, that bucket's picker could never be filled at all.
    for (const bucket of ["transport", "guide", "entrance", "restaurant", "other"]) {
      expect(PAYABLE_SUPPLIER_CATEGORIES as readonly string[]).toContain(bucket);
    }
  });

  it("labels and rules exist for every category", () => {
    for (const c of PAYABLE_SUPPLIER_CATEGORIES) {
      expect(PAYABLE_SUPPLIER_CATEGORY_LABEL[c]).toBeTruthy();
      expect(PAYABLE_SUPPLIER_CATEGORY_RULE[c].length).toBeGreaterThan(20);
    }
  });

  it("pins the owner decision about guides in the guide rule text", () => {
    const rule = PAYABLE_SUPPLIER_CATEGORY_RULE.guide;
    expect(rule).toContain("ONLY when KARVEN pays that person directly");
    expect(rule).toContain("guide company or agency");
    expect(rule).toContain("register the company instead");
    expect(rule).toContain("operational resource");
    // Naming the category matters: an agency filed under "Other" never appears on a Guide
    // service line, so the operator registers it a second time — a split AP balance.
    expect(rule).toContain("still under Guide");
  });

  it("rejects anything outside the set, including 'hotel' and junk", () => {
    expect(isPayableSupplierCategory("transport")).toBe(true);
    expect(isPayableSupplierCategory("hotel")).toBe(false);
    expect(isPayableSupplierCategory("")).toBe(false);
    expect(isPayableSupplierCategory(null)).toBe(false);
    expect(isPayableSupplierCategory(undefined)).toBe(false);
    expect(isPayableSupplierCategory("Transport")).toBe(false);
    expect(isPayableSupplierCategory("partner")).toBe(false);
  });
});

describe("W3-003 — duplicate-prevention key", () => {
  it("folds case and collapses inner whitespace", () => {
    expect(normalizeSupplierName("Baku  Transfer   LLC")).toBe("baku transfer llc");
    expect(normalizeSupplierName("  baku transfer llc  ")).toBe("baku transfer llc");
    expect(normalizeSupplierName("BAKU TRANSFER LLC")).toBe(normalizeSupplierName("Baku Transfer LLC"));
  });

  it("treats tabs and newlines as whitespace", () => {
    expect(normalizeSupplierName("Baku\tTransfer\nLLC")).toBe("baku transfer llc");
  });

  it("keeps legal form and punctuation — 'LLC' and 'Ltd' are different payees", () => {
    expect(normalizeSupplierName("Baku Transfer LLC")).not.toBe(normalizeSupplierName("Baku Transfer Ltd"));
    expect(normalizeSupplierName("A.B.C. Tours")).not.toBe(normalizeSupplierName("ABC Tours"));
  });

  it("is null/undefined safe", () => {
    expect(normalizeSupplierName(null)).toBe("");
    expect(normalizeSupplierName(undefined)).toBe("");
  });

  it("strips zero-width characters pasted out of PDF and Word invoices", () => {
    expect(normalizeSupplierName(`Baku${ZWSP}Transfer LLC`)).toBe("bakutransfer llc");
    expect(normalizeSupplierName(`${BOM}Baku Transfer LLC`)).toBe("baku transfer llc");
    expect(normalizeSupplierName(`Baku Trans${ZWNJ}fer${ZWJ} LLC${WJ}`)).toBe("baku transfer llc");
    // the invisible difference must not create a second payable identity
    expect(normalizeSupplierName(`Baku Transfer${ZWSP} LLC`)).toBe(normalizeSupplierName("Baku Transfer LLC"));
  });

  it("folds Unicode composition — an NFD paste is the same payee as the typed NFC name", () => {
    const precomposed = `${S_CEDILLA}eki Tur`;
    const decomposed = `S${COMBINING_CEDILLA}eki Tur`;
    expect(precomposed).not.toBe(decomposed);               // guards the fixture itself
    expect(decomposed.normalize("NFC")).toBe(precomposed);  // and the assumption behind the fix
    expect(normalizeSupplierName(decomposed)).toBe(normalizeSupplierName(precomposed));
  });
});

describe("W3-003 — stored name form", () => {
  it("collapses whitespace and trims, so the stored row is the row the guard compared", () => {
    expect(cleanSupplierName("  Baku   Transfer  LLC ")).toBe("Baku Transfer LLC");
    expect(normalizeSupplierName(cleanSupplierName("  Baku   Transfer  LLC "))).toBe("baku transfer llc");
  });

  it("preserves letter case — the invoice name is not lower-cased in storage", () => {
    expect(cleanSupplierName("Baku Transfer LLC")).toBe("Baku Transfer LLC");
  });

  it("stores no invisible character, so the stored name is the name on screen", () => {
    expect(cleanSupplierName(`${BOM}Baku${ZWSP} Transfer LLC`)).toBe("Baku Transfer LLC");
    expect(cleanSupplierName(`S${COMBINING_CEDILLA}eki Tur`)).toBe(`${S_CEDILLA}eki Tur`);
  });

  it("caps at the supplier.name write length used by the action", () => {
    expect(cleanSupplierName("x".repeat(400)).length).toBe(160);
    expect(cleanSupplierName("x".repeat(400), 80).length).toBe(80);
  });

  it("returns empty for blank input so the action can refuse it", () => {
    expect(cleanSupplierName("   ")).toBe("");
    expect(cleanSupplierName(`${ZWSP}${BOM}`)).toBe("");
    expect(cleanSupplierName(null)).toBe("");
  });
});
