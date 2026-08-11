"use client";

// Direct Reservation DRAFT lifecycle bar — rendered ONLY while a DIRECT reservation is still
// in 'draft' (the page gates the slot; quote-based reservations never receive it).
// Finalize = dedicated validated server action (draft → option), behind a confirm that names
// its consequences — including the money-edit lock that past-dated (backfilled) drafts hit
// the moment they finalize (phase.ts / 0074 draft exemption ends).
// Two exits while drafting:
//   * EMPTY draft  → "Discard draft" — permanent delete (0074 RPC re-checks emptiness, direct,
//     draft, scope), behind a strong confirmation that names the reservation code.
//   * Draft WITH data → "Cancel draft" — normal status change to cancelled (history kept).
// hasData is a UI hint from the page's own RLS-scoped loads; the server guard stays
// authoritative. If the server refuses a discard because data exists that this office cannot
// see, the bar LEARNS it (serverSaysData) and swaps in the Cancel button — no dead ends.

import { useState } from "react";
import { useRouter } from "next/navigation";
import { finalizeDirectReservation, discardDirectDraft } from "../directActions";
import { setReservationStatus } from "../../quote/actions";
import { isReservationWriteOutcome, RESERVATION_ACTION_UNCONFIRMED } from "@/lib/reservation/reservationWriteOutcome";

export default function DirectDraftBar(props: {
  reservationId: string;
  code: string;
  hasData: boolean;
  startDate: string | null;
  /** The Baku operational day, computed ONCE on the server for this request. Required, not
   *  optional: a default would silently reintroduce the wall clock this prop exists to remove. */
  today: string;
  readOnly: boolean; // finance — authoring is read-only; server re-checks regardless
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [serverSaysData, setServerSaysData] = useState(false);
  const showCancel = props.hasData || serverSaysData;
  const roTitle = props.readOnly ? "Finance is read-only for reservation authoring." : undefined;

  async function finalize() {
    if (busy) return; // double-submit guard
    // The Baku operational day from the server, NOT `new Date().toISOString()`. That produced the
    // UTC day, so between 20:00 and 24:00 UTC - i.e. the small hours in Baku - this warning
    // disagreed by a day with every other date rule in the app, and could stay silent on a tour
    // that had already started in Baku. Not a hydration issue (this runs on click, never during
    // render), but the same defect family: one operational day per request, not one per machine.
    const today = props.today;
    const pastLock = props.startDate && props.startDate <= today
      ? " The tour dates are in the past, so prices and costs will lock for editing right after finalizing — check them first."
      : "";
    const q = showCancel
      ? `Finalize reservation ${props.code}? It becomes a normal reservation and cannot be returned to draft.${pastLock}`
      : `This draft has no services yet. Finalize reservation ${props.code} anyway? It can no longer be discarded afterwards.${pastLock}`;
    if (!window.confirm(q)) return;
    setBusy(true); setMsg(null);
    try { await finalizeDirectReservation(props.reservationId); router.refresh(); }
    catch (e) { setMsg(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }

  async function discard() {
    if (busy) return; // double-submit guard
    if (!window.confirm(`Are you sure you want to permanently delete reservation ${props.code}? This cannot be undone.`)) return;
    setBusy(true); setMsg(null);
    try { await discardDirectDraft(props.reservationId); router.push("/reservations"); }
    catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      setMsg(m);
      // Server guard found child rows this office cannot see → offer the Cancel exit instead.
      if (m.includes("Cancel it instead")) setServerSaysData(true);
      setBusy(false);
    }
  }

  async function cancelDraft() {
    if (busy) return; // double-submit guard
    if (!window.confirm(`Mark reservation ${props.code} as CANCELLED? Its data and history are kept, but a cancelled reservation cannot be reopened. Press OK to confirm.`)) return;
    setBusy(true); setMsg(null);
    // PFR-RS1 — `setReservationStatus` ANSWERS now instead of throwing, so this had to change or
    // it would have become a SILENT FAILURE: a refusal would have resolved normally, the catch
    // would never have fired, and the bar would have refreshed as though the cancel had landed.
    // The refusal is read from the answer; the catch keeps its old job of covering a request that
    // never reached — or never left — the server, and no longer prints the error it caught.
    try {
      const out = await setReservationStatus(props.reservationId, "cancelled");
      if (isReservationWriteOutcome(out) && out.kind !== "saved") { setMsg(out.message); return; }
      router.refresh();
    } catch { setMsg(RESERVATION_ACTION_UNCONFIRMED); }
    finally { setBusy(false); }
  }

  return (
    <section className="rounded-2xl border-2 border-dashed border-amber-400 bg-amber-50 p-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className="text-sm font-bold uppercase tracking-wide text-amber-800">Draft setup — not finalized</div>
          <p className="mt-0.5 text-sm text-amber-800">
            Add services and details, then finalize the reservation. An empty draft can be discarded permanently; once anything is added (services, travelers, notes…), cancel it instead.
          </p>
        </div>
        <button onClick={finalize} disabled={busy || props.readOnly} title={roTitle}
          className="rounded-lg bg-[#16a9c7] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1391ab] disabled:opacity-50">
          {busy ? "Working…" : "Finalize reservation"}
        </button>
        {showCancel ? (
          <button onClick={cancelDraft} disabled={busy || props.readOnly} title={roTitle}
            className="rounded-lg border border-red-300 bg-white px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50">
            Cancel draft
          </button>
        ) : (
          <button onClick={discard} disabled={busy || props.readOnly} title={roTitle}
            className="rounded-lg border border-red-300 bg-white px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50">
            Discard draft
          </button>
        )}
      </div>
      {msg && <div role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{msg}</div>}
    </section>
  );
}
