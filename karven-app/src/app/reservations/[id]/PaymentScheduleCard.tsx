"use client";
// S1 / LEG-003/004 — Return home date + derived client payment schedule (read-only summary).
// The RETURN HOME DATE is the day the group is back in its HOME COUNTRY — it is NOT the
// local tour end (end_date) and is never derived from any tour/hotel/release date. It may
// stay blank: a term that needs it then shows an explicit UNRESOLVED warning instead of a
// fabricated date. The schedule is derived on read from the reservation's own immutable
// policy snapshot (never live partner defaults); duration/status/invoices are untouched.
// RP3 (2026-07-24) — usability only: (1) a clear CARD-LEVEL unresolved reminder when a term
// needs the return-home date but it is blank; (2) an explicit one-click "Use tour end date"
// helper that PREFILLS the field for the user to review + Save. Neither auto-derives on load:
// LEG-004 (blank stays blank unless the user explicitly chooses a value) is preserved.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { inp } from "@/components/ui";
import { derivePaymentSchedule } from "@/lib/reservation/paymentSchedule";
import { PAYMENT_TERM_LABEL, isValidPaymentTermCode } from "@/lib/partner/payment";
import { setReturnHomeDate } from "../paymentPolicyActions";

export default function PaymentScheduleCard(props: {
  reservationId: string;
  status: string;
  startDate: string | null;
  endDate: string | null;
  returnHomeDate: string | null;
  termCode: string | null;
  method: string | null;
  prepaymentDays: number | null;
  creditDays: number | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [homeDate, setHomeDate] = useState(props.returnHomeDate ?? "");
  const readOnly = props.status === "cancelled" || props.status === "archived";

  // live preview: recalculates immediately while typing AND after save (server refresh)
  const schedule = derivePaymentSchedule({
    term: props.termCode, arrivalDate: props.startDate,
    returnHomeDate: homeDate || null,
    prepaymentDays: props.prepaymentDays, creditDays: props.creditDays,
  });
  const termLabel = props.termCode && isValidPaymentTermCode(props.termCode) ? PAYMENT_TERM_LABEL[props.termCode] : null;

  // RP3 — the term needs a return-home date to resolve a deadline, but it is still blank.
  // Drives a clear card-level reminder (the per-installment badge stays as the detail).
  const needsReturnHome = !homeDate && schedule.installments.some((i) => i.unresolvedReason === "missing_return_home_date");
  // RP3 — explicit convenience only (LEG-004): offer the tour end date as a one-click prefill
  // ONLY when the return-home date is still blank AND a payment term actually needs it — so it can
  // never clobber an existing, deliberately-different return-home date (return-home is often LATER
  // than the tour end). It only fills the input for the user to confirm and Save — never writes on its own.
  const canUseTourEnd = !readOnly && !!props.endDate && needsReturnHome;

  async function save() {
    setBusy(true); setMsg(null);
    try {
      await setReturnHomeDate(props.reservationId, homeDate || null);
      setMsg("Return home date saved ✓"); router.refresh();
    } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="mb-1 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Payment schedule &amp; return home date</h2>
      <p className="mb-3 text-xs text-slate-500">Return home date = the day the group is back in its home country — not the local tour end. Blank is allowed; deadlines are derived from this reservation&apos;s own policy snapshot.</p>

      {needsReturnHome && !readOnly && (
        <div className="mb-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800" role="status">
          ⚠ This reservation&apos;s payment term needs the <b>return home date</b> to set its deadline(s), and it is still blank. Enter the date the group is back in its home country{props.endDate ? " — or use the tour end date if that is when they return" : ""}.
        </div>
      )}

      <div className="flex flex-wrap items-end gap-2">
        <label className="text-sm text-slate-700">
          <div className="mb-1 text-xs font-semibold uppercase text-slate-500">Return home date</div>
          <input type="date" value={homeDate} onChange={(e) => setHomeDate(e.target.value)} disabled={readOnly || busy}
            className={inp + " w-44"} aria-label="Return home date" />
        </label>
        {!readOnly && (
          <button type="button" onClick={save} disabled={busy || (homeDate || "") === (props.returnHomeDate ?? "")}
            className="rounded-lg bg-[#16a9c7] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#1391ab] disabled:opacity-50">
            {busy ? "Saving…" : "Save date"}
          </button>
        )}
        {canUseTourEnd && (
          <button type="button" onClick={() => { if (props.endDate) setHomeDate(props.endDate); }} disabled={busy}
            title={`Fill with the tour end date (${props.endDate}). Return home is often later — review, then Save.`}
            className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs font-semibold text-slate-600 hover:border-[#16a9c7] hover:text-[#0c6f84] disabled:opacity-50">
            Use tour end date
          </button>
        )}
        {homeDate && !readOnly && (
          <button type="button" onClick={() => setHomeDate("")} disabled={busy}
            className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs font-semibold text-slate-600 hover:border-red-400 hover:text-red-600 disabled:opacity-50">
            Clear
          </button>
        )}
        {!readOnly && !msg && (homeDate || "") !== (props.returnHomeDate ?? "") && (
          <span className="pb-1.5 text-xs font-semibold text-amber-700">Not saved — click &ldquo;Save date&rdquo;.</span>
        )}
        {msg && <span className={`pb-1.5 text-xs ${msg.includes("✓") ? "text-emerald-700" : "text-red-600"}`}>{msg}</span>}
      </div>

      <div className="mt-3 border-t border-slate-100 pt-3">
        <div className="mb-1 flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Derived schedule</span>
          {termLabel
            ? <span className="rounded-md border border-sky-300 bg-sky-50 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-sky-700">{termLabel}{props.method ? ` · ${props.method}` : ""}</span>
            : <span className="rounded-md border border-slate-300 bg-slate-100 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-slate-600">No payment policy snapshot</span>}
        </div>
        {schedule.unresolvedReason === "no_payment_term" && (
          <p className="text-sm text-slate-400">No controlled payment term was snapshotted for this reservation — nothing to derive.</p>
        )}
        {schedule.unresolvedReason === "invalid_input" && (
          <p className="text-sm text-red-600">The snapshot contains an invalid value — the schedule cannot be derived.</p>
        )}
        {schedule.installments.length > 0 && (
          <ul className="space-y-1">
            {schedule.installments.map((i, k) => (
              <li key={k} className="flex flex-wrap items-center gap-2 text-sm text-slate-800">
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-bold text-slate-600">{i.percentage}%</span>
                <span>{i.label}</span>
                {i.dueDate && <span className="font-mono text-xs font-semibold text-[#0c6f84]">due {i.dueDate}</span>}
                {i.unresolvedReason === "missing_return_home_date" && (
                  <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-bold uppercase text-amber-700" title="Set the Return home date to resolve this deadline">unresolved — needs return home date</span>
                )}
                {i.unresolvedReason === "missing_arrival_date" && (
                  <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-bold uppercase text-amber-700">unresolved — needs arrival date</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
