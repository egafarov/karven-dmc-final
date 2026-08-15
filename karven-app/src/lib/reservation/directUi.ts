// Direct Reservations PR-2 — PURE UI model (no DB, no React). Tested in directUi.test.ts.
// The backend contract lives in 0073 + serviceLineActions; this module only mirrors it for
// form validation / display math so the UI never invents money rules of its own.

import { SERVICE_LINE_CATEGORIES, type ServiceLineCategory } from "./direct";

/* ---- category options (order = display order; values = EXACTLY the 0073 CHECK set) ---- */
export const SERVICE_CATEGORY_OPTIONS: { value: ServiceLineCategory; label: string }[] = [
  { value: "hotel", label: "Hotel" },
  { value: "transport", label: "Transport" },
  { value: "guide", label: "Guide" },
  { value: "restaurant", label: "Restaurant / Catering" },
  { value: "entrance", label: "Entrance / Tickets" },
  { value: "gala", label: "Gala / Event dinner" },
  { value: "entertainment", label: "Entertainment" },
  { value: "av_equipment", label: "AV / Equipment" },
  { value: "decor", label: "Decor / Staging" },
  { value: "photography", label: "Photo / Video" },
  { value: "permit", label: "Permits / Fees" },
  { value: "other", label: "Other" },
];

export const categoryLabel = (v: string): string =>
  SERVICE_CATEGORY_OPTIONS.find((o) => o.value === v)?.label ?? v;

/** Reverse lookup for the catalog quick-pick: match a free-text catalog `type` against our
 *  option labels or values (case-insensitive). Null when nothing matches — the caller keeps
 *  the current selection then (never guess a category for AP filing). */
export function categoryFromLabel(text: string | null | undefined): ServiceLineCategory | null {
  const t = (text ?? "").trim().toLowerCase();
  if (!t) return null;
  const hit = SERVICE_CATEGORY_OPTIONS.find((o) => o.value === t || o.label.toLowerCase() === t);
  return hit ? hit.value : null;
}

/** Supplier-PICKER filter (UX only — distinct from the cost-accounting mapping):
 *  gala dinners are supplied by restaurants; MICE specials live under 'other'. */
export function supplierFilterCategory(serviceCategory: string): string {
  if (["hotel", "transport", "guide", "entrance"].includes(serviceCategory)) return serviceCategory;
  if (serviceCategory === "restaurant" || serviceCategory === "gala") return "restaurant";
  return "other";
}

/** W3-003 — human label for the picker BUCKET (what `supplierFilterCategory` returns), not for
 *  the service category the operator picked. The empty state has to name the bucket it is empty
 *  for: "Gala / Event dinner" is supplied out of the Restaurant bucket, so telling the operator
 *  "no suppliers for Gala" would send them registering a payee under the wrong heading. */
export const SUPPLIER_BUCKET_LABEL: Record<string, string> = {
  hotel: "Hotel",
  transport: "Transport",
  guide: "Guide",
  entrance: "Entrance / Tickets",
  restaurant: "Restaurant / Catering",
  other: "Other",
};

export const supplierBucketLabel = (serviceCategory: string): string =>
  SUPPLIER_BUCKET_LABEL[supplierFilterCategory(serviceCategory)] ?? "Other";

/* ---- money display math (mirrors the RPC: 'total' forces qty 1; cents first) ---- */
const round2 = (x: number) => Math.round((x + Number.EPSILON) * 100) / 100;

export const effectiveQty = (basis: string, qty: number): number =>
  basis === "total" ? 1 : round2(Number(qty) || 0);

export const lineTotal = (basis: string, qty: number, unitPrice: number): number =>
  round2(effectiveQty(basis, qty) * round2(Number(unitPrice) || 0));

/* ---- service-line draft + validation (mirror of the RPC checks, friendly-first) ---- */
export interface ServiceLineDraft {
  name: string;
  category: string;
  supplierId: string;      // "" = none
  serviceDate: string;     // "" = none
  sellBasis: "pp" | "total";
  sellQty: number;
  sellUnitPrice: number;
  costBasis: "pp" | "total";
  costQty: number;
  costUnitPrice: number;
  costCurrency: string;
  note: string;
}

export const emptyServiceLineDraft = (expectedPax: number | null): ServiceLineDraft => ({
  name: "", category: "other", supplierId: "", serviceDate: "",
  sellBasis: "pp", sellQty: expectedPax && expectedPax > 0 ? expectedPax : 1, sellUnitPrice: 0,
  costBasis: "total", costQty: expectedPax && expectedPax > 0 ? expectedPax : 1, costUnitPrice: 0,
  costCurrency: "USD", note: "",
});

export const COST_CURRENCIES = ["USD", "EUR", "AZN", "GEL"] as const;

/** First blocking problem of a draft, or null when it is submittable.
 *  Same rules the backend enforces — the user just hears them earlier and nicer. */
export function validateServiceLineDraft(d: ServiceLineDraft): string | null {
  if (!d.name.trim()) return "Service name is required.";
  if (!(SERVICE_LINE_CATEGORIES as readonly string[]).includes(d.category)) return "Unknown service category.";
  if (d.sellBasis === "pp" && !(Number(d.sellQty) > 0)) return "Sale: per-person quantity must be greater than zero.";
  if (d.costBasis === "pp" && !(Number(d.costQty) > 0)) return "Net cost: per-person quantity must be greater than zero.";
  if (Number(d.sellUnitPrice) < 0 || Number(d.costUnitPrice) < 0) return "Amounts must be zero or positive.";
  if (!/^[A-Za-z]{3}$/.test(d.costCurrency.trim())) return "Invalid cost currency (expected a 3-letter code).";
  if (lineTotal(d.costBasis, d.costQty, d.costUnitPrice) > 0 && !d.supplierId)
    return "Supplier is required when the service has a supplier cost.";
  return null;
}

/* ---- direct-reservation create draft + validation (mirror of createDirectReservation) ---- */
export interface DirectCreateDraft {
  partnerId: string;
  /** PCL-01 — the company as TEXT, for authors who may not open the partner catalogue. It lands
   *  in `reservation.partner_name` (0009), the same denormalised column every reservation has
   *  always carried and the one the list, the invoice and the reports already read. */
  partnerName: string;
  title: string;
  market: "group" | "individual";
  startDate: string;
  endDate: string;
  pax: number;
  foc: number;
  saleCurrency: "USD" | "EUR";
  paxNote: string;
}

export const emptyDirectCreateDraft = (): DirectCreateDraft => ({
  partnerId: "", partnerName: "", title: "", market: "group", startDate: "", endDate: "",
  pax: 1, foc: 0, saleCurrency: "USD", paxNote: "",
});

/** PCL-01 — the client-side sentence for a missing free-text company. Exported so the form and
 *  the server action say the SAME thing; a mirror that drifts is worse than no mirror. */
export const DIRECT_COMPANY_NAME_REQUIRED = "Company name is required for a direct reservation.";

/* PFR-CD1 — the four sentences below were inline literals inside `validateDirectCreate`, and the
 * server action carried its own hand-typed copies of the same rules. Two places spelling one rule
 * agree by convention, which is another way of saying they will eventually disagree. They are
 * named here so BOTH sides read the same constant: the mirror returns them, and
 * lib/reservation/createDirectOutcome BUILDS its refusals from them. The strings are byte-for-byte
 * what `validateDirectCreate` has always returned — every existing test of its return values is
 * unaffected, deliberately. */

export const PARTNER_REQUIRED_FOR_DIRECT = "Partner is required for a direct reservation.";
export const DATES_REQUIRED_FOR_DIRECT = "Start and end dates are required.";
export const DATE_ORDER_FOR_DIRECT = "End date must not be before the start date.";
export const PAX_REQUIRED_FOR_DIRECT = "Pax must be at least 1.";
export const SALE_CURRENCY_FOR_DIRECT = "Sale currency must be USD or EUR.";

/* PFR-CD3 — WHICH CONTROL THE OPERATOR HAS TO GO AND FIX.
 *
 * A sentence tells the operator what is wrong. It does not tell them WHERE, and on a form of ten
 * controls that is a real cost: they have to read the sentence, translate it back into a field,
 * and find it. A keyboard or screen-reader user pays it twice, because after pressing a button at
 * the bottom of the form their focus is at the bottom of the form.
 *
 * The field is named HERE, beside the rule that decides it, and not in the screen. Anywhere else
 * would be a second copy of the same order of checks — and this file already carries the reason
 * why that is forbidden, a few lines up: "Two places spelling one rule agree by convention, which
 * is another way of saying they will eventually disagree."
 */
export type DirectCreateField = "partner" | "startDate" | "endDate" | "pax" | "saleCurrency";

export interface DirectCreateProblem {
  /** The authored sentence — byte-for-byte the one `validateDirectCreate` has always returned. */
  message: string;
  /** The control to send the operator to. Both halves come from ONE decision, so a screen that
   *  shows the sentence and focuses the field can never show one rule and point at another. */
  field: DirectCreateField;
}

/**
 * Friendly mirror of createDirectReservation's own checks.
 *
 * `canPickPartner` decides WHICH identity field is required, not whether one is. An author with
 * catalogue access must still choose a real partner — that rule is unchanged and deliberately
 * so: an Admin or Master typing a name when they could have linked the record would create the
 * un-numbered invoice case for no reason. An author without catalogue access must type a name.
 * Exactly one of the two is required in either mode; a booking with no company at all was never
 * allowed and still is not.
 *
 * Both modes point at the SAME control, because in either mode there is exactly one identity box
 * on the screen — a picker or a text field, never both (PCL-01).
 *
 * The parameter defaults to `true` so every pre-PCL-01 caller and test keeps its old meaning.
 */
export function directCreateProblem(d: DirectCreateDraft, canPickPartner = true): DirectCreateProblem | null {
  if (canPickPartner) {
    if (!d.partnerId) return { message: PARTNER_REQUIRED_FOR_DIRECT, field: "partner" };
  } else if (!String(d.partnerName ?? "").trim()) {
    return { message: DIRECT_COMPANY_NAME_REQUIRED, field: "partner" };
  }
  // One sentence, two possible boxes: send them to the half that is actually blank, and to the
  // start date when both are, because that is the one they have to fill in first.
  if (!d.startDate || !d.endDate) return { message: DATES_REQUIRED_FOR_DIRECT, field: !d.startDate ? "startDate" : "endDate" };
  // An inverted pair names the END date: the start is where the stay begins and is far more often
  // the one they meant, so the end is the one to correct. Same choice the hold row already makes.
  if (d.endDate < d.startDate) return { message: DATE_ORDER_FOR_DIRECT, field: "endDate" };
  if (!(Number.isFinite(d.pax) && Math.round(d.pax) >= 1)) return { message: PAX_REQUIRED_FOR_DIRECT, field: "pax" };
  if (d.saleCurrency !== "USD" && d.saleCurrency !== "EUR") return { message: SALE_CURRENCY_FOR_DIRECT, field: "saleCurrency" };
  return null;
}

/** The same answer, sentence only. DERIVED, never re-implemented: every value this returns is the
 *  value it has always returned, and it cannot drift from the field the screen focuses because
 *  there is only one set of rules left to drift from. Callers that only need the words — the
 *  server-side mirror in createDirectOutcome among them — keep using this. */
export function validateDirectCreate(d: DirectCreateDraft, canPickPartner = true): string | null {
  return directCreateProblem(d, canPickPartner)?.message ?? null;
}
