/* ── NATIVE-CATALOGUE-DIALOGS-01 — THE WORDS THE CATALOGUE SCREENS SAY BEFORE THEY DESTROY ────
 *
 * Three questions on the operational catalogue screens used to be asked by the BROWSER:
 *
 *     confirm("Delete stop-sale?")                       // /hotels · Policies & stop-sale
 *     confirm("Delete contact?")                         // /hotels · Contacts
 *     window.confirm("Hide “…” from the supplier lists?") // /suppliers · hide
 *
 * COST-DIALOG-01 already removed the last two of these from the cost sheet and wrote down why, at
 * length, in lib/reservation/costLineDialogs.ts. Every one of those reasons applies here without
 * modification, and one of them stopped being theoretical during the HOTEL-AUDIT-01 production
 * smoke: the audit smoke could not delete a TEST stop-sale or a TEST contact through the screen
 * without first neutering `window.confirm`, because a native modal freezes the renderer AND the
 * automation watching it. The proof that the audit trigger records a DELETE had to be obtained
 * around the dialog rather than through it.
 *
 * The reason that matters most to an operator is still the third one: Chrome offers "prevent this
 * page from creating additional dialogs", and after that `confirm()` returns false for the rest of
 * the session, silently. Someone who ticked that box once would find ✕ doing nothing at all, on a
 * screen that gives no other clue, forever.
 *
 * WHAT THIS MODULE IS. Only the words and the one shaping rule behind them. No React, no state, no
 * side effects — deliberately the same shape as costLineDialogs.ts, so the screen and the tests
 * read the identical sentence and a reworded dialog cannot pass a test asserting the old wording.
 *
 * WHAT THIS MODULE IS NOT. It is not a permission check and not a guard. Deleting a stop-sale or a
 * contact is authorised by the hotel catalogue role guard in the server action (PR #190) and by 0083
 * write policies; hiding a payable supplier is authorised by its own action. Everything here is a
 * last-chance question asked of a human, and nothing on the server may rely on it having been
 * asked. Cancelling writes nothing because the caller never starts the write — not because any of
 * these sentences prevented it. */

/** Bounds a name so a pasted value cannot stretch a dialog off the screen. The same 60 the cost
 *  sheet uses, and for the same reason. */
const label = (value: string | null | undefined, fallback: string): string =>
  (String(value ?? "").trim() || fallback).slice(0, 60);

/* ── DELETE A STOP-SALE ────────────────────────────────────────────────────────────────────── */

export const DELETE_STOP_SALE_TITLE = "Delete this stop-sale?";

/** Names the row by the two things that identify it on screen — the window it closes and who it
 *  closes it for. The ✕ buttons sit in a dense table of near-identical date ranges, and "are you
 *  sure?" beside six of them is a question nobody can actually answer. */
export function deleteStopSaleQuestion(from: string, to: string, roomType?: string | null, market?: string | null): string {
  const scope = `${label(roomType, "all room types")}, ${label(market, "all markets")}`;
  return `Delete the stop-sale ${label(from, "?")} to ${label(to, "?")} (${scope})?`;
}

/** What actually happens, in the operator's terms. It says the two things a person hesitating over
 *  this button wants to know: is it reversible, and does the hotel become sellable again. */
export const DELETE_STOP_SALE_BODY =
  "The hotel becomes sellable again for those dates and the stop-sale cannot be brought back. Rates and bookings are not changed.";

/** The primary action REPEATS THE VERB. "OK" is the word that lets a person confirm something they
 *  did not read. */
export const DELETE_STOP_SALE_CONFIRM = "Delete stop-sale";
export const DELETE_STOP_SALE_CANCEL = "Keep it";

/* ── DELETE A HOTEL RATE ───────────────────────────────────────────────────────────────────── */

export const DELETE_HOTEL_RATE_TITLE = "Delete this rate?";

/** Names the row by what the pricing engine matches on. The rate table is the densest on the
 *  screen - five near-identical validity windows per hotel is normal - so "are you sure?"
 *  beside one of them is a question the operator cannot answer. */
export function deleteHotelRateQuestion(market: string | null | undefined, board: string | null | undefined, currency: string | null | undefined, from: string, to: string): string {
  const what = `${label(market, "any market")} ${label(board, "any board")} ${label(currency, "")}`.trim();
  return `Delete the ${what} rate valid ${label(from, "?")} to ${label(to, "?")}?`;
}

/** The consequence an operator actually needs: this rate priced nights, and after this it will
 *  not. It does NOT promise that quotations already made will change, because they will not -
 *  a stored quotation keeps its snapshot. */
export const DELETE_HOTEL_RATE_BODY =
  "The engine stops pricing those nights from this rate and it cannot be brought back. Quotations already saved keep the prices they were given.";

export const DELETE_HOTEL_RATE_CONFIRM = "Delete rate";
export const DELETE_HOTEL_RATE_CANCEL = "Keep it";

/* ── DELETE A HOTEL CONTACT ────────────────────────────────────────────────────────────────── */

export const DELETE_HOTEL_CONTACT_TITLE = "Delete this contact?";

export function deleteHotelContactQuestion(name: string | null | undefined): string {
  return `Delete the contact "${label(name, "this person")}"?`;
}

export const DELETE_HOTEL_CONTACT_BODY =
  "The person is removed from this hotel and cannot be brought back. Nothing else about the hotel changes.";

export const DELETE_HOTEL_CONTACT_CONFIRM = "Delete contact";
export const DELETE_HOTEL_CONTACT_CANCEL = "Keep it";

/* ── HIDE A PAYABLE SUPPLIER ───────────────────────────────────────────────────────────────── */

/** Not "delete", because hiding is not deletion and the dialog must not imply it is. */
export const HIDE_SUPPLIER_TITLE = "Hide this supplier?";

export function hideSupplierQuestion(name: string | null | undefined): string {
  return `Hide "${label(name, "this supplier")}" from the supplier lists?`;
}

/** The three facts the old native sentence carried, kept word for word in substance because they
 *  are the difference between hiding and deleting, and an operator who mistakes one for the other
 *  will not press the button at all. */
export const HIDE_SUPPLIER_BODY =
  "Costs and payments you already saved keep this supplier. Only new service lines are affected. You can show it again at any time.";

export const HIDE_SUPPLIER_CONFIRM = "Hide supplier";
export const HIDE_SUPPLIER_CANCEL = "Leave it visible";

/** Every sentence this module can put on the screen, in one list, so a guard can assert that the
 *  catalogue dialogs say only authored things and a future sentence added without a test shows up
 *  in the diff of this array rather than hidden in a JSX attribute. */
export const CATALOGUE_DIALOG_MESSAGES: readonly string[] = [
  DELETE_STOP_SALE_TITLE, DELETE_STOP_SALE_BODY, DELETE_STOP_SALE_CONFIRM, DELETE_STOP_SALE_CANCEL,
  DELETE_HOTEL_RATE_TITLE, DELETE_HOTEL_RATE_BODY, DELETE_HOTEL_RATE_CONFIRM, DELETE_HOTEL_RATE_CANCEL,
  DELETE_HOTEL_CONTACT_TITLE, DELETE_HOTEL_CONTACT_BODY, DELETE_HOTEL_CONTACT_CONFIRM, DELETE_HOTEL_CONTACT_CANCEL,
  HIDE_SUPPLIER_TITLE, HIDE_SUPPLIER_BODY, HIDE_SUPPLIER_CONFIRM, HIDE_SUPPLIER_CANCEL,
] as const;
