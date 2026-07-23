// Quotation & reservation status rules — PURE, no DB. The single source of truth for
// what transitions are allowed and how a quotation converts to a reservation.
// Confirmed business rules:
//  - A quotation is NOT a reservation; converting it sets the quotation to WON and
//    creates a reservation in 'option' (Option / Waiting Confirmation).
//  - Completed reservations auto-archive 14 days after the tour end date.

export const QUOTATION_STATUSES = [
  "draft", "sent", "follow_up", "revised", "won", "lost", "expired",
] as const;
export type QuotationStatus = (typeof QUOTATION_STATUSES)[number];

export const RESERVATION_STATUSES = [
  "draft", "option", "confirmed", "in_operation", "completed", "cancelled", "archived",
] as const;
export type ReservationStatus = (typeof RESERVATION_STATUSES)[number];

export const QUOTATION_LABEL: Record<QuotationStatus, string> = {
  draft: "Draft", sent: "Sent", follow_up: "Follow-up Needed", revised: "Revised",
  won: "Won", lost: "Lost", expired: "Expired",
};
export const RESERVATION_LABEL: Record<ReservationStatus, string> = {
  draft: "Draft setup", option: "Option / Waiting Confirmation", confirmed: "Confirmed",
  in_operation: "In Operation", completed: "Completed", cancelled: "Cancelled", archived: "Archived",
};

// allowed manual transitions (won is reached only via convert, not manual)
const Q_NEXT: Record<QuotationStatus, QuotationStatus[]> = {
  draft: ["sent", "revised", "lost", "expired"],
  sent: ["follow_up", "revised", "lost", "expired"],
  follow_up: ["sent", "revised", "lost", "expired"],
  revised: ["sent", "follow_up", "lost", "expired"],
  expired: ["revised", "lost"],
  won: [],   // terminal
  lost: [],  // terminal
};
const R_NEXT: Record<ReservationStatus, ReservationStatus[]> = {
  // 'draft' = DIRECT reservation setup state (quote conversion never produces it).
  // The ONLY machine transition out is cancel; finalizing draft → option goes through the
  // dedicated validated action (finalizeDirectReservation), never a bare status button.
  draft: ["cancelled"],
  option: ["confirmed", "cancelled"],
  confirmed: ["in_operation", "cancelled"],
  in_operation: ["completed", "cancelled"],
  completed: ["archived"],
  cancelled: [],  // terminal — but keeps full financial history (never deleted)
  archived: [],   // terminal
};

export const isValidQuotationTransition = (from: QuotationStatus, to: QuotationStatus) =>
  Q_NEXT[from].includes(to);
export const isValidReservationTransition = (from: ReservationStatus, to: ReservationStatus) =>
  R_NEXT[from].includes(to);

export const nextQuotationStatuses = (from: QuotationStatus) => [...Q_NEXT[from]];
export const nextReservationStatuses = (from: ReservationStatus) => [...R_NEXT[from]];

/** A quotation can convert to a reservation unless it's already terminal (won/lost). */
export const canConvert = (status: QuotationStatus): boolean =>
  status !== "won" && status !== "lost";

export interface ConvertResult {
  quotationStatus: QuotationStatus;     // becomes 'won'
  reservationStatus: ReservationStatus; // starts at 'option'
}
export function convertQuotation(status: QuotationStatus): ConvertResult {
  if (!canConvert(status)) throw new Error(`cannot convert a '${status}' quotation`);
  return { quotationStatus: "won", reservationStatus: "option" };
}

const addDaysUTC = (iso: string, days: number) => {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.getTime();
};
const dayUTC = (iso: string) => new Date((iso.length <= 10 ? iso + "T00:00:00Z" : iso)).getTime();

/** Completed reservations auto-archive 14 days after the tour END date. */
export function shouldArchive(status: ReservationStatus, endDate: string, today: string): boolean {
  return status === "completed" && dayUTC(today) >= addDaysUTC(endDate, 14);
}

/** Reservation code generator (deterministic-ish for the test DB). e.g. R-260627-7F3A */
export function makeReservationCode(now = new Date(), rand = Math.random): string {
  const yy = String(now.getUTCFullYear()).slice(2);
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(now.getUTCDate()).padStart(2, "0");
  const tail = Math.floor(rand() * 0xffff).toString(16).toUpperCase().padStart(4, "0");
  return `R-${yy}${mm}${dd}-${tail}`;
}
