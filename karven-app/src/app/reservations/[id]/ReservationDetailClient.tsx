"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { sumCostUSD, reservationPL, type FxTable } from "@/lib/reservation/pl";
import { createDefaultCostLines, addCostLine, updateCostLine, deleteCostLine } from "../costActions";

type Reservation = { id: string; code: string; title: string; partner_name: string | null; market: string; status: string; start_date: string | null; end_date: string | null };
type Cost = { id: string; supplier_id: string | null; category: string; description: string; amount: number; currency: string; status: string; cost_date: string | null };

const CATS = ["hotel", "transport", "restaurant", "guide", "entrance", "other"];
const STATUSES = ["pending", "confirmed", "cancelled"];
const inp = "rounded border border-slate-300 bg-white px-2 py-1 text-sm text-slate-800 focus:border-[#16a9c7] focus:outline-none focus:ring-1 focus:ring-[#16a9c7]";

export default function ReservationDetailClient(props: { reservation: Reservation; costs: Cost[]; fx: FxTable; revenueUSD: number; revenueSource: string }) {
  const router = useRouter();
  const r = props.reservation;
  const [lines, setLines] = useState<Cost[]>(props.costs.map((c) => ({ ...c, amount: Number(c.amount) })));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const activeLines = lines.filter((l) => l.status !== "cancelled");
  const costUSD = sumCostUSD(activeLines, props.fx);
  const pl = reservationPL(props.revenueUSD, costUSD);
  const usd = (x: number) => "USD " + x.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const setField = (i: number, patch: Partial<Cost>) => setLines((ls) => ls.map((l, k) => (k === i ? { ...l, ...patch } : l)));

  async function wrap(fn: () => Promise<unknown>) {
    setBusy(true); setMsg(null);
    try { await fn(); router.refresh(); } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  }
  const generate = () => wrap(async () => { const n = await createDefaultCostLines(r.id); setMsg(n ? `Drafted ${n} cost lines from the quotation.` : "Cost lines already exist."); });
  const saveLine = (l: Cost) => wrap(() => updateCostLine(l.id, r.id, { category: l.category, description: l.description, amount: Number(l.amount) || 0, currency: l.currency, status: l.status, cost_date: l.cost_date }));
  const add = () => wrap(() => addCostLine(r.id, { description: "New cost", amount: 0, currency: "USD", category: "other" }));
  const del = (id: string) => wrap(() => deleteCostLine(id, r.id));

  return (
    <main className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-5xl space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-xs font-extrabold tracking-[0.25em] text-[#1b2c46]">KARVEN</div>
            <h1 className="text-2xl font-bold text-[#1b2c46]">{r.title} <span className="font-mono text-sm text-slate-400">{r.code}</span></h1>
            <p className="text-sm text-slate-600">{r.partner_name ?? "—"} · {r.market} · {r.start_date ?? "—"}{r.end_date ? `→${r.end_date}` : ""} · <span className="capitalize">{r.status}</span></p>
          </div>
          <div className="flex gap-2">
            <Link href={`/reservations/${r.id}/voucher`} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">Voucher</Link>
            <Link href="/reservations" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">← Reservations</Link>
          </div>
        </div>

        {msg && <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700">{msg}</div>}

        {/* P&L */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Reservation P&amp;L (USD)</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Revenue" value={usd(pl.revenue)} hint={`from ${props.revenueSource}`} />
            <Stat label="Supplier cost" value={usd(pl.cost)} hint={`${activeLines.length} lines`} />
            <Stat label="Profit" value={usd(pl.profit)} hintColor={pl.profit < 0 ? "text-red-600" : "text-emerald-700"} />
            <Stat label="Margin" value={`${pl.marginPct}%`} hintColor={pl.marginPct < 10 ? "text-amber-600" : "text-emerald-700"} />
          </div>
          <p className="mt-2 text-xs text-slate-500">Costs converted to USD at the quotation&apos;s FX snapshot. Commissions and penalties are not yet included.</p>
        </section>

        {/* COST LINES */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Supplier cost lines</h2>
            {lines.length === 0 && <button onClick={generate} disabled={busy} className="rounded-lg bg-[#16a9c7] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#1391ab] disabled:opacity-50">Draft from quotation</button>}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-600">
                <th className="py-1.5" scope="col">Category</th><th scope="col">Description</th><th className="text-right" scope="col">Amount</th><th scope="col">Cur</th><th className="text-right" scope="col">USD</th><th scope="col">Status</th><th></th></tr></thead>
              <tbody>
                {lines.map((l, i) => (
                  <tr key={l.id} className={`border-t border-slate-100 ${l.status === "cancelled" ? "opacity-50" : ""}`}>
                    <td className="py-1.5 pr-2"><select value={l.category} onChange={(e) => setField(i, { category: e.target.value })} className={inp + " w-28"}>{CATS.map((c) => <option key={c}>{c}</option>)}</select></td>
                    <td className="pr-2"><input value={l.description} onChange={(e) => setField(i, { description: e.target.value })} className={inp + " w-full"} /></td>
                    <td><input type="number" step="any" value={l.amount} onChange={(e) => setField(i, { amount: parseFloat(e.target.value) || 0 })} className={inp + " w-24 text-right tabular-nums"} /></td>
                    <td><input value={l.currency} onChange={(e) => setField(i, { currency: e.target.value })} className={inp + " w-16"} /></td>
                    <td className="text-right tabular-nums text-slate-500">{(Number(l.amount) / (props.fx[l.currency] ?? 1)).toLocaleString("en-US", { maximumFractionDigits: 0 })}</td>
                    <td><select value={l.status} onChange={(e) => setField(i, { status: e.target.value })} className={inp + " w-28"}>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select></td>
                    <td className="whitespace-nowrap text-right">
                      <button onClick={() => saveLine(l)} disabled={busy} className="rounded px-1.5 py-0.5 text-xs font-semibold text-[#0c6f84] hover:underline disabled:opacity-50">save</button>
                      <button onClick={() => del(l.id)} disabled={busy} className="ml-1 text-xs text-slate-400 hover:text-red-600">✕</button>
                    </td>
                  </tr>
                ))}
                {lines.length === 0 && <tr><td colSpan={7} className="py-4 text-center text-slate-400">No cost lines yet. Draft from the quotation or add manually.</td></tr>}
              </tbody>
              <tfoot><tr className="border-t-2 border-slate-300"><td colSpan={4} className="py-2 text-right font-bold uppercase text-slate-500">Total cost (USD)</td><td className="py-2 text-right font-extrabold text-[#1b2c46] tabular-nums">{usd(costUSD)}</td><td colSpan={2}></td></tr></tfoot>
            </table>
          </div>
          <button onClick={add} disabled={busy} className="mt-3 rounded-lg border border-dashed border-slate-300 px-3 py-1 text-xs font-semibold text-slate-600 hover:border-[#16a9c7] disabled:opacity-50">+ Add cost line</button>
        </section>
      </div>
    </main>
  );
}

function Stat({ label, value, hint, hintColor }: { label: string; value: string; hint?: string; hintColor?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</div>
      <div className={`text-lg font-bold tabular-nums ${hintColor ?? "text-[#1b2c46]"}`}>{value}</div>
      {hint && <div className="text-[11px] text-slate-500">{hint}</div>}
    </div>
  );
}
