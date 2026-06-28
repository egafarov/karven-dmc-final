"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type InvoiceLine, lineAmount, invoiceTotal } from "@/lib/invoice/lines";
import { updateInvoice, setInvoiceStatus } from "../actions";

const BRAND = { name: "MICE&Travel", tagline: "Incoming DMC · Azerbaijan & Georgia", contact: "sales@miceandtravel.example · +994 …" };

type Invoice = Record<string, unknown> & { id: string; number: string; status: string; currency: string; partner_name: string | null; issue_date: string; due_date: string | null; lines: InvoiceLine[]; notes: string | null; reservation_id: string };
type Res = { code: string; start_date: string | null; end_date: string | null } | null;

const fmtDate = (s?: string | null) => s ? new Date(s + "T00:00:00Z").toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }) : "—";
const statusBadge: Record<string, string> = { draft: "bg-slate-100 text-slate-700", sent: "bg-sky-100 text-sky-700", paid: "bg-emerald-100 text-emerald-700", cancelled: "bg-red-100 text-red-700" };
const NEXT: Record<string, string[]> = { draft: ["sent", "cancelled"], sent: ["paid", "cancelled"], paid: [], cancelled: [] };

export default function InvoiceClient({ invoice, reservation }: { invoice: Invoice; reservation: Res }) {
  const router = useRouter();
  const editable = invoice.status === "draft";
  const cur = invoice.currency || "USD";
  const money = (x: number) => `${cur} ${x.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const [lines, setLines] = useState<InvoiceLine[]>(Array.isArray(invoice.lines) ? invoice.lines : []);
  const [notes, setNotes] = useState(invoice.notes ?? "");
  const [dueDate, setDueDate] = useState(invoice.due_date ?? "");
  const [partnerName, setPartnerName] = useState(invoice.partner_name ?? "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const total = invoiceTotal(lines);
  const setLine = (i: number, p: Partial<InvoiceLine>) => setLines((ls) => ls.map((l, k) => (k === i ? { ...l, ...p } : l)));

  async function save() {
    setBusy(true); setMsg(null);
    try { await updateInvoice(invoice.id, { lines, notes, dueDate: dueDate || null, partnerName }); setMsg("Saved ✓"); router.refresh(); }
    catch (e) { setMsg(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  }
  async function status(to: string) {
    setBusy(true); setMsg(null);
    try { await setInvoiceStatus(invoice.id, to); router.refresh(); }
    catch (e) { setMsg(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  }

  return (
    <main className="min-h-screen bg-slate-100 p-6 print:bg-white print:p-0">
      <style>{`@media print { .no-print{display:none!important} @page{margin:14mm} body{background:#fff} }`}</style>

      <div className="mx-auto mb-3 flex max-w-3xl items-center justify-between no-print">
        <Link href="/reservations" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">← Reservations</Link>
        <div className="flex items-center gap-2">
          <span className={`rounded px-2 py-0.5 text-xs font-bold capitalize ${statusBadge[invoice.status]}`}>{invoice.status}</span>
          {editable && <button onClick={save} disabled={busy} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7] disabled:opacity-50">{busy ? "…" : "Save"}</button>}
          {(NEXT[invoice.status] ?? []).map((s) => (
            <button key={s} onClick={() => status(s)} disabled={busy} className={`rounded-lg px-3 py-1.5 text-sm font-semibold disabled:opacity-50 ${s === "cancelled" ? "border border-red-200 text-red-700 hover:bg-red-50" : "bg-[#16a9c7] text-white hover:bg-[#1391ab]"}`}>Mark {s}</button>
          ))}
          <button onClick={() => window.print()} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">Print / PDF</button>
        </div>
      </div>
      {msg && <div className="mx-auto mb-3 max-w-3xl rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 no-print">{msg}</div>}

      <article className="mx-auto max-w-3xl rounded-xl bg-white p-10 text-[13px] text-slate-800 shadow-sm print:rounded-none print:shadow-none">
        <header className="mb-6 flex items-start justify-between border-b border-slate-200 pb-4">
          <div>
            <div className="text-2xl font-extrabold tracking-tight text-[#1b2c46]">{BRAND.name}</div>
            <div className="text-xs text-slate-500">{BRAND.tagline}</div>
            <div className="mt-1 text-xs text-slate-500">{BRAND.contact}</div>
          </div>
          <div className="text-right">
            <div className="text-sm font-bold uppercase tracking-widest text-[#0c6f84]">Invoice</div>
            <div className="font-mono text-xs text-slate-600">{invoice.number}</div>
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

        <footer className="mt-8 border-t border-slate-200 pt-3 text-center text-xs text-slate-400">{BRAND.name} · {BRAND.tagline}</footer>
      </article>
    </main>
  );
}
