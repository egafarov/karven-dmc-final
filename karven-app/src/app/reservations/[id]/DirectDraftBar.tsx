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
import { cancelDraftReaction, CANCEL_ACTION_UNCONFIRMED } from "@/lib/reservation/cancelDraftOutcome";
import { discardDraftReaction, DISCARD_ACTION_UNCONFIRMED } from "@/lib/reservation/discardDraftOutcome";
import { finalizeDraftReaction, FINALIZE_ACTION_UNCONFIRMED } from "@/lib/reservation/finalizeDraftOutcome";
import { type ScreenTone } from "@/lib/ui/saveOutcome";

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
  // PFR-DD1 — the box had exactly one colour, red, which is a CLAIM: "the server decided against
  // you". For an answer that never came back that claim is false, and amber is the only honest
  // one. PFR-FD1 brought `finalize` under the same rule, and PFR-DD2 has now brought `cancelDraft`
  // — the debt those two slices named in writing rather than fixed. All three handlers read a
  // typed reaction now, so the tone travels WITH the sentence and no handler picks a colour by
  // hand. The initial value stays "err": a tone is always set beside the sentence it belongs to,
  // and if that ever stopped being true the box must fail safe rather than paint a refusal green.
  const [msgTone, setMsgTone] = useState<ScreenTone>("err");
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
    // PFR-FD1 — `finalizeDirectReservation` ANSWERS now instead of throwing. This handler had to
    // change or it would have become a SILENT SUCCESS: every refusal would have resolved normally,
    // the catch would never have fired, and the bar would have refreshed as though a draft with no
    // partner, no dates or no pax had just been finalized.
    //
    // The catch survives for a request that never reached — or never left — the server, and no
    // longer reads the error it caught: `e.message` is where the production `digest` text arrived.
    try {
      const r = finalizeDraftReaction(await finalizeDirectReservation(props.reservationId));
      if (r.done) { router.refresh(); return; }
      setMsg(r.message); setMsgTone(r.tone);
    } catch { setMsg(FINALIZE_ACTION_UNCONFIRMED); setMsgTone("warn"); }
    finally { setBusy(false); }
  }

  // PFR-DD1 — THE STALE SECOND DISCARD. `discardDirectDraft` ANSWERS now instead of throwing, so
  // this handler reads the answer. The native confirmation above is untouched: the change is what
  // happens AFTER the operator has already said yes.
  //
  // The Cancel-exit hint no longer sniffs the sentence for "Cancel it instead". That coupling was
  // to prose the server no longer sends, and leaving it would have turned the guard's refusal into
  // a dead end — the operator told they cannot discard, with no discard alternative on screen. It
  // travels on the outcome as `offerCancel` now.
  //
  // The catch survives for a request that never reached — or never left — the server, and no
  // longer reads the error it caught: `e.message` is precisely where the production `digest` text
  // was arriving from.
  async function discard() {
    if (busy) return; // double-submit guard
    if (!window.confirm(`Are you sure you want to permanently delete reservation ${props.code}? This cannot be undone.`)) return;
    setBusy(true); setMsg(null);
    try {
      const r = discardDraftReaction(await discardDirectDraft(props.reservationId));
      if (r.done) { router.push("/reservations"); return; } // busy stays true — this page is leaving
      setMsg(r.message); setMsgTone(r.tone);
      if (r.offerCancel) setServerSaysData(true);
      setBusy(false);
    } catch {
      setMsg(DISCARD_ACTION_UNCONFIRMED); setMsgTone("warn"); setBusy(false);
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
    //
    // PFR-DD2 — the hand-written unwrap is gone. WHAT IT SENDS AND WHEN IT REFRESHES IS UNCHANGED:
    // the same action, the same `"cancelled"`, the same confirmation above it, and a refresh only
    // on a real `saved`. What changed is the two things that unwrap got wrong. A lost answer is
    // amber, because red said "the server decided against you" about an answer nobody has. And an
    // answer in an UNRECOGNISED shape no longer falls through to `router.refresh()` — that
    // `isReservationWriteOutcome(out) && …` was a silent success waiting for a stale bundle.
    try {
      const r = cancelDraftReaction(await setReservationStatus(props.reservationId, "cancelled"));
      if (r.done) { router.refresh(); return; }
      setMsg(r.message); setMsgTone(r.tone);
    } catch { setMsg(CANCEL_ACTION_UNCONFIRMED); setMsgTone("warn"); }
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
      {/* PFR-DD1 — red still means "the server decided against this". Amber means "no answer came
          back, go and look" — the one case where red would be a claim nobody can stand behind.
          Both interrupt: role="alert" is unchanged, so neither is announced as a polite update.
          Amber-100 on the bar's amber-50 body, with a full-strength border, so the box is still
          obviously a box. There is no green branch: a successful discard leaves this page. */}
      {msg && <div role="alert" className={`mt-3 rounded-lg border px-3 py-2 text-sm ${
        msgTone === "warn"
          ? "border-amber-500 bg-amber-100 text-amber-900"
          : "border-red-200 bg-red-50 text-red-700"}`}>{msg}</div>}
    </section>
  );
}
