// Reservation Card operational header — PURE derivation helpers, no DB.
// Tested in header.test.ts.
//
// Security rule (P0-2, owner decision D-A): the header shows operational + AR-side
// data only. NOTHING in this module computes or returns profit, supplier cost
// totals, margin, commission, consolidated P&L or AP settlement values.

export type FxTable = Record<string, number>;

/** Free-text header fields (route, flights) are trimmed and length-capped. */
export const HEADER_TEXT_MAX = 160;
export const capText = (v: unknown, max = HEADER_TEXT_MAX): string =>
  String(v ?? "").trim().slice(0, max);

/* ---- route ------------------------------------------------------------- */

/** Route string: prefer the manual override (snapshot.route); otherwise derive
 *  from programme day titles like "Day 2 — Gabala" / "Baku old town" by stripping
 *  the "Day N" prefix and joining distinct consecutive remainders with " → ". */
export function routeFromProgram(program: unknown, override?: string | null): string {
  const o = capText(override);
  if (o) return o;
  if (!Array.isArray(program)) return "";
  const parts: string[] = [];
  for (const d of program) {
    const t = capText((d as { title?: unknown } | null)?.title, 120);
    if (!t) continue;
    const rest = t.replace(/^day\s*\d+\s*[—–\-:·.]*\s*/i, "").trim();
    if (!rest) continue; // bare "Day 3" carries no place info
    if (parts[parts.length - 1]?.toLowerCase() === rest.toLowerCase()) continue;
    parts.push(rest);
  }
  return parts.join(" → ");
}

/** E3 — stays-city fallback (spec P1_E1 §B). PURE, no DB: the caller supplies a
 *  hotelId→city map from the catalogue. Used ONLY when both the manual override
 *  and routeFromProgram are empty (bare "Day N" programmes). Rules (frozen):
 *  stay order = chronology; manual stays / missing catalogue city are SKIPPED
 *  (hotel names never leak into the route); consecutive same-city stays dedupe
 *  case-insensitively; NON-consecutive returns are preserved (Baku → Gabala →
 *  Baku is a real route); joiner " → "; capped with the existing capText(160);
 *  no valid cities ⇒ "" (screen keeps its usual dash). View-only value — never
 *  persisted, no snapshot/schema involvement. */
export function routeFromStays(stays: { hotelId?: string | null }[] | undefined | null, cityById: Record<string, string>): string {
  if (!Array.isArray(stays)) return "";
  const parts: string[] = [];
  for (const s of stays) {
    const id = typeof s?.hotelId === "string" ? s.hotelId.trim() : "";
    if (!id) continue; // manual/off-catalogue stay — no city source, skip
    const city = capText(cityById[id], 120);
    if (!city) continue; // catalogue hotel without a city — skip
    if (parts[parts.length - 1]?.toLowerCase() === city.toLowerCase()) continue; // consecutive dedupe
    parts.push(city);
  }
  return capText(parts.join(" → "));
}

/* ---- pax --------------------------------------------------------------- */

export interface PaxSummary { pax: number | null; foc: number; travelers: number; label: string }

/** PAX from the snapshot's largest results tier (same convention as quotedRevenueUSD);
 *  FOC = tour leaders in the snapshot; travelers = names entered so far. */
export function paxSummary(snapshot: unknown, travelersCount: number): PaxSummary {
  const s = (snapshot ?? {}) as { results?: { pax?: unknown }[]; leaders?: unknown[] };
  const paxes = Array.isArray(s.results)
    ? s.results.map((r) => Number((r as { pax?: unknown })?.pax) || 0).filter((n) => n > 0)
    : [];
  const pax = paxes.length ? Math.max(...paxes) : null;
  const foc = Array.isArray(s.leaders) ? s.leaders.length : 0;
  const travelers = Math.max(0, Math.floor(travelersCount) || 0);
  const base = pax != null ? `${pax}${foc > 0 ? `+${foc} FOC` : ""}` : travelers > 0 ? String(travelers) : "—";
  const label = pax != null && travelers > 0 ? `${base} · names ${travelers}/${pax}` : base;
  return { pax, foc, travelers, label };
}

/* ---- service confirmation ---------------------------------------------- */

export interface ServiceConfirm { confirmed: number; total: number; label: string }

/** Confirmed vs total non-cancelled supplier cost lines ("5/6 confirmed"). */
export function serviceConfirmSummary(costs: { status?: string | null }[]): ServiceConfirm {
  const active = (costs ?? []).filter((c) => c?.status !== "cancelled");
  const confirmed = active.filter((c) => c?.status === "confirmed").length;
  const total = active.length;
  return { confirmed, total, label: total > 0 ? `${confirmed}/${total} confirmed` : "—" };
}

/* ---- archive countdown -------------------------------------------------- */

const dayUTC = (iso: string) => new Date(iso + "T00:00:00Z").getTime();
const DAY = 86400000;
export const ARCHIVE_AFTER_DAYS = 14; // completed reservations auto-archive 14 days after tour end

export interface ArchiveInfo { state: "archived" | "scheduled" | "none"; date: string | null; daysLeft: number | null; label: string }

/** Archive timing: archived → label; completed → countdown to end+14; otherwise none. */
export function archiveCountdown(status: string, endDate: string | null, today: string): ArchiveInfo {
  if (status === "archived") return { state: "archived", date: null, daysLeft: null, label: "Archived" };
  if (status !== "completed" || !endDate) return { state: "none", date: null, daysLeft: null, label: "—" };
  const d = new Date(endDate + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + ARCHIVE_AFTER_DAYS);
  const date = d.toISOString().slice(0, 10);
  const daysLeft = Math.floor((dayUTC(date) - dayUTC(today)) / DAY);
  return {
    state: "scheduled", date, daysLeft,
    label: daysLeft > 0 ? `auto-archives in ${daysLeft}d (${date})` : "archiving due",
  };
}

/* ---- payment status (AR side only) -------------------------------------- */

export interface PaymentStatus { state: "none" | "unpaid" | "partial" | "paid"; due: number; label: string }

/** Client-payment status vs the invoice total (both already in USD). AR side only —
 *  never supplier/AP figures. Overpayment clamps the due amount to 0 ("paid"). */
export function paymentStatus(invoiceTotalUSD: number, clientPaidUSD: number, hasInvoice: boolean): PaymentStatus {
  if (!hasInvoice) return { state: "none", due: 0, label: "No invoice" };
  const total = Number(invoiceTotalUSD) || 0;
  const paid = Number(clientPaidUSD) || 0;
  const due = Math.max(0, Math.round((total - paid) * 100) / 100);
  if (due <= 0) return { state: "paid", due: 0, label: "Paid" };
  if (paid > 0) return { state: "partial", due, label: `Partial — USD ${Math.round(due).toLocaleString("en-US")} due` };
  return { state: "unpaid", due, label: `Unpaid — USD ${Math.round(due).toLocaleString("en-US")} due` };
}

/* ---- countdown / tour phase --------------------------------------------- */

/** Human phase label: "departs in Nd" / "day X of tour" / "ended Nd ago". */
export function tourPhaseLabel(startDate: string | null, endDate: string | null, today: string): string {
  if (!startDate) return "";
  const toStart = Math.floor((dayUTC(startDate) - dayUTC(today)) / DAY);
  if (toStart > 0) return `departs in ${toStart}d`;
  if (endDate) {
    const toEnd = Math.floor((dayUTC(endDate) - dayUTC(today)) / DAY);
    if (toEnd >= 0) return `day ${1 - toStart} of tour`;
    return `ended ${-toEnd}d ago`;
  }
  return toStart === 0 ? "departs today" : "";
}

/* ---- snapshot merge (used by the server action; pure so it is testable) --- */

export interface HeaderFieldsPatch { route?: string | null; flightsArrival?: string | null; flightsDeparture?: string | null }

/** Merge ONLY route/flights into an existing snapshot object. Never replaces the
 *  snapshot wholesale: all existing keys (fx, results, program, stays, tiers,
 *  leaders, lines, overrides, …) are preserved untouched. Empty strings clear
 *  the field. Values are trimmed + length-capped. */
export function mergeHeaderIntoSnapshot(snapshot: unknown, patch: HeaderFieldsPatch): Record<string, unknown> {
  const base = (snapshot && typeof snapshot === "object" && !Array.isArray(snapshot))
    ? { ...(snapshot as Record<string, unknown>) }
    : {};
  if (patch.route !== undefined) {
    const v = capText(patch.route);
    if (v) base.route = v; else delete base.route;
  }
  if (patch.flightsArrival !== undefined || patch.flightsDeparture !== undefined) {
    const prev = (base.flights && typeof base.flights === "object" && !Array.isArray(base.flights))
      ? { ...(base.flights as Record<string, unknown>) }
      : {};
    if (patch.flightsArrival !== undefined) {
      const v = capText(patch.flightsArrival);
      if (v) prev.arrival = v; else delete prev.arrival;
    }
    if (patch.flightsDeparture !== undefined) {
      const v = capText(patch.flightsDeparture);
      if (v) prev.departure = v; else delete prev.departure;
    }
    if (Object.keys(prev).length) base.flights = prev; else delete base.flights;
  }
  return base;
}

/** Read the stored header fields back out of a snapshot (tolerant). */
export function headerFieldsFromSnapshot(snapshot: unknown): { route: string; arrival: string; departure: string } {
  const s = (snapshot ?? {}) as { route?: unknown; flights?: { arrival?: unknown; departure?: unknown } | null };
  const f = (s.flights && typeof s.flights === "object" ? s.flights : {}) as { arrival?: unknown; departure?: unknown };
  return { route: capText(s.route), arrival: capText(f.arrival), departure: capText(f.departure) };
}
