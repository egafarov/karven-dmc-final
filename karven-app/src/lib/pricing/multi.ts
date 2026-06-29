// Multi-country / multi-segment quote combiner — PURE, no DB. Tested in multi.test.ts.
//
// A 3-country tour is built as one SEGMENT per office/country. Each office computes its own
// segment with the single-segment engine (engine.ts) IN ITS OWN LOCAL COST CURRENCY, with its
// OWN markup, expressing the result in the QUOTE's single sale currency (set by the office that
// created the booking — USD or EUR — and not changeable by other offices). This layer just sums
// the per-pax segment sells across countries and sums the single supplements.
//
// Lesson from the real WG LMKIG11N example: blank pax tiers were silently summed as 0 in Excel,
// under-counting the total. Here, any segment missing a given pax tier is reported in `missing`
// so the gap is visible instead of silently dropping a country's price.

export type Cur = string;

const round2 = (x: number): number => Math.round((x + Number.EPSILON) * 100) / 100;
export const ceilCents = (x: number): number => Math.ceil((x - 1e-9) * 100) / 100;

/** One pax tier of a segment. `sell` = USD (management); `sellLocal` = sale-currency price
 *  (defaults to `sell` when the sale currency is USD). */
export interface SegmentTier { pax: number; label?: string; sell: number; sellLocal?: number }

/** A country/office segment result, already priced in the quote's sale currency by that office. */
export interface Segment {
  label: string;          // e.g. "Azerbaijan — AZ office"
  costCurrency: Cur;      // the office's local cost currency (reporting/info only)
  tiers: SegmentTier[];
  singleSupp: number;          // USD
  singleSuppLocal?: number;    // sale currency (defaults to singleSupp)
}

export interface CombinedTier {
  pax: number;
  totalUSD: number;     // Σ segment sell (USD), round2
  totalLocal: number;   // Σ segment sellLocal in the sale currency, rounded UP to the cent
  perSegment: { label: string; sell: number; sellLocal: number }[];
  missing: string[];    // segment labels that have NO tier for this pax (would undercount)
  complete: boolean;    // true when every segment contributed
}

export interface CombinedQuote {
  saleCurrency: Cur;
  tiers: CombinedTier[];
  singleSuppUSD: number;
  singleSuppLocal: number;
  segments: string[];
}

const localOf = (t: SegmentTier) => (t.sellLocal ?? t.sell);

/** Combine per-country segments into one quote. paxList defaults to the union of all segment
 *  tiers (descending). Each segment is summed at the matching pax; missing tiers are flagged. */
export function combineQuote(segments: Segment[], saleCurrency: Cur = "USD", paxList?: number[]): CombinedQuote {
  const pax = paxList ?? [...new Set(segments.flatMap((s) => s.tiers.map((t) => t.pax)))].sort((a, b) => b - a);
  const tiers: CombinedTier[] = pax.map((p) => {
    const perSegment: CombinedTier["perSegment"] = [];
    const missing: string[] = [];
    let usd = 0, local = 0;
    for (const s of segments) {
      const t = s.tiers.find((x) => x.pax === p);
      if (!t) { missing.push(s.label); continue; }
      perSegment.push({ label: s.label, sell: round2(t.sell), sellLocal: round2(localOf(t)) });
      usd += t.sell; local += localOf(t);
    }
    return { pax: p, totalUSD: round2(usd), totalLocal: ceilCents(local), perSegment, missing, complete: missing.length === 0 };
  });
  return {
    saleCurrency,
    tiers,
    singleSuppUSD: round2(segments.reduce((s, seg) => s + seg.singleSupp, 0)),
    singleSuppLocal: ceilCents(segments.reduce((s, seg) => s + (seg.singleSuppLocal ?? seg.singleSupp), 0)),
    segments: segments.map((s) => s.label),
  };
}
