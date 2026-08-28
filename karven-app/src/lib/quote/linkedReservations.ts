// QUOTEMULTIRES-UI-01 — the reservations linked to a quotation, GROUPED, never overwritten.
//
// THE DEFECT THIS REPLACES. The quotation pipeline built its read model like this:
//
//     new Map(reservations.filter(r => r.quotation_id).map(r => [r.quotation_id, r.code]))
//
// A Map holds ONE value per key. Two reservations pointing at the same quotation meant the
// second silently replaced the first, and the screen showed one of them with no sign that the
// other existed. Which one survived was decided by row order, and the query carried no
// `.order()` at all — so it was not even a stable loss.
//
// Today a unique index (`reservation_one_per_quotation`) keeps that state out of the database,
// so the bug is latent rather than live. The multi-reservation model removes that index. This
// module makes the read model cardinality-correct BEFORE the database can produce the state,
// which is the only order in which the screen never has a wrong day.
//
// PURE, no DB, no React — so the grouping and the ordering are executed by tests rather than
// read out of a server component that no test can import.

/** One reservation linked to a quotation, as the pipeline screen needs it. */
export type LinkedReservation = {
  /** `reservation.id`. A React key and the final tie-breaker. Never displayed. */
  id: string;
  /** `reservation.code` — the human identifier. NOT NULL in the schema (migration 0009). */
  code: string;
  /** `reservation.status`. CARRIED, never filtered on: a cancelled reservation is still
   *  part of the quotation's history and must stay visible. */
  status: string;
  /** `reservation.created_at`. The primary sort key. */
  created_at: string;
};

/** The raw PostgREST row. Every field is `unknown` because the client is untyped here. */
export type LinkedReservationRow = {
  id?: unknown;
  quotation_id?: unknown;
  code?: unknown;
  status?: unknown;
  created_at?: unknown;
};

/** Shown instead of an empty code. A linked reservation is never hidden for want of a label,
 *  and `null`/`undefined`/a raw UUID is never put on the screen. */
export const LINKED_RESERVATION_NO_CODE = "Reservation";

/** `null`/`undefined` become "", never the strings "null"/"undefined". */
const text = (value: unknown): string => (value === null || value === undefined ? "" : String(value));

/** Milliseconds, or -Infinity for anything unparseable — which sorts such a row LAST rather
 *  than letting it jump to the top of the list. */
const instant = (iso: string): number => {
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? Number.NEGATIVE_INFINITY : ms;
};

/**
 * The display order, and it is TOTAL — no two distinct reservations ever compare equal, so the
 * result cannot depend on the order the rows arrived in or on the sort being stable.
 *
 *   1. newest `created_at` first;
 *   2. then the raw timestamp string, so two spellings of one instant still order;
 *   3. then `code` A->Z;
 *   4. then `id` A->Z — the last resort, unique because it is the primary key.
 */
export function compareLinkedReservations(a: LinkedReservation, b: LinkedReservation): number {
  const ia = instant(a.created_at);
  const ib = instant(b.created_at);
  if (ia !== ib) return ia < ib ? 1 : -1;
  if (a.created_at !== b.created_at) return a.created_at < b.created_at ? 1 : -1;
  if (a.code !== b.code) return a.code < b.code ? -1 : 1;
  if (a.id !== b.id) return a.id < b.id ? -1 : 1;
  return 0;
}

/**
 * Group reservations by the quotation they came from. EVERY row survives: rows are appended to
 * their quotation's own list, never assigned over one another, and each quotation gets a fresh
 * array so no two quotations can ever share one.
 *
 * A row with no `quotation_id` is a DIRECT reservation — it belongs to no quotation and is not
 * part of this read model. Nothing else is dropped: no status is filtered, cancelled included.
 */
export function groupLinkedReservations(
  rows: readonly LinkedReservationRow[] | null | undefined,
): Map<string, LinkedReservation[]> {
  const grouped = new Map<string, LinkedReservation[]>();
  for (const row of rows ?? []) {
    const quotationId = text(row?.quotation_id);
    if (!quotationId) continue;
    const linked: LinkedReservation = {
      id: text(row?.id),
      code: text(row?.code),
      status: text(row?.status),
      created_at: text(row?.created_at),
    };
    const existing = grouped.get(quotationId);
    if (existing) existing.push(linked);
    else grouped.set(quotationId, [linked]);
  }
  for (const bucket of grouped.values()) bucket.sort(compareLinkedReservations);
  return grouped;
}

/** A quotation's linked reservations — an EMPTY LIST when it has none, never null/undefined,
 *  so the screen's "no reservation yet" branch is a length check and not a nullness check. */
export function linkedReservationsFor(
  grouped: ReadonlyMap<string, LinkedReservation[]>,
  quotationId: string,
): LinkedReservation[] {
  return grouped.get(quotationId) ?? [];
}

/** What the screen prints for one linked reservation. */
export const linkedReservationLabel = (linked: LinkedReservation): string =>
  linked.code.trim() || LINKED_RESERVATION_NO_CODE;

// ── QUOTEMULTIRES-UI-02 ──────────────────────────────────────────────────────────────────────
// The code stopped being decoration and became a way IN to the reservation. Both of the rules
// that needs live here, pure, so a test executes them instead of reading them off a screen.

/**
 * The reservation's own screen, or `null` when the row carries no id.
 *
 * `null` matters. `id` is the primary key and is never absent in a row the query returned, but
 * this type is built from untyped PostgREST values, and the failure mode of assuming otherwise is
 * a link to `/reservations/undefined` — a control that looks live, is reachable by keyboard, and
 * lands on a 404. A reservation with no id is still SHOWN; it simply is not a link.
 *
 * The id is percent-encoded, the way `salesItineraryDoc` and `constructorOriginUi` build their
 * URLs, so a value that is not the uuid we expect cannot alter the path.
 */
export const linkedReservationHref = (linked: LinkedReservation): string | null => {
  const id = linked.id.trim();
  return id ? `/reservations/${encodeURIComponent(id)}` : null;
};

/** What a screen reader announces for that link. "R-260801-9F2C" alone says nothing about where
 *  the link goes, and a column of bare codes gives a link-list no way to tell them apart. */
export const linkedReservationAccessibleName = (linked: LinkedReservation): string =>
  `Open reservation ${linkedReservationLabel(linked)}`;
