// Direct Reservations PR-3 — client-safe DOCUMENT projection of service lines. PURE, no DB.
// Documents may show WHAT is booked (service name, category label, date) — NEVER sale amounts,
// never cost/net, never supplier identity, never internal ids. Tested in docServices.test.ts.
import { categoryLabel } from "./directUi";

export interface DocServiceLine { name: string; category: string; service_date: string | null; status: string }
export interface DocServiceItem { name: string; date: string | null; category: string }

/** Active lines only, ordered by service date (dated first, ascending; undated last).
 *  Within the same date — and for undated lines — the OPERATOR'S entry order is preserved
 *  (Array.prototype.sort is stable): on MICE programmes the entry sequence is the only
 *  ordering signal for undated services, so it must survive into the documents. */
export function docServiceList(lines: DocServiceLine[]): DocServiceItem[] {
  return (lines ?? [])
    .filter((l) => l && l.status === "active")
    .map((l) => ({ name: l.name, date: l.service_date ?? null, category: categoryLabel(l.category) }))
    .sort((a, b) => {
      if (a.date && b.date) return a.date < b.date ? -1 : a.date > b.date ? 1 : 0;
      if (a.date) return -1;
      if (b.date) return 1;
      return 0;
    });
}
