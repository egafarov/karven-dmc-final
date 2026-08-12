"use client";

// Direct Reservations PR-2 — create form. Calls the PR-1 backend action ONLY
// (createDirectReservation: partner required + office-scoped, dates ordered, pax ≥ 1,
// sale currency USD/EUR, normal R-code, quotation_id NULL, snapshot/FX frozen server-side).
// The form never invents money or identity fields — validation here is a friendly mirror.

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import PageHeader from "@/components/nav/PageHeader";
import { inp } from "@/components/ui";
import { createDirectReservation } from "../directActions";
import { emptyDirectCreateDraft, validateDirectCreate, type DirectCreateDraft } from "@/lib/reservation/directUi";
import { createDirectReaction, CREATE_ACTION_UNCONFIRMED } from "@/lib/reservation/createDirectOutcome";
import { type ScreenTone } from "@/lib/ui/saveOutcome";
import { PARTNER_FREE_TEXT_LABEL, PARTNER_FREE_TEXT_NOTE } from "@/lib/partner/catalogueAccess";

export default function NewDirectReservationForm(props: { partners: { id: string; name: string }[];
  /** PCL-01 — server-decided catalogue access. `partners` is empty when this is false, so the
   *  picker could not list anything even if the flag were ignored; the flag is what swaps the
   *  control for a free-text company field and shows the invoice-numbering note beside it.
   *  Defaults to true, so any existing render of this form keeps the picker it had. */
  canPickPartner?: boolean;
  officeLabel: string;
  /** The Baku operational day, computed ONCE on the server for this request. Required, not
   *  optional: a default would silently reintroduce the wall clock this prop exists to remove. */
  today: string }) {
  const router = useRouter();
  const canPickPartner = props.canPickPartner !== false;
  const [d, setD] = useState<DirectCreateDraft>(emptyDirectCreateDraft());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // PFR-CD1 — the box had exactly one colour, red, which is a CLAIM: "this was decided against
  // you, and nothing was created". For a create whose answer never came back that claim is not
  // just wrong, it is dangerous: a creation is NOT idempotent, so an operator who reads "nothing
  // was created" and presses the button again gets a SECOND booking. Amber says go and look.
  const [errTone, setErrTone] = useState<ScreenTone>("err");
  const set = <K extends keyof DirectCreateDraft>(k: K, v: DirectCreateDraft[K]) => setD((p) => ({ ...p, [k]: v }));

  async function submit() {
    if (busy) return; // double-submit guard
    const problem = validateDirectCreate(d, canPickPartner);
    if (problem) { setErr(problem); setErrTone("err"); return; }
    // Past dates stay LEGAL (historical / backfilled bookings) but are almost always a typo —
    // confirm once instead of hard-blocking. end >= start is enforced by validateDirectCreate.
    // The Baku operational day from the server, NOT `new Date().toISOString()`. That was the UTC
    // day, so between 20:00 and 24:00 UTC - the small hours in Baku - this confirm disagreed by a
    // day with every other date rule in the app and could stay silent on dates that are already
    // in the past for the operator. Runs on submit, never during render, so it was never a
    // hydration mismatch; same defect family as DirectDraftBar in PR #94.
    const today = props.today;
    if (d.startDate < today && !window.confirm("These dates are in the past. Create anyway?")) return;
    setBusy(true); setErr(null);
    // PFR-CD1 — `createDirectReservation` ANSWERS now instead of throwing, so this reads the
    // answer. It had to change or it would have become a SILENT SUCCESS: every refusal would have
    // resolved normally, the catch would never have fired, and the form would have navigated to
    // `/reservations/undefined` as though a booking had been made.
    //
    // The catch survives for a request that never reached — or never left — the server, and no
    // longer reads the error it caught: `e.message` is where the production `digest` text arrived.
    try {
      const r = createDirectReaction(await createDirectReservation({
        // Exactly one identity field is sent, chosen by the same flag the screen rendered from —
        // never both. The action re-decides from the SERVER role and refuses a partnerId it did
        // not expect, so a tampered payload cannot link a partner this reader may not read.
        ...(canPickPartner ? { partnerId: d.partnerId } : { partnerName: d.partnerName }),
        title: d.title || undefined, market: d.market,
        startDate: d.startDate, endDate: d.endDate,
        pax: Math.round(d.pax), foc: Math.round(d.foc) || 0,
        saleCurrency: d.saleCurrency, paxNote: d.paxNote || undefined,
      }));
      if (r.done) { router.push(`/reservations/${r.reservationId}`); return; } // busy stays true — this page is leaving
      setErr(r.message); setErrTone(r.tone); setBusy(false);
    } catch {
      setErr(CREATE_ACTION_UNCONFIRMED); setErrTone("warn"); setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-2xl space-y-5">
        <PageHeader
          breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Reservations", href: "/reservations" }, { label: "New reservation" }]}
          title="New reservation"
          description="Direct / manual reservation — built from services, without a quotation. It starts as a draft: add services on the next screen, then finalize it. An empty draft can still be discarded."
        />

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {canPickPartner ? (
              <label className="block sm:col-span-2">
                <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500">Partner (client) *</span>
                <select value={d.partnerId} onChange={(e) => set("partnerId", e.target.value)} className={inp + " w-full"}>
                  <option value="">— select partner —</option>
                  {props.partners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                <span className="mt-1 block text-[11px] text-slate-400">Required. For internal events use your own-company partner record. Partners of your office: {props.officeLabel}.</span>
                {props.partners.length === 0 && (
                  <span className="mt-1 block rounded-lg border border-amber-200 bg-amber-50 px-2 py-1.5 text-[11px] text-amber-800">
                    Your office has no partners yet — <Link href="/partners" className="font-semibold underline">create the partner</Link> first, then come back here.
                  </span>
                )}
              </label>
            ) : (
              /* PCL-01 — no picker, and no link to /partners either: that route would refuse this
                 reader, and offering a door that does not open is worse than not offering one. */
              <label className="block sm:col-span-2">
                <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500">{PARTNER_FREE_TEXT_LABEL} *</span>
                <input value={d.partnerName} onChange={(e) => set("partnerName", e.target.value)}
                  placeholder="e.g. Wagon Travel Ltd" maxLength={200} className={inp + " w-full"} />
                <span className="mt-1 block text-[11px] leading-snug text-slate-400">Required. Your office: {props.officeLabel}.</span>
                <span className="mt-1 block rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] leading-snug text-slate-600">{PARTNER_FREE_TEXT_NOTE}</span>
              </label>
            )}

            <label className="block sm:col-span-2">
              <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500">Title</span>
              <input value={d.title} onChange={(e) => set("title", e.target.value)} placeholder="e.g. Airport transfer — Mr. Chen, or MICE — Acme Kickoff" className={inp + " w-full"} />
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500">Type</span>
              <select value={d.market} onChange={(e) => set("market", e.target.value as DirectCreateDraft["market"])} className={inp + " w-full"}>
                <option value="group">Group</option>
                <option value="individual">Individual</option>
              </select>
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500">Sale currency</span>
              <select value={d.saleCurrency} onChange={(e) => set("saleCurrency", e.target.value as DirectCreateDraft["saleCurrency"])} className={inp + " w-full"}>
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
              </select>
              <span className="mt-1 block text-[11px] text-slate-400">One sale currency per reservation — all service sale prices use it.</span>
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500">Start date *</span>
              <input type="date" value={d.startDate} onChange={(e) => set("startDate", e.target.value)} className={inp + " w-full"} />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500">End date *</span>
              <input type="date" value={d.endDate} min={d.startDate || undefined} onChange={(e) => set("endDate", e.target.value)} className={inp + " w-full"} />
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500">Pax *</span>
              <input type="number" min={1} value={d.pax} onChange={(e) => set("pax", Number(e.target.value))} className={inp + " w-full"} />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500">FOC</span>
              <input type="number" min={0} value={d.foc} onChange={(e) => set("foc", Number(e.target.value))} className={inp + " w-full"} />
            </label>

            <label className="block sm:col-span-2">
              <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500">Internal note</span>
              <input value={d.paxNote} onChange={(e) => set("paxNote", e.target.value)} placeholder="optional" className={inp + " w-full"} />
            </label>
          </div>

          {/* PFR-CD1 — red still means "the server decided against this, and nothing was created".
              Amber means "no answer came back, go and look before you press this again" — the one
              case where red would send an operator straight into a duplicate booking. Both
              interrupt: role="alert" is unchanged. There is no green branch, because a successful
              creation leaves this page for the new reservation. */}
          {err && <div role="alert" className={`mt-4 rounded-lg border px-3 py-2 text-sm ${
            errTone === "warn"
              ? "border-amber-400 bg-amber-50 text-amber-900"
              : "border-red-200 bg-red-50 text-red-700"}`}>{err}</div>}

          <div className="mt-5 flex items-center gap-2">
            <button onClick={submit} disabled={busy}
              className="rounded-lg bg-[#16a9c7] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1391ab] disabled:opacity-50">
              {busy ? "Creating…" : "Create reservation"}
            </button>
            <Link href="/reservations" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">Cancel</Link>
          </div>
        </section>
      </div>
    </main>
  );
}
