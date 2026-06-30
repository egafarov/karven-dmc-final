// Reservations cockpit — pure helpers for countdown + attention flags.
// Only data-backed signals are used (no fabricated supplier-confirmation status; that is a
// future feature). Flags drive the "Needs attention" filter and KPI.

import { optionReleaseStatus } from "./option";

const dayUTC = (iso: string) => new Date(iso + "T00:00:00Z").getTime();
const DAY = 86400000;

export type CockpitRes = {
  status: string;            // reservation status
  startDate: string | null;
  endDate: string | null;
  optionReleaseDate: string | null;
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

/** Attention flags for one reservation, most urgent first. */
export function attentionFlags(r: CockpitRes, today: string): Flag[] {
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

  // option release deadline
  const rel = optionReleaseStatus(r.status, r.optionReleaseDate, today);
  if (rel.state === "overdue") out.push({ level: "red", text: `⏰ release overdue ${Math.abs(rel.daysLeft ?? 0)}d` });
  else if (rel.state === "due_soon") out.push({ level: "amber", text: `⏰ release ${rel.daysLeft}d` });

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
