// Reservations cockpit — pure helpers for countdown + attention flags.
// Only data-backed signals are used (no fabricated supplier-confirmation status; that is a
// future feature). Flags drive the "Needs attention" filter and KPI.

import { optionReleaseStatus } from "./option";
import { holdDeadlineAlert, holdAlertFlags } from "./holdAlerts";
import { paxDisplay } from "./truth";

const dayUTC = (iso: string) => new Date(iso + "T00:00:00Z").getTime();
const DAY = 86400000;

export type CockpitRes = {
  status: string;            // reservation status
  startDate: string | null;
  endDate: string | null;
  optionReleaseDate: string | null;
  /** S3e-4: MIN release date over BINDING holds. undefined = holds not fetched (legacy
   *  caller) → stored-date clock only, exactly the pre-S3e-4 behaviour; null = holds were
   *  fetched and nothing binds a date. */
  derivedRelease?: string | null;
  invoiceTotal: number;      // 0 if no invoice
  paid: number;
  hasInvoice: boolean;
};

const LIVE = ["option", "confirmed", "in_operation"];

/** Whole days from today until the tour start (negative = already started). null if no date. */
export function countdown(startDate: string | null, today: string): number | null {
  if (!startDate) return null;
  return Math.floor((dayUTC(startDate) - dayUTC(today)) / DAY);
}

export function balanceDue(r: CockpitRes): number {
  return Math.max(0, (Number(r.invoiceTotal) || 0) - (Number(r.paid) || 0));
}

export type Flag = { level: "red" | "amber"; text: string };

/** Attention flags for one reservation, most urgent first.
 *  DRAFT (0074) is a setup state — no payment/release/invoice urgency ever applies to it.
 *  ONE draft-specific signal exists: the departure is imminent (or passed) while the draft is
 *  still unfinalized — forgotten drafts must not rot silently in the one screen whose job is
 *  "what needs attention". Finalizing (or discarding/cancelling) clears it. */
export function attentionFlags(r: CockpitRes, today: string): Flag[] {
  if (r.status === "draft") {
    const d = countdown(r.startDate, today);
    if (d != null && d < 0) return [{ level: "red", text: "unfinalized draft — dates passed" }];
    if (d != null && d < 7) return [{ level: d < 3 ? "red" : "amber", text: "draft — finalize before departure" }];
    return [];
  }
  const out: Flag[] = [];
  const d = countdown(r.startDate, today);
  const live = LIVE.includes(r.status);
  const bal = balanceDue(r);

  // departure imminent
  if (live && d != null && d >= 0 && d < 7) out.push({ level: "red", text: `departs in ${d}d` });

  // balance due as departure approaches
  if (live && bal > 0 && d != null && d < 30) {
    out.push({ level: d < 7 ? "red" : "amber", text: `balance ${Math.round(bal).toLocaleString("en-US")} due` });
  }

  // confirmed but no invoice raised yet
  if (r.status === "confirmed" && !r.hasInvoice && d != null && d < 21 && d >= 0) {
    out.push({ level: "amber", text: "no invoice raised" });
  }

  // still on option as departure approaches
  if (r.status === "option" && d != null && d >= 0 && d < 45) out.push({ level: "amber", text: "awaiting confirmation" });

  // option release deadline — S3e-4: clock + truth issues via the shared classifier. A
  // legacy caller that did not fetch holds (derivedRelease === undefined) keeps the plain
  // stored-date clock and gets NO truth flags — never a guess about holds it has not seen.
  if (r.derivedRelease === undefined) {
    const rel = optionReleaseStatus(r.status, r.optionReleaseDate, today);
    if (rel.state === "overdue") out.push({ level: "red", text: `⏰ release overdue ${Math.abs(rel.daysLeft ?? 0)}d` });
    else if (rel.state === "due_soon") out.push({ level: "amber", text: `⏰ release ${rel.daysLeft}d` });
  } else {
    out.push(...holdAlertFlags(holdDeadlineAlert(r.status, r.optionReleaseDate, r.derivedRelease, today, undefined, r.startDate)));
  }

  return out;
}

export function needsAttention(r: CockpitRes, today: string): boolean {
  return attentionFlags(r, today).length > 0;
}

/** True for a live reservation departing within `within` days. */
export function departingSoon(r: CockpitRes, today: string, within = 30): boolean {
  if (!LIVE.includes(r.status)) return false;
  const d = countdown(r.startDate, today);
  return d != null && d >= 0 && d < within;
}

/* ---- P2-CORE-1 (B3-FIX): reservations-list PAX cell ----------------------
   Truth fallback (actual → expected → selected tier → "—"), reusing the SAME
   paxDisplay helper as the detail card and voucher. The list must NEVER derive
   pax from the quotation snapshot tiers (AQA-019 — no silent first/max tier). */
export type CockpitPaxRow = {
  actual_pax: number | null; actual_foc: number | null;
  expected_pax: number | null; expected_foc: number | null;
  selected_tier_label: string | null;
};
export function cockpitPax(r: CockpitPaxRow): { label: string; known: boolean } {
  const d = paxDisplay({
    actualPax: r.actual_pax, actualFoc: r.actual_foc,
    expectedPax: r.expected_pax, expectedFoc: r.expected_foc,
    selectedTierLabel: r.selected_tier_label,
  });
  return { label: d.source === "none" ? "—" : d.label, known: d.source !== "none" };
}
