// P0-1 — Quotation hotel options ("+ option" / "or similar") — PURE helpers, no DB.
// Tested in hotelOptions.test.ts.
//
// Design (owner decisions D1–D5): each stay's EXISTING fields are the LEAD hotel —
// the only hotel the pricing engine ever sees. Alternates (max 2) are a commercial
// presentation layer: catalogue picks or plain typed names, never priced, never
// resolved against rates, and carrying no cost/net/margin/profit data of any kind.

export const MAX_ALTS = 2; // lead + 2 alternates = max 3 options per stay (D4)
export const ALT_NAME_MAX = 120;

export interface HotelAlt { hotelId?: string; hotelName: string }

const capName = (v: unknown): string => String(v ?? "").trim().slice(0, ALT_NAME_MAX);

/**
 * QUOTE-MANUAL-HOTEL-01 addendum (MINOR-1) — the ONE word a readview prints for a stay whose
 * hotel has no name yet.
 *
 * A manual stay can legitimately reach a document unnamed: the lead picker clears the name when
 * the operator switches to "Manual / off-catalogue" and they may save before typing one. Every
 * client- or supplier-facing surface then has to answer the same question, and they were not
 * answering it the same way — the Sales Itinerary said "Hotel", the night engine said "hotel 1",
 * and the voucher and guide sheet printed an EMPTY CELL on a document handed to a hotel.
 *
 * The fallback is deliberately "Hotel" and not a new third wording. The complaint MINOR-1 raises
 * is inconsistency, and inventing a fourth spelling to fix it would deepen exactly that; "Hotel"
 * is what this module has always printed for the same stay on the client's own itinerary, so the
 * voucher and the itinerary now agree word for word. This function is where that word lives, so
 * there is one owner for it rather than three copies of `|| "Hotel"`.
 *
 * NOT a validation rule and NOT a write: nothing is stored, no save is blocked, and the empty
 * name still reads as empty everywhere the operator is being asked to fill it in.
 */
export function stayHotelLabel(hotelName: unknown): string {
  return capName(hotelName) || "Hotel";
}

/** Tolerant coercion of a stored alts array: junk dropped, max 2 kept, names capped. */
export function coerceAlts(raw: unknown): HotelAlt[] {
  if (!Array.isArray(raw)) return [];
  const out: HotelAlt[] = [];
  for (const a of raw) {
    if (out.length >= MAX_ALTS) break;
    const o = (a && typeof a === "object" ? a : {}) as Record<string, unknown>;
    const hotelName = capName(o.hotelName);
    if (!hotelName) continue;
    const hotelId = typeof o.hotelId === "string" && o.hotelId.trim() ? o.hotelId.trim() : undefined;
    out.push(hotelId ? { hotelId, hotelName } : { hotelName });
  }
  return out;
}

/** Tolerant coercion of the per-stay "print or similar" flag (default TRUE — today's behavior). */
export const coerceOrSimilar = (raw: unknown): boolean => raw === false ? false : true;

/* ---- E2 — duplicate-option guard (WARN only, spec P1_E1 §A1) ----------------- */

/**
 * PURE detector of duplicated hotel options WITHIN ONE STAY (lead ↔ alternates
 * and alternate ↔ alternate). Never blocks anything, never touches pricing or
 * the snapshot — callers only render the returned messages as a soft warning.
 * Scope is deliberately single-stay: the same hotel on two different stays is a
 * legitimate operator choice and is NOT flagged.
 *
 * Pair rule (frozen): if BOTH sides carry a hotelId, they are duplicates iff the
 * ids are equal; otherwise compare hotelName after trim + case-insensitive
 * normalization. Blank names never participate (a blank new alternate row is
 * not an option yet — coerceAlts drops it from the snapshot anyway).
 * Output is stable/deterministic: one message per duplicated display name, in
 * first-seen order.
 */
export function findDuplicateOptions(stay: {
  hotelId?: string | null;
  hotelName?: string | null;
  alts?: unknown;
}): string[] {
  type Opt = { id?: string; key: string; raw: string };
  const opts: Opt[] = [];
  const push = (id: unknown, name: unknown) => {
    const raw = String(name ?? "").trim();
    if (!raw) return; // blank names never participate
    const idStr = typeof id === "string" && id.trim() ? id.trim() : undefined;
    opts.push({ id: idStr, key: raw.toLowerCase(), raw });
  };
  push(stay.hotelId, stay.hotelName);
  for (const a of coerceAlts(stay.alts)) push(a.hotelId, a.hotelName);

  const messages: string[] = [];
  const flagged = new Set<string>();
  for (let i = 0; i < opts.length; i++) {
    for (let k = i + 1; k < opts.length; k++) {
      const a = opts[i];
      const b = opts[k];
      const dup = a.id && b.id ? a.id === b.id : a.key === b.key;
      if (dup && !flagged.has(a.key)) {
        flagged.add(a.key);
        messages.push(`Duplicate hotel option: “${a.raw}” is listed more than once.`);
      }
    }
  }
  return messages;
}

/* ---- Sales Itinerary formatting (client-facing: NAMES ONLY, no prices/costs) ---- */

export interface StayOptionsLite { hotelName: string; alts?: HotelAlt[]; orSimilar?: boolean }

/** "Wyndham Baku / Hilton Baku / Marriott Baku" — lead first, then alternates. */
export function optionNames(stay: StayOptionsLite): string {
  // Byte-identical to the expression this replaces — stayHotelLabel IS `capName(x) || "Hotel"`.
  // Routed through it so the word has one owner and the voucher cannot drift away from it.
  const names = [stayHotelLabel(stay.hotelName), ...coerceAlts(stay.alts).map((a) => a.hotelName)];
  return names.join(" / ");
}

/** Whether this stay prints the "or similar" suffix. */
export const printsOrSimilar = (stay: StayOptionsLite): boolean => coerceOrSimilar(stay.orSimilar);

/** The document's "Hotels shown as 'or similar'…" remark renders only if at least
 *  one stay actually prints "or similar". */
export const anyOrSimilar = (stays: StayOptionsLite[]): boolean =>
  (stays ?? []).some((s) => printsOrSimilar(s));

/* ---- conversion pick (quote → reservation) ------------------------------- */

export const staysHaveAlts = (stays: StayOptionsLite[] | undefined | null): boolean =>
  Array.isArray(stays) && stays.some((s) => coerceAlts(s?.alts).length > 0);

/**
 * Apply the operator's confirmed-hotel picks to a snapshot (PURE — returns a new
 * object; the input snapshot is never mutated; the quotation row keeps its own).
 *
 * picks[i] = option index for stay i: 0 = lead (default), 1..MAX_ALTS = alternate.
 * Missing picks default to the lead. Invalid indexes throw (server rejects them).
 *
 * When an alternate is picked, it becomes the reservation stay's identity
 * (hotelId/hotelName) and the FORMER LEAD is retained in `alts` — the full
 * option set stays in the reservation snapshot for audit/history. Only the
 * identity swaps: nights/board/manual prices stay frozen as quoted (D1 — the
 * lead-priced figures remain the commercial basis; actual supplier cost is
 * later handled by the cost-sheet reconciliation).
 */
export function applyPicksToSnapshot(snapshot: unknown, picks?: Record<number, number> | number[]): Record<string, unknown> {
  const base = (snapshot && typeof snapshot === "object" && !Array.isArray(snapshot))
    ? { ...(snapshot as Record<string, unknown>) }
    : {};
  const rawStays = Array.isArray(base.stays) ? (base.stays as unknown[]) : [];
  const pickOf = (i: number): number => {
    const v = Array.isArray(picks) ? picks[i] : picks?.[i];
    return v == null ? 0 : v;
  };

  base.stays = rawStays.map((rawStay, i) => {
    const stay = { ...((rawStay && typeof rawStay === "object" ? rawStay : {}) as Record<string, unknown>) };
    const alts = coerceAlts(stay.alts);
    const p = pickOf(i);
    if (!Number.isInteger(p) || p < 0 || p > alts.length) {
      throw new Error(`Invalid hotel pick for stay ${i + 1}: option ${p} does not exist.`);
    }
    if (p === 0) {
      if (alts.length) stay.alts = alts; // normalized copy
      stay.confirmedHotel = true;
      return stay;
    }
    const chosen = alts[p - 1];
    const formerLead: HotelAlt = {
      ...(typeof stay.hotelId === "string" && stay.hotelId && stay.hotelId !== "__manual__" ? { hotelId: stay.hotelId as string } : {}),
      hotelName: stayHotelLabel(stay.hotelName),   // same expression, one owner (see MINOR-1)
    };
    const remaining = alts.filter((_, k) => k !== p - 1);
    stay.hotelId = chosen.hotelId ?? "";           // "" = off-catalogue (same convention as manual stays)
    stay.hotelName = chosen.hotelName;
    stay.alts = [formerLead, ...remaining].slice(0, MAX_ALTS); // full option set retained
    stay.confirmedHotel = true;
    return stay;
  });
  return base;
}
