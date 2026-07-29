// W3-003 — the PAYABLE-SUPPLIER vocabulary, in one place.
//
// Owner decision (final): a supplier is the entity or person KARVEN actually PAYS.
//   * A transport company is a supplier when KARVEN pays that company.
//   * A restaurant is a supplier when KARVEN pays that restaurant.
//   * A guide is a supplier ONLY when KARVEN pays the individual guide directly. When KARVEN
//     pays a guide company / agency, the AGENCY is the supplier and the individual guide stays
//     an operational resource in the Guides catalogue.
// Nothing in this module (or anywhere else) converts a catalogue row into a supplier: a
// transport company, restaurant or guide becomes payable only by a deliberate operator action
// on /suppliers. Catalogue tables and public.supplier stay separate records on purpose — only
// public.supplier ids are valid in reservation_cost.supplier_id / payment.supplier_id.
//
// PURE: no DB, no React, no server runtime. Tested in payable.test.ts.

/** Categories that can be registered from the Payable suppliers screen.
 *  A SUBSET of the existing 0006 `supplier.category` CHECK set
 *  ('hotel','transport','restaurant','guide','entrance','other') — no migration is involved.
 *  'hotel' is deliberately absent: hotels are registered on /hotels, and one supplier row must
 *  never have two competing edit surfaces. */
export const PAYABLE_SUPPLIER_CATEGORIES = ["transport", "restaurant", "guide", "entrance", "other"] as const;
export type PayableSupplierCategory = (typeof PAYABLE_SUPPLIER_CATEGORIES)[number];

export const PAYABLE_SUPPLIER_CATEGORY_LABEL: Record<PayableSupplierCategory, string> = {
  transport: "Transport",
  restaurant: "Restaurant / Catering",
  guide: "Guide",
  entrance: "Entrance / Tickets",
  other: "Other",
};

/** The one sentence that decides whether a row belongs in the payable directory at all.
 *  Shown next to the category chooser, because "who do we pay" is the whole rule.
 *  The guide sentence also names the CATEGORY the agency goes under: an operator who reads
 *  "register the company" and files a guide agency under Other would never see it on a Guide
 *  service line, and would end up registering it a second time. */
export const PAYABLE_SUPPLIER_CATEGORY_RULE: Record<PayableSupplierCategory, string> = {
  transport: "Register the transport company when KARVEN pays that company for the vehicles.",
  restaurant: "Register the restaurant when KARVEN pays that restaurant for the meals.",
  guide:
    "Register an individual guide ONLY when KARVEN pays that person directly. If you pay a guide company or agency, register the company instead — still under Guide, because guiding is what you pay them for. The individual guide then stays an operational resource in the Guides catalogue.",
  entrance: "Register the museum, site or ticket office KARVEN pays the entrance fees to.",
  other: "Register any other company or person KARVEN pays — MICE vendors, photographers, permit offices.",
};

export function isPayableSupplierCategory(v: unknown): v is PayableSupplierCategory {
  return (PAYABLE_SUPPLIER_CATEGORIES as readonly string[]).includes(String(v));
}

/** Characters that are invisible on screen but different to a byte comparison. Names get pasted
 *  out of PDF and Word invoices, which is exactly where these come from: a zero-width joiner or
 *  a BOM inside a name makes it a different string from the one typed by hand, and a comparison
 *  that misses that difference lets a second payable identity through. */
const INVISIBLE_CODEPOINTS = [0x200b, 0x200c, 0x200d, 0x2060, 0xfeff];
const stripInvisible = (s: string): string =>
  s
    .split("")
    .filter((ch) => !INVISIBLE_CODEPOINTS.includes(ch.charCodeAt(0)))
    .join("");

/** Duplicate-prevention key. Two payable identities for one real payee split the AP balance in
 *  half, so "Baku  Transfer LLC", "baku transfer llc" and a decomposed-Unicode paste of the same
 *  name must all collide. Case, inner whitespace, invisible characters and Unicode composition
 *  are normalized; nothing else is: punctuation and legal form ("LLC" vs "Ltd") are part of WHO
 *  gets paid, and folding them would merge two genuinely different companies. */
export function normalizeSupplierName(name: unknown): string {
  return stripInvisible(String(name ?? "").normalize("NFC"))
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** The stored form of a name: NFC, no invisible characters, collapsed whitespace, capped. Used
 *  on both sides of the write so the row that lands in the directory is the row the duplicate
 *  guard compared, and so the stored name matches what the operator reads off the invoice. */
export function cleanSupplierName(name: unknown, max = 160): string {
  return stripInvisible(String(name ?? "").normalize("NFC"))
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}
