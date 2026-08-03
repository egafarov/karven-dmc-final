"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type InvoiceLine, lineAmount, invoiceTotal } from "@/lib/invoice/lines";
import { sumPayments, balance, paymentStatus } from "@/lib/payment/balance";
import { updateInvoice, setInvoiceStatus, addPayment, voidPayment, cancelInvoice, createInvoiceForReservation } from "../actions";
import { shouldRenderStamp, type Brand } from "@/lib/settings/brand";

type Payment = { id: string; amount: number; currency: string; paid_on: string; method: string | null; reference: string | null; note: string | null; voided: boolean };

type Invoice = Record<string, unknown> & { id: string; number: string; status: string; currency: string; partner_name: string | null; issue_date: string; due_date: string | null; lines: InvoiceLine[]; notes: string | null; reservation_id: string };
type Res = { code: string; start_date: string | null; end_date: string | null } | null;

const fmtDate = (s?: string | null) => s ? new Date(s + "T00:00:00Z").toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }) : "—";
const statusBadge: Record<string, string> = { draft: "bg-slate-100 text-slate-700", sent: "bg-sky-100 text-sky-700", paid: "bg-emerald-100 text-emerald-700", cancelled: "bg-red-100 text-red-700" };
const NEXT: Record<string, string[]> = { draft: ["sent", "cancelled"], sent: ["paid", "cancelled"], paid: [], cancelled: [] };

export default function InvoiceClient({ invoice, reservation, payments, brand: BRAND, amf = true, canRecordPayment = true, today }: { invoice: Invoice; reservation: Res; payments: Payment[]; brand: Brand; amf?: boolean; canRecordPayment?: boolean; /** Baku operational day, computed once on the server. REQUIRED: a default would restore the clock. */ today: string }) {
  const router = useRouter();
  // B2.3.4.2 (D2–D4) — authorization-only UI gating, mirrors the server-action guards.
  // amf: invoice ops (edit/status/cancel/re-issue) + payment void; canRecordPayment: phase rule (D1).
  const editable = invoice.status === "draft" && amf;
  const cur = invoice.currency || "USD";
  const money = (x: number) => `${cur} ${x.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const [lines, setLines] = useState<InvoiceLine[]>(Array.isArray(invoice.lines) ? invoice.lines : []);
  const [notes, setNotes] = useState(invoice.notes ?? [BRAND.invoiceNotes, BRAND.bank].filter(Boolean).join("\n") ?? "");
  const [dueDate, setDueDate] = useState(invoice.due_date ?? "");
  const [partnerName, setPartnerName] = useState(invoice.partner_name ?? "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  // The message box has always had one neutral tone, which is fine while every message means the
  // same thing: "this did not happen". The paid-status warning means the opposite — the money DID
  // happen — so printing it in the same grey box as a refusal would be the most expensive possible
  // ambiguity on this screen. This is the whole UI seam: one boolean, and the amber palette the
  // internal-draft banner below already uses. No new component, no new colour.
  const [msgWarn, setMsgWarn] = useState(false);

  const total = invoiceTotal(lines);
  const paid = sumPayments(payments);
  const due = balance(total, paid);
  const payStat = paymentStatus(total, paid);
  const setLine = (i: number, p: Partial<InvoiceLine>) => setLines((ls) => ls.map((l, k) => (k === i ? { ...l, ...p } : l)));

  // PACK-A — the "paid on" default was TWO defects in one line. It read the UTC day, so a
  // payment entered at 01:00 Baku was dated yesterday on a money record; and it read a clock
  // inside a "use client" render, which runs on the server and again in the browser, so the two
  // could disagree across Baku midnight and produce a React #418 on a money screen. The day now
  // arrives from the server. The field itself stays fully editable — this is a SEED, not a lock.
  const [pay, setPay] = useState({ amount: "", paidOn: today, method: "bank", reference: "", note: "" });
  async function recordPayment() {
    setBusy(true); setMsg(null); setMsgWarn(false);
    try {
      // The action RETURNS the warning rather than throwing it, so this whole block still runs:
      // the payment landed, so the form must clear and the list must refresh exactly as before.
      // Only the message differs. If this ever moves back inside a catch, the operator would be
      // left staring at their own un-cleared amount — the state that invites pressing again.
      const warning = await addPayment(invoice.id, { amount: parseFloat(pay.amount) || 0, paidOn: pay.paidOn, method: pay.method, reference: pay.reference, note: pay.note });
      setPay({ amount: "", paidOn: today, method: "bank", reference: "", note: "" });
      if (warning) { setMsg(warning); setMsgWarn(true); }
      router.refresh();
    } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  }
  async function void_(id: string) {
    if (typeof window !== "undefined" && !window.confirm("Void this payment? The invoice balance will be recalculated.")) return;
    setBusy(true); setMsg(null); setMsgWarn(false);
    try { const warning = await voidPayment(id, invoice.id); if (warning) { setMsg(warning); setMsgWarn(true); } router.refresh(); }
    catch (e) { setMsg(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  }

  async function save() {
    setBusy(true); setMsg(null); setMsgWarn(false);
    try { await updateInvoice(invoice.id, { lines, notes, dueDate: dueDate || null, partnerName }); setMsg("Saved ✓"); router.refresh(); }
    catch (e) { setMsg(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  }
  async function status(to: string) {
    setBusy(true); setMsg(null); setMsgWarn(false);
    try { await setInvoiceStatus(invoice.id, to); router.refresh(); }
    catch (e) { setMsg(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  }
  async function cancel_() {
    const reason = typeof window !== "undefined" ? window.prompt("Cancel this invoice? Enter the reason (required — it is recorded in the audit log):") : "";
    if (reason === null) return;            // user dismissed
    if (!reason.trim()) { setMsg("A cancellation reason is required."); setMsgWarn(false); return; }
    setBusy(true); setMsg(null); setMsgWarn(false);
    try { await cancelInvoice(invoice.id, invoice.reservation_id, reason); router.refresh(); }
    catch (e) { setMsg(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  }
  async function reissue() {
    setBusy(true); setMsg(null); setMsgWarn(false);
    try { const newId = await createInvoiceForReservation(invoice.reservation_id); router.push(`/invoices/${newId}`); }
    catch (e) { setMsg(e instanceof Error ? e.message : String(e)); setBusy(false); }
  }

  return (
    <main className="min-h-screen bg-slate-100 p-6 print:bg-white print:p-0">
      <style>{`@media print { .no-print{display:none!important} @page{margin:14mm} body{background:#fff} }`}</style>

      <div className="mx-auto mb-3 flex max-w-3xl items-center justify-between no-print">
        <Link href="/reservations" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">← Reservations</Link>
        <div className="flex items-center gap-2">
          <span className={`rounded px-2 py-0.5 text-xs font-bold capitalize ${statusBadge[invoice.status]}`}>{invoice.status}</span>
          {editable && <button onClick={save} disabled={busy} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7] disabled:opacity-50">{busy ? "…" : "Save"}</button>}
          {amf && (NEXT[invoice.status] ?? []).map((s) => (
            <button key={s} onClick={() => status(s)} disabled={busy} className="rounded-lg bg-[#16a9c7] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#1391ab] disabled:opacity-50">Mark {s}</button>
          ))}
          {amf && (invoice.status === "draft" || invoice.status === "sent") && (
            <button onClick={cancel_} disabled={busy} className="rounded-lg border border-red-200 px-3 py-1.5 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50">Cancel…</button>
          )}
          {amf && invoice.status === "cancelled" && (
            <button onClick={reissue} disabled={busy} className="rounded-lg bg-[#16a9c7] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#1391ab] disabled:opacity-50">{busy ? "…" : "Re-issue invoice"}</button>
          )}
          <button onClick={() => window.print()} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">Print / PDF</button>
        </div>
      </div>
      {msg && <div role={msgWarn ? "status" : undefined} className={`mx-auto mb-3 max-w-3xl rounded-lg border px-3 py-2 text-sm no-print ${msgWarn ? "border-amber-200 bg-amber-50 font-medium text-amber-800" : "border-slate-200 bg-white text-slate-700"}`}>{msg}</div>}
      {invoice.status !== "cancelled" && String(invoice.number).startsWith("INV-") && (
        <div className="mx-auto mb-3 max-w-3xl rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 no-print">
          <b>Internal draft number.</b> This invoice has a generic <span className="font-mono">INV-</span> number and <b>cannot be sent</b>.
          Link a partner with a valid 2–5 character code (A–Z/0–9) to the reservation and re-issue to get a partner number like <span className="font-mono">WGN-2706-03</span>.
        </div>
      )}
      {invoice.status === "cancelled" && (
        <div className="mx-auto mb-3 max-w-3xl rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 no-print">
          <b>Cancelled.</b> {String(invoice.cancel_reason ?? "") || "No reason recorded."} Use <b>Re-issue invoice</b> to create a corrected one for this reservation.
        </div>
      )}

      <article className="mx-auto max-w-3xl rounded-xl bg-white p-10 text-[13px] text-slate-800 shadow-sm print:rounded-none print:shadow-none">
        <header className="mb-6 flex items-start justify-between border-b border-slate-200 pb-4">
          <div>
            {BRAND.logo && <img src={BRAND.logo} alt="" className="mb-1 h-12 object-contain" />}
            <div className="text-2xl font-extrabold tracking-tight text-[#1b2c46]">{BRAND.name}</div>
            <div className="text-xs text-slate-500">{BRAND.tagline}</div>
            <div className="mt-1 text-xs text-slate-500">{BRAND.contact}</div>
          </div>
          <div className="text-right">
            <div className="text-sm font-bold uppercase tracking-widest text-[#0c6f84]">Invoice</div>
            <div className="font-mono text-xs text-slate-600">{invoice.number}</div>
            {String(invoice.number).startsWith("INV-") && (
              <div className="mt-0.5 inline-block rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 no-print">internal number — not sendable</div>
            )}
            <div className="text-xs text-slate-500">Issued {fmtDate(invoice.issue_date)}</div>
          </div>
        </header>

        <section className="mb-5 grid grid-cols-2 gap-y-1 text-sm">
          <div>
            <div className="text-xs uppercase text-slate-500">Bill to</div>
            {editable
              ? <input value={partnerName} onChange={(e) => setPartnerName(e.target.value)} placeholder="Partner name" className="w-full rounded border border-slate-300 px-2 py-1 text-sm no-print" />
              : null}
            <div className={editable ? "print-only hidden print:block font-bold" : "font-bold"}>{partnerName || "—"}</div>
            {editable && <div className="hidden font-bold print:block">{partnerName || "—"}</div>}
          </div>
          <div className="text-right">
            <div className="text-xs uppercase text-slate-500">Reservation</div>
            <div className="font-mono text-xs">{reservation?.code ?? "—"}</div>
            <div className="text-xs text-slate-500">{fmtDate(reservation?.start_date)} → {fmtDate(reservation?.end_date)}</div>
            <div className="mt-1 text-xs">
              <span className="text-slate-500">Due: </span>
              {editable
                ? <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="rounded border border-slate-300 px-1 py-0.5 text-xs no-print" />
                : null}
              <span className={editable ? "hidden print:inline" : ""}>{fmtDate(dueDate || null)}</span>
            </div>
          </div>
        </section>

        {/* lines */}
        <table className="w-full border-collapse text-sm">
          <thead><tr className="border-b border-slate-300 text-left text-xs uppercase text-slate-500">
            <th className="py-1.5">Description</th><th className="w-20 text-right">Qty</th><th className="w-28 text-right">Unit price</th><th className="w-28 text-right">Amount</th>{editable && <th className="w-6 no-print"></th>}</tr></thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={i} className="border-b border-slate-100 align-top">
                <td className="py-1.5 pr-2">
                  {editable
                    ? <input value={l.description} onChange={(e) => setLine(i, { description: e.target.value })} className="w-full rounded border border-slate-300 px-2 py-1 text-sm no-print" />
                    : null}
                  <span className={editable ? "hidden print:inline" : ""}>{l.description}</span>
                </td>
                <td className="text-right">
                  {editable ? <input type="number" step="any" value={l.qty} onChange={(e) => setLine(i, { qty: parseFloat(e.target.value) || 0 })} className="w-16 rounded border border-slate-300 px-1 py-1 text-right text-sm tabular-nums no-print" /> : null}
                  <span className={editable ? "hidden print:inline" : "tabular-nums"}>{l.qty}</span>
                </td>
                <td className="text-right">
                  {editable ? <input type="number" step="any" value={l.unitPrice} onChange={(e) => setLine(i, { unitPrice: parseFloat(e.target.value) || 0 })} className="w-24 rounded border border-slate-300 px-1 py-1 text-right text-sm tabular-nums no-print" /> : null}
                  <span className={editable ? "hidden print:inline" : "tabular-nums"}>{l.unitPrice.toLocaleString("en-US", { minimumFractionDigits: 2 })}</span>
                </td>
                <td className="text-right font-medium tabular-nums">{money(lineAmount(l))}</td>
                {editable && <td className="text-right no-print"><button onClick={() => setLines((ls) => ls.filter((_, k) => k !== i))} className="text-slate-400 hover:text-red-600">✕</button></td>}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-slate-300"><td colSpan={3} className="py-2 text-right font-bold uppercase text-slate-500">Total</td><td className="py-2 text-right text-lg font-extrabold text-[#1b2c46] tabular-nums">{money(total)}</td>{editable && <td className="no-print"></td>}</tr>
            {paid > 0 && <tr><td colSpan={3} className="py-0.5 text-right text-slate-500">Paid</td><td className="py-0.5 text-right tabular-nums text-emerald-700">− {money(paid)}</td>{editable && <td className="no-print"></td>}</tr>}
            <tr><td colSpan={3} className="py-1 text-right font-bold uppercase text-slate-500">Balance due</td><td className={`py-1 text-right text-base font-extrabold tabular-nums ${due <= 0 ? "text-emerald-700" : "text-[#1b2c46]"}`}>{money(due)}</td>{editable && <td className="no-print"></td>}</tr>
          </tfoot>
        </table>
        {editable && <button onClick={() => setLines((ls) => [...ls, { description: "", qty: 1, unitPrice: 0 }])} className="mt-2 rounded-lg border border-dashed border-slate-300 px-3 py-1 text-xs font-semibold text-slate-600 hover:border-[#16a9c7] no-print">+ Add line</button>}

        <section className="mt-5">
          <div className="text-xs uppercase text-slate-500">Notes / payment terms</div>
          {editable
            ? <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="Bank details, payment terms…" className="mt-1 w-full rounded border border-slate-300 px-2 py-1 text-sm no-print" />
            : null}
          <div className={editable ? "hidden whitespace-pre-wrap print:block" : "whitespace-pre-wrap"}>{notes}</div>
        </section>

        {/* P1-A4.3 — signature/stamp block (owner Q7/Q8): rendered ONLY when the RESOLVED brand
            has showStamp + a valid URL (fail-safe shouldRenderStamp — enabled+empty/invalid keeps
            the invoice exactly as today: no block, no broken image). Same brand.stamp as the Voucher.
            Presentational only — no effect on lines/totals/payments. */}
        {shouldRenderStamp(BRAND) && (
          <section className="mt-8 flex justify-end">
            <div className="text-right">
              <img src={BRAND.stamp} alt="Company stamp" className="ml-auto block max-h-[90px] object-contain" />
              <div className="mt-1 border-t border-slate-300 pt-1 text-xs text-slate-500">Authorised signature &amp; stamp</div>
            </div>
          </section>
        )}

        <footer className="mt-8 border-t border-slate-200 pt-3 text-center text-xs text-slate-400">{BRAND.name} · {BRAND.tagline}</footer>
      </article>

      {/* PAYMENTS (screen only) */}
      <section className="no-print mx-auto mt-4 max-w-3xl rounded-xl bg-white p-6 text-sm shadow-sm">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Payments</h2>
          <span className={`rounded px-2 py-0.5 text-xs font-bold capitalize ${due <= 0 && paid > 0 ? "bg-emerald-100 text-emerald-700" : paid > 0 ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-600"}`}>{payStat} · {money(due)} due</span>
        </div>
        <table className="w-full text-sm">
          <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-600"><th className="py-1">Date</th><th>Method</th><th>Reference</th><th className="text-right">Amount</th><th></th></tr></thead>
          <tbody>
            {payments.map((p) => (
              <tr key={p.id} className={`border-t border-slate-100 ${p.voided ? "text-slate-400 line-through" : "text-slate-800"}`}>
                <td className="py-1.5">{p.paid_on}</td>
                <td>{p.method ?? "—"}</td>
                <td className="text-xs">{p.reference ?? "—"}</td>
                <td className="text-right tabular-nums">{money(Number(p.amount))}</td>
                <td className="text-right">{!p.voided && amf && <button onClick={() => void_(p.id)} disabled={busy} className="text-xs text-slate-400 hover:text-red-600">void</button>}</td>
              </tr>
            ))}
            {payments.length === 0 && <tr><td colSpan={5} className="py-3 text-center text-slate-400">No payments recorded.</td></tr>}
          </tbody>
        </table>

        {invoice.status !== "cancelled" && !canRecordPayment && (
          <div className="mt-3 border-t border-slate-100 pt-3 text-xs text-slate-500">🔒 Tour has started — only Admin/Master/Finance can record payments now.</div>
        )}
        {invoice.status !== "cancelled" && canRecordPayment && (
          <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-slate-100 pt-3">
            <label className="text-xs text-slate-600">Amount<input type="number" step="any" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} className="block w-28 rounded border border-slate-300 px-2 py-1 text-right text-sm tabular-nums" /></label>
            <label className="text-xs text-slate-600">Date<input type="date" value={pay.paidOn} onChange={(e) => setPay({ ...pay, paidOn: e.target.value })} className="block rounded border border-slate-300 px-2 py-1 text-sm" /></label>
            <label className="text-xs text-slate-600">Method<select value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value })} className="block w-28 rounded border border-slate-300 px-2 py-1 text-sm"><option>bank</option><option>cash</option><option>card</option><option>other</option></select></label>
            <label className="text-xs text-slate-600">Reference<input value={pay.reference} onChange={(e) => setPay({ ...pay, reference: e.target.value })} className="block w-40 rounded border border-slate-300 px-2 py-1 text-sm" /></label>
            <button onClick={recordPayment} disabled={busy || !(parseFloat(pay.amount) > 0)} className="rounded-lg bg-[#16a9c7] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1391ab] disabled:opacity-50">{busy ? "…" : "Record payment"}</button>
          </div>
        )}
      </section>
    </main>
  );
}
