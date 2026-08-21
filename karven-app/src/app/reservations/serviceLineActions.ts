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

// A-008 MONEY-02 — REPLACES W3-004-A's closing paragraph, which said deliberate refusals are
// MARKED (`refuse`) so the browser can tell "we said no, nothing was written" apart from "we never
// answered you". The intent was right; the TRANSPORT was not. In a production build Next replaces
// a THROWN server-action message with a generic sentence plus a digest, so `KARVEN_REFUSED:` never
// arrived, every decided refusal classified `unconfirmed`, and the panel painted it amber — "this
// may already be on the record" over guards that ran before the RPC was even called.
// A DECIDED refusal is now RETURNED as a `SaveResult`. The browser re-throws it locally, where the
// marker survives because it crosses no boundary, and paints it red.
// A LOST ANSWER — a driver error with no SQLSTATE — still THROWS, and deliberately UNMARKED:
// amber is the honest answer to "we do not know", and this file previously had no such case at
// all, treating a dropped socket as proof of rollback on a write that creates a service line AND
// its supplier cost row — the pair an operator duplicates by pressing Add a second time.
// The sentences and the judgements live in lib/reservation/serviceLineWriteOutcome.ts.
import { actionContext } from "@/lib/supabase/actionContext";
import { canEditMoney } from "@/lib/reservation/phase";
import { operationalToday } from "@/lib/time/operationalDay";
import { cap, nonNeg, oneOf } from "@/lib/validate";
import { isDirectReservation } from "@/lib/reservation/direct";
import { safeDatabaseMessage } from "@/lib/ui/saveOutcome";
import { type SaveResult, saved, deny } from "@/lib/ui/saveResult";
import {
  type ServiceLineRefusal, type ServiceLineInput,
  SERVICE_LINE_NOT_FOUND, QUOTE_BASED_RESERVATION, TOUR_STARTED_SERVICE_LINE,
  SERVICE_LINE_LOST_ANSWER, contextRefusalText, classifyServiceLineRpcError,
  checkServiceName, checkQuantities, resolveServiceCategory, checkSupplierId, checkFullEcho,
} from "@/lib/reservation/serviceLineWriteOutcome";

const BASES = ["pp", "total"] as const;
type Ctx = Awaited<ReturnType<typeof actionContext>>;

/** `actionContext` refuses deterministically ("Not signed in.", "…no office assigned…") and
 *  writes nothing, so those sentences are DECISIONS and must reach the panel as red.
 *  W3-004-A did that by re-throwing them marked, at the call site rather than at the definition,
 *  so the marker would not leak onto every other screen that prints `e.message` raw. The call site
 *  is still the right place; what changed is that the decision is now RETURNED, which needs no
 *  marker at all and cannot be rewritten by the framework on the way back. */
async function saveContext(): Promise<{ ok: true; ctx: Ctx } | ServiceLineRefusal> {
  try {
    return { ok: true, ctx: await actionContext() };
  } catch (e) {
    return deny("NOT_PERMITTED", contextRefusalText(e));
  }
}

/** The write may or may not have landed. NOT marked, on purpose: unmarked reads as amber, and
 *  amber — "check the Services list before you press Add again" — is the only honest thing to say
 *  when the answer itself went missing. */
const lostAnswer = (): Error => new Error(SERVICE_LINE_LOST_ANSWER);

/** Friendly pre-check mirror of costActions: clear message before the RPC/RLS hard gate.
 *  Every branch here runs BEFORE the RPC is called, so "nothing was written" is unconditionally
 *  true for all of them — they are refusals, never lost answers. */
async function checkDirectAndMoneyEditable(
  supabase: Ctx["supabase"], role: string, reservationId: string,
): Promise<ServiceLineRefusal | null> {
  const { data: r } = await supabase.from("reservation")
    .select("quotation_id, status, start_date").eq("id", reservationId).single();
  if (!r) return deny("READ_FAILED", SERVICE_LINE_NOT_FOUND);
  if (!isDirectReservation(r)) return deny("NOT_PERMITTED", QUOTE_BASED_RESERVATION);
  // PACK-D: the friendly pre-check must agree with the RPC/RLS hard gate it mirrors, and with
  // every other money screen. Business DAY, Baku. The rule and the refusal wording are unchanged.
  const today = operationalToday();
  if (!canEditMoney(role, r.status as string, r.start_date as string | null, today))
    return deny("NOT_PERMITTED", TOUR_STARTED_SERVICE_LINE);
  return null;
}

/** The RPC argument list, or the one refusal that stopped it being built.
 *  ORDER IS THE CONTRACT and is unchanged: quantities → category → supplier → full echo. Each
 *  rule itself lives in the pure module, where a test can call it; what stays here is the order
 *  they are asked in and the payload they produce. */
function rpcParams(
  reservationId: string, id: string | null, input: ServiceLineInput,
): { ok: true; params: Record<string, unknown> } | ServiceLineRefusal {
  // Basis rules (owner D2, enforced again in the RPC): 'total' = the price, qty forced to 1;
  // 'pp' multiplies by qty which must be > 0 — a zero/invalid pp-qty is an ERROR, never a
  // silent "1" (a coerced qty would invent revenue out of a caller mistake).
  const sellBasis = oneOf(input.sellBasis, BASES, "total");
  const costBasis = oneOf(input.costBasis, BASES, "total");
  const sellQty = sellBasis === "total" ? 1 : nonNeg(input.sellQty);
  const costQty = costBasis === "total" ? 1 : nonNeg(input.costQty);
  const qty = checkQuantities(sellQty, costQty);
  if (qty) return qty;
  // Unknown categories are an ERROR, not a silent 'other' — a category-list mismatch must
  // surface loudly, or hotel costs would silently file under 'other' in AP reporting.
  const category = resolveServiceCategory(input.category);
  if (!category.ok) return category;
  const supplier = checkSupplierId(input.supplierId);
  if (supplier) return supplier;
  // UPDATE = full echo of the line (money model contract): a partial payload would silently
  // re-default basis/qty/prices and MOVE MONEY. Creates may omit cost fields (zero-cost line).
  const echo = checkFullEcho(id, input);
  if (echo) return echo;
  return {
    ok: true,
    params: {
      p_id: id,
      p_reservation_id: reservationId,
      p_name: cap(input.name, 160),
      p_category: category.category,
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
    },
  };
}

/** Create (id = null) or update a service line — atomic with its linked cost row. */
export async function upsertServiceLine(
  reservationId: string, id: string | null, input: ServiceLineInput,
): Promise<SaveResult<string>> {
  const ctx = await saveContext();
  if (!ctx.ok) return ctx;
  const { supabase, role } = ctx.ctx;
  const named = checkServiceName(input.name);
  if (named) return named;
  const editable = await checkDirectAndMoneyEditable(supabase, role, reservationId);
  if (editable) return editable;
  const built = rpcParams(reservationId, id, input);
  if (!built.ok) return built;
  const { data, error } = await supabase.rpc("upsert_reservation_service_line", built.params);
  // A CODED error is a DECISION: the transaction rolled back, nothing was written, and the
  // operator may safely correct and retry. A CODELESS one is a dropped socket or an aborted
  // request — postgrest-js returns those in the very same field, the write is never retried, and
  // it may already have committed. Only the first may claim rollback.
  if (error) {
    const decided = classifyServiceLineRpcError(error);
    if (decided) return decided;
    throw lostAnswer();
  }
  return saved(data as string);
}

/** Cancel a service line (no hard delete) — cascades to the linked cost row.
 *  The RPC binds the line id to the reservation id: a mismatched pair cancels nothing. */
export async function cancelServiceLine(reservationId: string, id: string): Promise<SaveResult> {
  const ctx = await saveContext();
  if (!ctx.ok) return ctx;
  const { supabase, role } = ctx.ctx;
  const editable = await checkDirectAndMoneyEditable(supabase, role, reservationId);
  if (editable) return editable;
  const { error } = await supabase.rpc("cancel_reservation_service_line", { p_id: id, p_reservation_id: reservationId });
  if (error) {
    const decided = classifyServiceLineRpcError(error);
    if (decided) return decided;
    throw lostAnswer();
  }
  return saved(undefined);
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
  // A READ failure, not a refused write — so it is NOT a refusal, and it keeps its plain throw:
  // there is no money outcome to describe, only a page that could not be filled. The text is
  // still sanitised: no screen in this app has any business showing an operator a policy or
  // constraint. (A-008 MONEY-02 converted the two WRITE paths above; this read is untouched.)
  if (error) throw new Error(safeDatabaseMessage(error.message));
  return (data ?? []) as ServiceLineRow[];
}
