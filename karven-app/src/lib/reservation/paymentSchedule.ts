// S1 / LEG-003/004 — ONE pure payment-schedule derivation (tested in paymentSchedule.test.ts).
// Derivation-on-read: nothing is persisted, no invoice/payment rows are ever created.
// Date-only UTC arithmetic (repo convention — module-local addDays like build.ts /
// museumcheck.ts): no timezone drift, no DST effects. Blank inputs yield UNRESOLVED
// entries with explicit reasons — a missing Return home date NEVER fabricates a due date,
// and a blank prepayment offset NEVER manufactures "arrival minus zero".
import { isValidPaymentTermCode, type PaymentTermCode } from "../partner/payment";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const isIsoDate = (s: string): boolean => {
  if (!ISO_DATE.test(s)) return false;
  const d = new Date(s + "T00:00:00Z");
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};

const addDays = (iso: string, n: number): string => {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

export type InstallmentAnchor = "arrival" | "return_home";
export type InstallmentTiming =
  | "days_before_arrival"   // due = arrival − N calendar days (N may be 0 only if explicitly stored as 0)
  | "before_arrival"        // rule without an exact date (blank offset)
  | "on_arrival"
  | "days_after_return_home";

export interface ScheduleInstallment {
  percentage: number;
  anchor: InstallmentAnchor;
  timing: InstallmentTiming;
  /** exact ISO due date when resolvable; null for rule-only or unresolved entries */
  dueDate: string | null;
  /** present exactly when this installment cannot be resolved */
  unresolvedReason?: "missing_return_home_date" | "missing_arrival_date";
  label: string;
}

export interface PaymentSchedule {
  /** every installment either has a due date or an explicit rule/unresolved reason */
  resolved: boolean;
  installments: ScheduleInstallment[];
  /** schedule-level failure (no term / invalid input) */
  unresolvedReason?: "no_payment_term" | "invalid_input";
}

export interface ScheduleInput {
  term: string | null | undefined;
  arrivalDate: string | null | undefined;      // reservation.start_date (local tour start)
  returnHomeDate: string | null | undefined;   // reservation.return_home_date (LEG-004)
  prepaymentDays: number | null | undefined;
  creditDays: number | null | undefined;
}

/** Derive the client payment schedule from SNAPSHOT fields (never live partner data). */
export function derivePaymentSchedule(input: ScheduleInput): PaymentSchedule {
  const term = input.term ?? null;
  if (term === null || term === "") return { resolved: false, installments: [], unresolvedReason: "no_payment_term" };
  if (!isValidPaymentTermCode(term)) return { resolved: false, installments: [], unresolvedReason: "invalid_input" };
  const arrival = input.arrivalDate && isIsoDate(input.arrivalDate) ? input.arrivalDate : null;
  if (input.arrivalDate && arrival === null) return { resolved: false, installments: [], unresolvedReason: "invalid_input" };
  const home = input.returnHomeDate && isIsoDate(input.returnHomeDate) ? input.returnHomeDate : null;
  if (input.returnHomeDate && home === null) return { resolved: false, installments: [], unresolvedReason: "invalid_input" };
  const prepay = input.prepaymentDays ?? null;
  const credit = input.creditDays ?? null;
  if (prepay !== null && (!Number.isInteger(prepay) || prepay < 0)) return { resolved: false, installments: [], unresolvedReason: "invalid_input" };

  const t = term as PaymentTermCode;
  const out: ScheduleInstallment[] = [];

  const firstShare = t === "split_50_50" ? 50 : 100;
  if (t === "full_prepayment" || t === "split_50_50") {
    if (prepay !== null) {
      out.push(arrival
        ? { percentage: firstShare, anchor: "arrival", timing: "days_before_arrival", dueDate: addDays(arrival, -prepay), label: `${firstShare}% — ${prepay} day(s) before arrival` }
        : { percentage: firstShare, anchor: "arrival", timing: "days_before_arrival", dueDate: null, unresolvedReason: "missing_arrival_date", label: `${firstShare}% — ${prepay} day(s) before arrival` });
    } else {
      // blank offset: the RULE is resolved, but no exact date is manufactured
      out.push({ percentage: firstShare, anchor: "arrival", timing: "before_arrival", dueDate: null, label: `${firstShare}% — before arrival` });
    }
  }
  if (t === "upon_arrival") {
    out.push(arrival
      ? { percentage: 100, anchor: "arrival", timing: "on_arrival", dueDate: arrival, label: "100% — on arrival, before services begin" }
      : { percentage: 100, anchor: "arrival", timing: "on_arrival", dueDate: null, unresolvedReason: "missing_arrival_date", label: "100% — on arrival, before services begin" });
  }
  if (t === "split_50_50") {
    out.push(home
      ? { percentage: 50, anchor: "return_home", timing: "days_after_return_home", dueDate: addDays(home, 7), label: "50% — 7 days after the return home date" }
      : { percentage: 50, anchor: "return_home", timing: "days_after_return_home", dueDate: null, unresolvedReason: "missing_return_home_date", label: "50% — 7 days after the return home date" });
  }
  if (t === "credit") {
    if (credit === null || !Number.isInteger(credit) || credit <= 0) return { resolved: false, installments: [], unresolvedReason: "invalid_input" };
    out.push(home
      ? { percentage: 100, anchor: "return_home", timing: "days_after_return_home", dueDate: addDays(home, credit), label: `100% — ${credit} day(s) after the return home date` }
      : { percentage: 100, anchor: "return_home", timing: "days_after_return_home", dueDate: null, unresolvedReason: "missing_return_home_date", label: `100% — ${credit} day(s) after the return home date` });
  }

  return { resolved: out.every((i) => i.unresolvedReason === undefined), installments: out };
}
