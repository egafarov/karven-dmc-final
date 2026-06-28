"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  type ReservationStatus, RESERVATION_LABEL, nextReservationStatuses, shouldArchive,
} from "@/lib/quote/status";
import { optionReleaseStatus } from "@/lib/reservation/option";
import { setReservationStatus } from "../quote/actions";
import { createInvoiceForReservation } from "../invoices/actions";

type Row = {
  id: string; code: string; title: string; partner_name: string | null; market: string;
  start_date: string | null; end_date: string | null; status: ReservationStatus; option_release_date: string | null; created_at: string;
};

const badge = (s: ReservationStatus) => {
  const map: Record<ReservationStatus, string> = {
    option: "bg-amber-100 text-amber-800", confirmed: "bg-sky-100 text-sky-700",
    in_operation: "bg-violet-100 text-violet-700", completed: "bg-emerald-100 text-emerald-700",
    cancelled: "bg-red-100 text-red-700", archived: "bg-zinc-200 text-zinc-600",
  };
  return map[s];
};

export default function ReservationsClient({ rows }: { rows: Row[] }) {
  const router = useRouter();
  const today = new Date().toISOString().slice(0, 10);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  async function run(id: string, to: ReservationStatus) {
    setBusy(id); setMsg(null);
    try { await setReservationStatus(id, to); setMsg(`Status → ${RESERVATION_LABEL[to]}`); router.refresh(); }
    catch (e) { setMsg(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(null); }
  }

  async function openInvoice(id: string) {
    setBusy(id); setMsg(null);
    try { const invId = await createInvoiceForReservation(id); router.push(`/invoices/${invId}`); }
    catch (e) { setMsg(e instanceof Error ? e.message : String(e)); setBusy(null); }
  }

  return (
    <main className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-6xl space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-xs font-extrabold tracking-[0.25em] text-[#1b2c46]">KARVEN</div>
            <h1 className="text-2xl font-bold text-[#1b2c46]">Reservations</h1>
            <p className="text-sm text-slate-600">Confirmed bookings. Cancelled ones keep their history (never deleted).</p>
          </div>
          <div className="flex gap-2">
            <Link href="/quotations" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">Quotations</Link>
            <Link href="/dashboard" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">← Dashboard</Link>
          </div>
        </div>

        {msg && <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700">{msg}</div>}

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wide text-slate-600">
                  <th className="py-2" scope="col">Code</th><th scope="col">Title</th><th scope="col">Partner</th>
                  <th scope="col">Dates</th><th scope="col">Status</th><th scope="col">Advance to</th><th scope="col">Documents</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const nexts = nextReservationStatuses(r.status);
                  const dueArchive = r.end_date ? shouldArchive(r.status, r.end_date, today) : false;
                  const opt = optionReleaseStatus(r.status, r.option_release_date, today);
                  return (
                    <tr key={r.id} className="border-t border-slate-100 align-middle text-slate-800">
                      <td className="py-2 font-mono text-xs font-semibold"><Link href={`/reservations/${r.id}`} className="text-[#0c6f84] hover:underline">{r.code}</Link></td>
                      <td className="font-medium">{r.title}</td>
                      <td>{r.partner_name ?? "—"}</td>
                      <td className="text-xs">{r.start_date ?? "—"}{r.end_date ? `→${r.end_date}` : ""}</td>
                      <td>
                        <span className={`rounded px-2 py-0.5 text-xs font-bold ${badge(r.status)}`}>{RESERVATION_LABEL[r.status]}</span>
                        {dueArchive && <span className="ml-1 rounded bg-zinc-200 px-1.5 py-0.5 text-[10px] font-bold text-zinc-600" title="Completed +14 days">due archive</span>}
                        {opt.state === "overdue" && <span className="ml-1 rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-700" title="Option release overdue">⛔ option overdue</span>}
                        {opt.state === "due_soon" && <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800" title="Option release soon">⚠ release {opt.daysLeft}d</span>}
                      </td>
                      <td>
                        {nexts.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {nexts.map((s) => (
                              <button key={s} disabled={busy === r.id} onClick={() => run(r.id, s)}
                                className={`rounded px-2 py-1 text-xs font-semibold disabled:opacity-50 ${s === "cancelled" ? "border border-red-200 text-red-700 hover:bg-red-50" : "border border-slate-300 text-slate-700 hover:border-[#16a9c7]"}`}>
                                {RESERVATION_LABEL[s]}
                              </button>
                            ))}
                          </div>
                        ) : <span className="text-xs text-slate-400">terminal</span>}
                      </td>
                      <td>
                        <div className="flex flex-col items-start">
                          <button disabled={busy === r.id} onClick={() => openInvoice(r.id)}
                            className="rounded px-2 py-0.5 text-xs font-semibold text-[#0c6f84] hover:underline disabled:opacity-50">
                            {busy === r.id ? "…" : "Invoice ↗"}
                          </button>
                          <Link href={`/reservations/${r.id}/voucher`} className="rounded px-2 py-0.5 text-xs font-semibold text-[#0c6f84] hover:underline">Voucher ↗</Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {rows.length === 0 && <tr><td colSpan={7} className="py-8 text-center text-slate-400">No reservations yet. Convert a quotation to create one.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </main>
  );
}
