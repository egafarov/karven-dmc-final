// P1-C — Quotation header/meta fields (tour code, order type, airports, flights).
// PURE helpers, no DB. Tested in headerMeta.test.ts.
//
// These are OPERATIONAL, client-safe strings: they print on the Sales Itinerary
// and ride the snapshot into the reservation. This module never touches or
// exposes any cost/net/margin/profit/P&L/AP/commission data.
//
// Storage (additive, backward-compatible — old quotes simply lack the keys):
//   snapshot.tourCode, snapshot.orderType, snapshot.arrivalAirport,
//   snapshot.departureAirport, snapshot.flights = { arrival, departure }
// `flights` deliberately uses the exact shape the P0-2 reservation header reads
// (lib/reservation/header.ts headerFieldsFromSnapshot), so the normal snapshot
// copy at conversion pre-fills the header with no extra code path.

export const ORDER_TYPES = [
  "Cultural Tour", "MICE", "Incentive", "Corporate", "FIT / Private", "Series", "On request", "Custom",
] as const;
export type OrderType = (typeof ORDER_TYPES)[number];

export const META_TEXT_MAX = 160; // same cap discipline as the P0-2 header fields

const cap = (v: unknown, max = META_TEXT_MAX): string => String(v ?? "").trim().slice(0, max);

/** Airports normalize to uppercase (owner decision Q1): "gyd" → "GYD". */
export const normalizeAirport = (v: unknown): string => cap(v, 40).toUpperCase();

/** Invalid/unknown order type coerces to "" (unset). */
export const coerceOrderType = (v: unknown): string =>
  (ORDER_TYPES as readonly string[]).includes(String(v ?? "").trim()) ? String(v).trim() : "";

export interface QuoteHeaderMeta {
  tourCode: string;
  orderType: string;         // "" or one of ORDER_TYPES
  arrivalAirport: string;    // uppercased
  departureAirport: string;  // uppercased
  flightArrival: string;
  flightDeparture: string;
}

export const EMPTY_META: QuoteHeaderMeta = {
  tourCode: "", orderType: "", arrivalAirport: "", departureAirport: "", flightArrival: "", flightDeparture: "",
};

/** Tolerant reader from a raw snapshot (junk-safe; missing → empty defaults). */
export function headerMetaFromSnapshot(raw: unknown): QuoteHeaderMeta {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ...EMPTY_META };
  const o = raw as Record<string, unknown>;
  const f = (o.flights && typeof o.flights === "object" && !Array.isArray(o.flights) ? o.flights : {}) as Record<string, unknown>;
  return {
    tourCode: cap(o.tourCode),
    orderType: coerceOrderType(o.orderType),
    arrivalAirport: normalizeAirport(o.arrivalAirport),
    departureAirport: normalizeAirport(o.departureAirport),
    flightArrival: cap(f.arrival),
    flightDeparture: cap(f.departure),
  };
}

/** Snapshot keys for the meta (spread into the snapshot object on save).
 *  Empty fields are OMITTED (absent keys = old-quote behavior); an existing
 *  `flights` object is never emitted empty. Never touches other snapshot keys —
 *  the caller spreads this into the full snapshot it builds. */
export function headerMetaToSnapshotFields(meta: QuoteHeaderMeta): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const tourCode = cap(meta.tourCode);
  const orderType = coerceOrderType(meta.orderType);
  const arrivalAirport = normalizeAirport(meta.arrivalAirport);
  const departureAirport = normalizeAirport(meta.departureAirport);
  const arr = cap(meta.flightArrival);
  const dep = cap(meta.flightDeparture);
  if (tourCode) out.tourCode = tourCode;
  if (orderType) out.orderType = orderType;
  if (arrivalAirport) out.arrivalAirport = arrivalAirport;
  if (departureAirport) out.departureAirport = departureAirport;
  if (arr || dep) out.flights = { ...(arr ? { arrival: arr } : {}), ...(dep ? { departure: dep } : {}) };
  return out;
}

/** Meta rows for the Sales Itinerary — label/value pairs, non-empty only.
 *  Values are plain operational strings (client-safe by construction). */
export function metaRowsForDocument(meta: QuoteHeaderMeta): { label: string; value: string }[] {
  const rows: { label: string; value: string }[] = [];
  if (meta.tourCode) rows.push({ label: "Tour code", value: meta.tourCode });
  if (meta.orderType) rows.push({ label: "Order type", value: meta.orderType });
  const air = [meta.arrivalAirport && `in ${meta.arrivalAirport}`, meta.departureAirport && `out ${meta.departureAirport}`].filter(Boolean).join(" · ");
  if (air) rows.push({ label: "Airports", value: air });
  if (meta.flightArrival) rows.push({ label: "Arrival flight", value: meta.flightArrival });
  if (meta.flightDeparture) rows.push({ label: "Departure flight", value: meta.flightDeparture });
  return rows;
}
