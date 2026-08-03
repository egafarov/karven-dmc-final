"use server";

// Direct Reservations PR-1 — service-line server actions.
// MUTATIONS GO THROUGH THE ATOMIC RPCs ONLY (upsert_reservation_service_line /
// cancel_reservation_service_line, migration 0073): one RPC call = one transaction that
// keeps the service line and its linked reservation_cost row in sync — the actions never
// write the tables directly (no orphan sell/cost states; CORE-3A B2 pattern).
// Reads use a normal RLS-scoped select. SECURITY INVOKER RPCs → office scope, the
// phase money-gate (0055) and the archived lock (0037) all still apply.
// v1 scope: service lines exist ONLY on direct reservations — the RPC rejects
// quote-based reservations; nothing here changes quote→reservation behavior.

// W3-004-A — this file no longer calls `revalidatePath` after a service-line write.
// This does NOT fix the 503s: heavy `force-dynamic` route renders are the likely root cause of
// those, and lightening them is a later slice. What the revalidate did was COUPLE a committed
// write to one of those fragile renders inside the same server-action response — the RPC had
// already committed, then the whole reservation detail page was re-rendered before the answer
// could come back, so a render failure surfaced as "the save failed". The operator pressed Add
// again and a second money line appeared.
// The client already calls `router.refresh()` itself, so the screen still updates; what is gone
// is a far more expensive render standing between a committed write and its "ok".
// Deliberate refusals are MARKED (`refuse`) so the browser can tell "we said no, nothing was
// written" apart from "we never answered you" — see lib/ui/saveOutcome.ts.
import { actionContext } from "@/lib/supabase/actionContext";
import { canEditMoney } from "@/lib/reservation/phase";
import { operationalToday } from "@/lib/time/operationalDay";
import { cap, nonNeg, oneOf } from "@/lib/validate";
import { SERVICE_LINE_CATEGORIES, isDirectReservation } from "@/lib/reservation/direct";
import { refuse, asRefusal, safeDatabaseMessage } from "@/lib/ui/saveOutcome";

const BASES = ["pp", "total"] as const;

/** `actionContext` refuses deterministically ("Not signed in.", "…no office assigned…") and
 *  writes nothing, so those sentences must reach the panel MARKED — unmarked they arrived as
 *  amber "the save may have completed", which is false and hides a fixable cause. It is marked
 *  here rather than at its definition because every other screen in the app also calls it and
 *  prints `e.message` raw; the marker must not leak into all of them. */
const saveContext = () => actionContext().catch((e) => { throw asRefusal(e); });

/** Friendly pre-check mirror of costActions: clear message before the RPC/RLS hard gate. */
async function assertDirectAndMoneyEditable(
  supabase: Awaited<ReturnType<typeof actionContext>>["supabase"], role: string, reservationId: string,
): Promise<void> {
  const { data: r } = await supabase.from("reservation")
    .select("quotation_id, status, start_date").eq("id", reservationId).single();
  if (!r) throw new Error(refuse("Not found or not permitted."));
  if (!isDirectReservation(r))
    throw new Error(refuse("Service lines are only for direct reservations — this reservation originates from a quotation."));
  // PACK-D: the friendly pre-check must agree with the RPC/RLS hard gate it mirrors, and with
  // every other money screen. Business DAY, Baku. The rule and the refusal wording are unchanged.
  const today = operationalToday();
  if (!canEditMoney(role, r.status as string, r.start_date as string | null, today))
    throw new Error(refuse("Tour has started — only Finance, Master or Admin can edit prices/costs."));
}

export interface ServiceLineInput {
  name: string;
  category?: string;               // SERVICE_LINE_CATEGORIES; unknown → 'other'
  supplierId?: string | null;      // REQUIRED by the RPC when cost > 0
  serviceDate?: string | null;
  sellBasis?: string;              // 'pp' | 'total'
  sellQty?: number;                // pax multiplier for 'pp' (pre-filled from expected_pax in PR-2 UI)
  sellUnitPrice?: number;
  costBasis?: string;
  costQty?: number;
  costUnitPrice?: number;
  costCurrency?: string;           // free-form (AZN/GEL/USD/EUR…); sale currency is derived server-side
  note?: string;
}

const isUuid = (s: string) => /^[0-9a-f-]{36}$/i.test(s);

function rpcParams(reservationId: string, id: string | null, input: ServiceLineInput) {
  // Basis rules (owner D2, enforced again in the RPC): 'total' = the price, qty forced to 1;
  // 'pp' multiplies by qty which must be > 0 — a zero/invalid pp-qty is an ERROR, never a
  // silent "1" (a coerced qty would invent revenue out of a caller mistake).
  const sellBasis = oneOf(input.sellBasis, BASES, "total");
  const costBasis = oneOf(input.costBasis, BASES, "total");
  const sellQty = sellBasis === "total" ? 1 : nonNeg(input.sellQty);
  const costQty = costBasis === "total" ? 1 : nonNeg(input.costQty);
  if (sellQty <= 0 || costQty <= 0) throw new Error(refuse("Per-person quantity must be greater than zero."));
  // Unknown categories are an ERROR, not a silent 'other' — a category-list mismatch must
  // surface loudly, or hotel costs would silently file under 'other' in AP reporting.
  const category = input.category == null || input.category === ""
    ? "other"
    : oneOf(input.category, SERVICE_LINE_CATEGORIES, "__invalid__" as never);
  if ((category as string) === "__invalid__") throw new Error(refuse("Unknown service category."));
  if (input.supplierId && !isUuid(input.supplierId)) throw new Error(refuse("Supplier not found or not visible."));
  // UPDATE = full echo of the line (money model contract): a partial payload would silently
  // re-default basis/qty/prices and MOVE MONEY. Creates may omit cost fields (zero-cost line).
  if (id !== null && (input.sellBasis === undefined || input.costBasis === undefined
      || input.sellUnitPrice === undefined || input.costUnitPrice === undefined)) {
    throw new Error(refuse("Service line updates must send the complete line (full echo)."));
  }
  return {
    p_id: id,
    p_reservation_id: reservationId,
    p_name: cap(input.name, 160),
    p_category: category as string,
    p_supplier_id: input.supplierId || null,
    p_service_date: input.serviceDate || null,
    p_sell_basis: sellBasis,
    p_sell_qty: sellQty,
    p_sell_unit_price: nonNeg(input.sellUnitPrice),
    p_cost_basis: costBasis,
    p_cost_qty: costQty,
    p_cost_unit_price: nonNeg(input.costUnitPrice),
    p_cost_currency: (cap(input.costCurrency, 8) || "USD").toUpperCase(),
    p_note: cap(input.note, 1000) || null,
  };
}

/** Create (id = null) or update a service line — atomic with its linked cost row. */
export async function upsertServiceLine(reservationId: string, id: string | null, input: ServiceLineInput): Promise<string> {
  const { supabase, role } = await saveContext();
  if (!input.name?.trim()) throw new Error(refuse("Service name is required."));
  await assertDirectAndMoneyEditable(supabase, role, reservationId);
  const { data, error } = await supabase.rpc("upsert_reservation_service_line", rpcParams(reservationId, id, input));
  // An RPC error means the transaction ROLLED BACK: nothing was written, so this is a refusal
  // and the operator may safely correct and retry. The text is sanitised — a policy or
  // constraint message names internals an operator can do nothing with.
  if (error) throw new Error(refuse(safeDatabaseMessage(error.message)));
  return data as string;
}

/** Cancel a service line (no hard delete) — cascades to the linked cost row.
 *  The RPC binds the line id to the reservation id: a mismatched pair cancels nothing. */
export async function cancelServiceLine(reservationId: string, id: string): Promise<void> {
  const { supabase, role } = await saveContext();
  await assertDirectAndMoneyEditable(supabase, role, reservationId);
  const { error } = await supabase.rpc("cancel_reservation_service_line", { p_id: id, p_reservation_id: reservationId });
  if (error) throw new Error(refuse(safeDatabaseMessage(error.message)));
}

export interface ServiceLineRow {
  id: string; name: string; category: string; supplier_id: string | null; service_date: string | null;
  sell_basis: string; sell_qty: number; sell_unit_price: number; sell_currency: string;
  cost_basis: string; cost_qty: number; cost_unit_price: number; cost_currency: string;
  cost_line_id: string | null; status: string; note: string | null; sort_order: number; created_at: string;
}

/** RLS-scoped read of a direct reservation's service lines (active + cancelled, for history). */
export async function listServiceLines(reservationId: string): Promise<ServiceLineRow[]> {
  const { supabase } = await actionContext();
  const { data, error } = await supabase
    .from("reservation_service_line")
    .select("id, name, category, supplier_id, service_date, sell_basis, sell_qty, sell_unit_price, sell_currency, cost_basis, cost_qty, cost_unit_price, cost_currency, cost_line_id, status, note, sort_order, created_at")
    .eq("reservation_id", reservationId)
    .order("sort_order").order("created_at");
  // A READ failure, not a refused write — so it is NOT marked as a refusal. The text is still
  // sanitised: no screen in this app has any business showing an operator a policy or constraint.
  if (error) throw new Error(safeDatabaseMessage(error.message));
  return (data ?? []) as ServiceLineRow[];
}
