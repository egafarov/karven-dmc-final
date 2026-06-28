"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  type QuotationStatus, QUOTATION_LABEL, nextQuotationStatuses, canConvert,
} from "@/lib/quote/status";
import { setQuotationStatus, convertToReservation } from "../quote/actions";

type Row = {
  id: string; title: string; partner_name: string | null; market: string;
  start_date: string | null; end_date: string | null; status: QuotationStatus;
  version: number; created_at: string; from_pp: number | null;
};

const badge = (s: QuotationStatus) => {
  const map: Record<QuotationStatus, string> = {
    draft: "bg-slate-100 text-slate-700", sent: "bg-sky-100 text-sky-700",
    follow_up: "bg-amber-100 text-amber-800", revised: "bg-violet-100 text-violet-700",
    won: "bg-emerald-100 text-emerald-700", lost: "bg-red-100 text-red-700",
    expired: "bg-zinc-200 text-zinc-600",
  };
  return map[s];
};

export default function QuotationsClient({ rows }: { rows: Row[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  async function run(id: string, fn: () => Promise<unknown>, okMsg: string) {
    setBusy(id); setMsg(null);
    try { await fn(); setMsg(okMsg); router.refresh(); }
    catch (e) { setMsg(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(null); }
  }

  return (
    <main className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-6xl space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-xs font-extrabold tracking-[0.25em] text-[#1b2c46]">KARVEN</div>
            <h1 className="text-2xl font-bold text-[#1b2c46]">Quotations</h1>
            <p className="text-sm text-slate-600">Saved calculations. Converting one marks it <b>Won</b> and opens a reservation.</p>
          </div>
          <div className="flex gap-2">
            <Link href="/quote" className="rounded-lg bg-[#16a9c7] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#1391ab]">+ New quotation</Link>
            <Link href="/reservations" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">Reservations</Link>
            <Link href="/dashboard" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">← Dashboard</Link>
          </div>
        </div>

        {msg && <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700">{msg}</div>}

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wide text-slate-600">
                  <th className="py-2" scope="col">Title</th><th scope="col">Partner</th><th scope="col">Dates</th>
                  <th scope="col">Market</th><th className="text-right" scope="col">From /pp</th>
                  <th scope="col">Status</th><th scope="col">Change to</th><th scope="col">Action</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const fromPp = r.from_pp;
                  const nexts = nextQuotationStatuses(r.status);
                  return (
                    <tr key={r.id} className="border-t border-slate-100 align-middle text-slate-800">
                      <td className="py-2 font-medium text-[#1b2c46]">
                        <Link href={`/quote?from=${r.id}`} className="text-[#0c6f84] hover:underline">{r.title}</Link>
                        <span className="ml-1 text-xs text-slate-400">v{r.version}</span>
                        <Link href={`/quotations/${r.id}/sales-itinerary`} className="ml-2 text-xs text-slate-400 hover:text-[#0c6f84] hover:underline">document ↗</Link>
                      </td>
                      <td>{r.partner_name ?? "—"}</td>
                      <td className="text-xs">{r.start_date ?? "—"}{r.end_date ? `→${r.end_date}` : ""}</td>
                      <td className="capitalize">{r.market}</td>
                      <td className="text-right tabular-nums">{fromPp != null ? `$${fromPp.toLocaleString("en-US")}` : "—"}</td>
                      <td><span className={`rounded px-2 py-0.5 text-xs font-bold ${badge(r.status)}`}>{QUOTATION_LABEL[r.status]}</span></td>
                      <td>
                        {nexts.length > 0 ? (
                          <select defaultValue="" disabled={busy === r.id}
                            onChange={(e) => { const v = e.target.value as QuotationStatus; if (v) run(r.id, () => setQuotationStatus(r.id, v), `Status → ${QUOTATION_LABEL[v]}`); }}
                            className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700">
                            <option value="">—</option>
                            {nexts.map((s) => <option key={s} value={s}>{QUOTATION_LABEL[s]}</option>)}
                          </select>
                        ) : <span className="text-xs text-slate-400">—</span>}
                      </td>
                      <td>
                        {canConvert(r.status) ? (
                          <button disabled={busy === r.id}
                            onClick={() => run(r.id, () => convertToReservation(r.id), "Converted → reservation created (Won).")}
                            className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
                            {busy === r.id ? "…" : "Convert → reservation"}
                          </button>
                        ) : <span className="text-xs text-slate-400">{r.status === "won" ? "won" : "—"}</span>}
                      </td>
                    </tr>
                  );
                })}
                {rows.length === 0 && <tr><td colSpan={8} className="py-8 text-center text-slate-400">No quotations yet. Build one on the Quotation screen and Save it.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </main>
  );
}
