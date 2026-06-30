"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  type QuotationStatus, QUOTATION_LABEL, nextQuotationStatuses, canConvert,
} from "@/lib/quote/status";
import {
  effectiveStatus, isOverdue, kpiCounts, winRate, overdueCount, type PipelineQuote,
} from "@/lib/quote/pipeline";
import { setQuotationStatus, convertToReservation, setQuotationDates } from "../quote/actions";

type Row = {
  id: string; title: string; partner_name: string | null; market: string;
  start_date: string | null; end_date: string | null; status: QuotationStatus;
  version: number; created_at: string; from_pp: number | null; value: number | null;
  valid_until: string | null; follow_up_date: string | null; sent_at: string | null;
  reservation_code: string | null;
};

const badge = (s: QuotationStatus) => ({
  draft: "bg-slate-100 text-slate-700", sent: "bg-sky-100 text-sky-700",
  follow_up: "bg-amber-100 text-amber-800", revised: "bg-violet-100 text-violet-700",
  won: "bg-emerald-100 text-emerald-700", lost: "bg-red-100 text-red-700",
  expired: "bg-zinc-200 text-zinc-600",
}[s]);

const usd = (x: number | null) => (x != null ? "$" + Math.round(x).toLocaleString("en-US") : "—");
const KPI_ORDER: QuotationStatus[] = ["draft", "sent", "follow_up", "revised", "won", "lost", "expired"];

export default function QuotationsClient({ rows, today }: { rows: Row[]; today: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [fStatus, setFStatus] = useState<QuotationStatus | "">("");
  const [fPartner, setFPartner] = useState("");
  const [q, setQ] = useState("");

  async function run(id: string, fn: () => Promise<unknown>, okMsg: string) {
    setBusy(id); setMsg(null);
    try { await fn(); setMsg(okMsg); router.refresh(); }
    catch (e) { setMsg(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(null); }
  }

  const pq = (r: Row): PipelineQuote => ({ status: r.status, validUntil: r.valid_until, followUpDate: r.follow_up_date });
  const counts = useMemo(() => kpiCounts(rows.map(pq), today), [rows, today]);
  const wr = useMemo(() => winRate(rows.map(pq), today), [rows, today]);
  const overdue = useMemo(() => overdueCount(rows.map(pq), today), [rows, today]);
  const partners = useMemo(() => [...new Set(rows.map((r) => r.partner_name).filter((p): p is string => !!p))].sort(), [rows]);

  const filtered = useMemo(() => rows.filter((r) => {
    const eff = effectiveStatus(pq(r), today);
    if (fStatus && eff !== fStatus) return false;
    if (fPartner && r.partner_name !== fPartner) return false;
    if (q && !((r.title ?? "").toLowerCase().includes(q.toLowerCase()) || (r.partner_name ?? "").toLowerCase().includes(q.toLowerCase()))) return false;
    return true;
  }), [rows, fStatus, fPartner, q, today]);

  return (
    <main className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-6xl space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <img src="/karven-logo.png" alt="KARVEN" className="mb-1 h-8 object-contain" />
            <h1 className="text-2xl font-bold text-[#1b2c46]">Quotation Pipeline</h1>
            <p className="text-sm text-slate-600">Track every offer Draft → Sent → Follow-up → Revised → Won / Lost / Expired. <b>Won</b> converts to a reservation.</p>
          </div>
          <div className="flex gap-2">
            <Link href="/quote" className="rounded-lg bg-[#16a9c7] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#1391ab]">+ New quotation</Link>
            <Link href="/reservations" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">Reservations</Link>
            <Link href="/dashboard" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">← Dashboard</Link>
          </div>
        </div>

        {/* KPI tiles — click a status to filter; click again to clear */}
        <div className="flex flex-wrap gap-2">
          {KPI_ORDER.map((s) => (
            <button key={s} onClick={() => setFStatus(fStatus === s ? "" : s)}
              className={`min-w-[92px] rounded-xl border bg-white px-3 py-2 text-left shadow-sm ${fStatus === s ? "border-[#16a9c7] ring-1 ring-[#16a9c7]" : "border-slate-200 hover:border-[#16a9c7]"}`}>
              <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{QUOTATION_LABEL[s]}</div>
              <div className="text-lg font-extrabold tabular-nums text-[#1b2c46]">{counts[s]}</div>
            </button>
          ))}
          <div className="min-w-[92px] rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 shadow-sm">
            <div className="text-[10px] font-bold uppercase tracking-wide text-amber-700">Follow-up overdue</div>
            <div className="text-lg font-extrabold tabular-nums text-amber-700">{overdue}</div>
          </div>
          <div className="min-w-[92px] rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 shadow-sm">
            <div className="text-[10px] font-bold uppercase tracking-wide text-emerald-700">Win rate</div>
            <div className="text-lg font-extrabold tabular-nums text-emerald-700">{wr == null ? "—" : `${wr}%`}</div>
          </div>
        </div>

        {msg && <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700">{msg}</div>}

        <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-2.5">
            <span className="text-xs text-slate-500">{filtered.length} of {rows.length}</span>
            <div className="flex-1" />
            <select value={fStatus} onChange={(e) => setFStatus(e.target.value as QuotationStatus | "")} className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-700 focus:border-[#16a9c7] focus:outline-none">
              <option value="">Status: all</option>
              {KPI_ORDER.map((s) => <option key={s} value={s}>{QUOTATION_LABEL[s]}</option>)}
            </select>
            <select value={fPartner} onChange={(e) => setFPartner(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-700 focus:border-[#16a9c7] focus:outline-none">
              <option value="">Partner: all</option>
              {partners.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search…" className="w-40 rounded-lg border border-slate-300 px-2 py-1.5 text-sm focus:border-[#16a9c7] focus:outline-none" />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wide text-slate-600">
                  <th className="px-4 py-2" scope="col">Quotation</th><th scope="col">Partner</th><th scope="col">Dates</th>
                  <th className="text-right" scope="col">Value</th><th scope="col">Sent</th>
                  <th scope="col">Status</th><th scope="col">Follow-up</th><th scope="col">Change to</th><th scope="col">Result</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((r) => {
                  const eff = effectiveStatus(pq(r), today);
                  const over = isOverdue(pq(r), today);
                  const nexts = nextQuotationStatuses(r.status);
                  const active = eff === "sent" || eff === "follow_up" || eff === "revised";
                  return (
                    <tr key={r.id} className="border-t border-slate-100 align-middle text-slate-800">
                      <td className="px-4 py-2 font-medium text-[#1b2c46]">
                        <Link href={`/quote?from=${r.id}`} className="text-[#0c6f84] hover:underline">{r.title}</Link>
                        <span className="ml-1 text-xs text-slate-400">v{r.version}</span>
                        <Link href={`/quotations/${r.id}/sales-itinerary`} className="ml-2 text-xs text-slate-400 hover:text-[#0c6f84] hover:underline">doc ↗</Link>
                      </td>
                      <td>{r.partner_name ?? "—"}</td>
                      <td className="text-xs">{r.start_date ?? "—"}{r.end_date ? `→${r.end_date}` : ""}</td>
                      <td className="text-right tabular-nums">{usd(r.value)}</td>
                      <td className="text-xs text-slate-500">{r.sent_at ?? "—"}</td>
                      <td><span className={`rounded px-2 py-0.5 text-xs font-bold ${badge(eff)}`}>{QUOTATION_LABEL[eff]}</span></td>
                      <td>
                        {active ? (
                          <span className="flex items-center gap-1">
                            <input type="date" defaultValue={r.follow_up_date ?? ""} disabled={busy === r.id}
                              onChange={(e) => run(r.id, () => setQuotationDates(r.id, { followUpDate: e.target.value || null }), "Follow-up date updated.")}
                              className={`rounded border px-1.5 py-1 text-xs ${over ? "border-red-300 text-red-700" : "border-slate-300 text-slate-700"}`} />
                            {over && <span className="text-[11px] font-bold text-red-600">overdue</span>}
                          </span>
                        ) : <span className="text-xs text-slate-400">—</span>}
                      </td>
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
                        {r.reservation_code ? (
                          <span className="text-xs font-semibold text-emerald-700">→ {r.reservation_code}</span>
                        ) : canConvert(r.status) ? (
                          <button disabled={busy === r.id}
                            onClick={() => run(r.id, () => convertToReservation(r.id), "Converted → reservation created (Won).")}
                            className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
                            {busy === r.id ? "…" : "Convert →"}
                          </button>
                        ) : <span className="text-xs text-slate-400">{r.status === "lost" ? "lost" : "—"}</span>}
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && <tr><td colSpan={9} className="py-8 text-center text-slate-400">No quotations match.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
        <p className="pb-6 text-center text-xs text-slate-400">Status is editable inline; <b>Won</b> converts to a reservation. An offer past its validity, not Won/Lost, shows as <b>Expired</b>. Office users see only their office&rsquo;s quotations (enforced server-side).</p>
      </div>
    </main>
  );
}
