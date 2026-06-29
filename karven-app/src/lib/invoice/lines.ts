// Invoice line helpers — PURE, no DB. Tested in lines.test.ts.

export interface InvoiceLine {
  description: string;
  qty: number;
  unitPrice: number;
}

const round2 = (x: number) => Math.round((x + Number.EPSILON) * 100) / 100;

export const lineAmount = (l: InvoiceLine): number => round2((Number(l.qty) || 0) * (Number(l.unitPrice) || 0));
export const invoiceTotal = (lines: InvoiceLine[]): number =>
  round2((lines ?? []).reduce((s, l) => s + lineAmount(l), 0));

/** The partner-facing sale currency frozen in the snapshot (USD or EUR; defaults USD). */
export function invoiceCurrencyFromSnapshot(snapshot: unknown): "USD" | "EUR" {
  return (snapshot as { saleCurrency?: string } | null)?.saleCurrency === "EUR" ? "EUR" : "USD";
}

/** A sensible default the user edits before sending: the largest pax tier as a per-person line.
 *  Priced in the snapshot's sale currency — USD uses `sell`, EUR uses `sellLocal`. */
export function buildDefaultInvoiceLines(snapshot: unknown, title = "Tour package"): InvoiceLine[] {
  const results = (snapshot as { results?: { pax: number; sell: number; sellLocal?: number }[] } | null)?.results;
  if (!results?.length) return [{ description: title, qty: 1, unitPrice: 0 }];
  const top = results.reduce((a, b) => (b.pax > a.pax ? b : a));
  const eur = invoiceCurrencyFromSnapshot(snapshot) === "EUR";
  const price = eur ? (top.sellLocal ?? top.sell) : top.sell;
  return [{ description: `${title} — per person (from ${top.pax} pax, double/twin)`, qty: top.pax, unitPrice: round2(price) }];
}

/** Invoice number INV-YYMMDD-XXXX (injectable now/rand for tests). */
export function makeInvoiceNumber(now = new Date(), rand = Math.random): string {
  const yy = String(now.getUTCFullYear()).slice(2);
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(now.getUTCDate()).padStart(2, "0");
  const tail = Math.floor(rand() * 0xffff).toString(16).toUpperCase().padStart(4, "0");
  return `INV-${yy}${mm}${dd}-${tail}`;
}
