// Tour Library — pure aggregation over saved quotations.
// A "tour" is a reusable program that may be prepared/sent to several partners. Its identity
// spans partners via the program_template it was built from; standalone quotations group by
// their recalculation root. This module only DERIVES the library from real quotation data —
// it never invents fields. The page extracts the normalized rows from snapshots.

export type NormQuote = {
  id: string;
  /** tour identity: "tpl:<templateId>" if built from a template, else "q:<rootQuotationId>" */
  root: string;
  /** preferred display name for the tour (template name if known, else quotation title) */
  tourName: string;
  title: string;
  status: string;            // quotation status (draft/sent/follow_up/revised/won/lost/expired)
  partner: string | null;    // partner display name
  sourceMarket: string | null;
  version: number;
  countries: string[];
  halal: boolean;
  nights: number;
  meal: string;              // BB/HB/FB or "" if mixed/none
  fromPp: number | null;     // cheapest selling price per pax (USD)
  hasOpt: boolean;
  savedAt: string | null;    // ISO of the calc snapshot
  createdAt: string;         // ISO
  createdBy: string | null;
};

export type Send = { date: string; partner: string | null; version: number; status: string; by: string | null };

export type TourRow = {
  key: string;
  name: string;
  countries: string[];
  halal: boolean;
  nights: number;
  meal: string;
  fromPp: number | null;
  status: string;            // overall: Won | Sent | Lost | Draft
  freshness: "cur" | "old";
  sourceMarkets: string[];
  sendCount: number;
  partnerCount: number;
  versionCount: number;
  hasOpt: boolean;
  updatedAt: string;         // ISO of the most recent activity in the group
  tags: string[];
  sends: Send[];             // newest first
};

const DAY = 86400000;

/** Rates older than `days` (default 30) are considered stale → needs recalc. */
export function freshnessOf(savedAt: string | null, now: Date, days = 30): "cur" | "old" {
  if (!savedAt) return "old";
  const t = Date.parse(savedAt);
  if (Number.isNaN(t)) return "old";
  return now.getTime() - t > days * DAY ? "old" : "cur";
}

/** Overall library status from the group's quotation statuses (Won wins, then Sent, then Lost). */
export function overallStatus(statuses: string[]): "Won" | "Sent" | "Lost" | "Draft" {
  if (statuses.includes("won")) return "Won";
  if (statuses.some((s) => s === "sent" || s === "follow_up" || s === "revised")) return "Sent";
  if (statuses.includes("lost")) return "Lost";
  return "Draft";
}

function tagsFor(countries: string[], halal: boolean, nights: number, hasOpt: boolean): string[] {
  const t: string[] = [];
  if (countries.length >= 2) t.push("Multi-country");
  if (nights > 0 && nights <= 4) t.push("Short");
  if (halal) t.push("Halal");
  if (hasOpt) t.push("Optionals");
  return t;
}

/** Group normalized quotations into tour rows. */
export function buildTours(quotes: NormQuote[], now: Date = new Date()): TourRow[] {
  const groups = new Map<string, NormQuote[]>();
  for (const q of quotes) {
    const arr = groups.get(q.root) ?? [];
    arr.push(q);
    groups.set(q.root, arr);
  }
  const rows: TourRow[] = [];
  for (const [key, arr] of groups) {
    // newest first by createdAt
    const sorted = [...arr].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    const latest = sorted[0];
    const sends: Send[] = sorted.map((q) => ({ date: q.createdAt, partner: q.partner, version: q.version, status: q.status, by: q.createdBy }));
    const partners = new Set(sorted.map((q) => q.partner).filter((p): p is string => !!p));
    const markets = [...new Set(sorted.map((q) => q.sourceMarket).filter((m): m is string => !!m))];
    const fromVals = sorted.map((q) => q.fromPp).filter((v): v is number => v != null && Number.isFinite(v));
    const newestSaved = sorted.map((q) => q.savedAt).filter((s): s is string => !!s)
      .sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? null;
    const countries = latest.countries ?? [];
    const halal = sorted.some((q) => q.halal);
    const hasOpt = sorted.some((q) => q.hasOpt);
    const versionCount = new Set(sorted.map((q) => q.version)).size;
    rows.push({
      key,
      name: latest.tourName || latest.title || "Untitled tour",
      countries,
      halal,
      nights: latest.nights,
      meal: latest.meal,
      fromPp: fromVals.length ? Math.min(...fromVals) : null,
      status: overallStatus(sorted.map((q) => q.status)),
      freshness: freshnessOf(newestSaved, now),
      sourceMarkets: markets,
      sendCount: sorted.length,
      partnerCount: partners.size,
      versionCount,
      hasOpt,
      updatedAt: latest.createdAt,
      tags: tagsFor(countries, halal, latest.nights, hasOpt),
      sends,
    });
  }
  return rows.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
}

export type TourFilters = {
  q?: string;
  countries?: string[];
  exact?: boolean;
  nightsMin?: number | null;
  nightsMax?: number | null;
  halal?: boolean;
  freshness?: "cur" | "old" | "";
  partner?: string;
  status?: string;          // Won/Sent/Lost/Draft or ""
  opt?: "1" | "0" | "";
  market?: string;          // source market or ""
  meal?: string;            // BB/HB/FB or ""
};

export function filterTours(rows: TourRow[], f: TourFilters): TourRow[] {
  const q = (f.q ?? "").trim().toLowerCase();
  const selC = f.countries ?? [];
  const pa = (f.partner ?? "").trim().toLowerCase();
  return rows.filter((t) => {
    if (q && !(t.name.toLowerCase().includes(q) || t.tags.join(" ").toLowerCase().includes(q) || t.countries.join(" ").toLowerCase().includes(q))) return false;
    if (selC.length) {
      if (!selC.every((c) => t.countries.includes(c))) return false;
      if (f.exact && t.countries.length !== selC.length) return false;
    }
    if (f.nightsMin != null && t.nights < f.nightsMin) return false;
    if (f.nightsMax != null && t.nights > f.nightsMax) return false;
    if (f.halal && !t.halal) return false;
    if (f.freshness && t.freshness !== f.freshness) return false;
    if (pa && !t.sends.some((s) => (s.partner ?? "").toLowerCase().includes(pa))) return false;
    if (f.status && t.status !== f.status) return false;
    if (f.opt === "1" && !t.hasOpt) return false;
    if (f.opt === "0" && t.hasOpt) return false;
    if (f.market && !t.sourceMarkets.includes(f.market)) return false;
    if (f.meal && t.meal !== f.meal) return false;
    return true;
  });
}
