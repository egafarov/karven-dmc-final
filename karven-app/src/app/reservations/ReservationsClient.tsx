"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import PageHeader from "@/components/nav/PageHeader";
import {
  type ReservationStatus, RESERVATION_LABEL, nextReservationStatuses, shouldArchive,
} from "@/lib/quote/status";
import { countdown, attentionFlags, needsAttention, balanceDue, departingSoon, type CockpitRes } from "@/lib/reservation/cockpit";
import { setReservationStatus } from "../quote/actions";
import { createInvoiceForReservation } from "../invoices/actions";
import { formatDMY } from "@/lib/format/date";
import { operationalToday } from "@/lib/time/operationalDay";

// S1 / LEG-001: source market removed from active behavior (no cockpit field/sub-label).
export type CockpitRow = {
  id: string; code: string; title: string; partner_name: string | null; market: string;
  countries: string[]; start_date: string | null; end_date: string | null; status: ReservationStatus;
  option_release_date: string | null;
  /** S3e-4: MIN release date over BINDING holds (null = nothing binds; undefined = the
   *  holds read failed or may be truncated → legacy stored-date clock, no truth chips).
   *  The server page derives it, this screen only displays. */
  derived_release?: string | null;
  paxLabel: string; paxKnown: boolean;
  invoiceTotal: number; paid: number; hasInvoice: boolean;
};

const badge = (s: ReservationStatus) => ({
  // draft = direct-reservation setup state — dashed outline so it never reads as a working booking
  draft: "border border-dashed border-amber-500 bg-amber-50 text-amber-800",
  option: "bg-amber-100 text-amber-800", confirmed: "bg-sky-100 text-sky-700",
  in_operation: "bg-violet-100 text-violet-700", completed: "bg-emerald-100 text-emerald-700",
  cancelled: "bg-red-100 text-red-700", archived: "bg-zinc-200 text-zinc-600",
}[s]);
const usd = (x: number) => "$" + Math.round(x).toLocaleString("en-US");
const ALL_COUNTRIES = ["AZ", "GE", "AM", "TR"];

export default function ReservationsClient({ rows, canSeeFinance }: { rows: CockpitRow[]; canSeeFinance: boolean }) {
  const router = useRouter();
  // S3e-4 — the operational day in Baku, not the UTC day: deadlines must not flip at 04:00
  // or 20:00 local. Every classifier call below reads this one value.
  const today = operationalToday();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [fStatus, setFStatus] = useState("");
  const [fCountry, setFCountry] = useState("");
  const [fAtt, setFAtt] = useState(false);
  const [q, setQ] = useState("");

  const asCockpit = (r: CockpitRow): CockpitRes => ({
    status: r.status, startDate: r.start_date, endDate: r.end_date, optionReleaseDate: r.option_release_date,
    derivedRelease: r.derived_release,
    invoiceTotal: r.invoiceTotal, paid: r.paid, hasInvoice: r.hasInvoice,
  });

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

  const kpis = useMemo(() => {
    const dep = rows.filter((r) => departingSoon(asCockpit(r), today)).length;
    const awaiting = rows.filter((r) => r.status === "option").length;
    const due = rows.filter((r) => ["confirmed", "in_operation"].includes(r.status)).reduce((a, r) => a + balanceDue(asCockpit(r)), 0);
    const att = rows.filter((r) => needsAttention(asCockpit(r), today)).length;
    return { dep, awaiting, due, att };
  }, [rows, today]); // eslint-disable-line react-hooks/exhaustive-deps

  const filtered = useMemo(() => rows.filter((r) => {
    if (fStatus && r.status !== fStatus) return false;
    if (fCountry && !r.countries.includes(fCountry)) return false;
    if (fAtt && !needsAttention(asCockpit(r), today)) return false;
    if (q && !(r.code.toLowerCase().includes(q.toLowerCase()) || (r.partner_name ?? "").toLowerCase().includes(q.toLowerCase()) || r.title.toLowerCase().includes(q.toLowerCase()))) return false;
    return true;
  }), [rows, fStatus, fCountry, fAtt, q, today]); // eslint-disable-line react-hooks/exhaustive-deps

  const colCount = canSeeFinance ? 9 : 8;

  return (
    <main className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-7xl space-y-5">
        <PageHeader
          breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Reservations" }]}
          title="Reservations"
          description="Operational cockpit — every group, status, payments & what needs attention. Cancelled ones keep their history."
          actions={
            <>
              <Link href="/quotations" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">Quotations</Link>
              {/* Direct reservations (PR-2): manual reservation with NO quotation — transfers, tickets, MICE services */}
              <Link href="/reservations/new" title="Create a reservation without a quotation — transfer, tickets, hotel on request, MICE services" className="rounded-lg bg-[#16a9c7] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#1391ab]">+ New reservation</Link>
            </>
          }
        />

        {/* KPIs */}
        <div className="flex flex-wrap gap-2">
          <Kpi label="Departures < 30d" value={String(kpis.dep)} />
          <Kpi label="Awaiting confirmation" value={String(kpis.awaiting)} />
          {/* RP-UX-1: KPI sums balanceDue for CONFIRMED / IN-OPERATION reservations only (see `due`
              above) — label + tooltip so it never reads as inconsistent with an un-confirmed row's own balance. */}
          {canSeeFinance && <Kpi label="Balance due (confirmed)" title="Confirmed & in-operation reservations only" value={usd(kpis.due)} accent />}
          <button onClick={() => setFAtt((v) => !v)} className={`min-w-[120px] rounded-xl border bg-white px-3 py-2 text-left shadow-sm ${fAtt ? "border-amber-400 ring-1 ring-amber-300" : "border-amber-200 hover:border-amber-400"}`}>
            <div className="text-[10px] font-bold uppercase tracking-wide text-amber-700">Need attention</div>
            <div className="text-lg font-extrabold tabular-nums text-amber-700">{kpis.att}</div>
          </button>
        </div>

        {msg && <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700">{msg}</div>}

        <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-2.5">
            <span className="text-xs text-slate-500">{filtered.length} groups</span>
            <div className="flex-1" />
            <select value={fStatus} onChange={(e) => setFStatus(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-700 focus:border-[#16a9c7] focus:outline-none">
              <option value="">Status: all</option>
              {(["draft", "option", "confirmed", "in_operation", "completed", "cancelled", "archived"] as ReservationStatus[]).map((s) => <option key={s} value={s}>{RESERVATION_LABEL[s]}</option>)}
            </select>
            <select value={fCountry} onChange={(e) => setFCountry(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-700 focus:border-[#16a9c7] focus:outline-none">
              <option value="">Country: all</option>
              {ALL_COUNTRIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search…" className="w-40 rounded-lg border border-slate-300 px-2 py-1.5 text-sm focus:border-[#16a9c7] focus:outline-none" />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wide text-slate-600">
                  <th className="px-4 py-2" scope="col">Code</th><th scope="col">Partner</th><th scope="col">Route</th>
                  <th scope="col">Travel</th><th className="text-right" scope="col">PAX</th><th scope="col">Status / advance</th>
                  {canSeeFinance && <th scope="col">Payment</th>}<th scope="col">Docs</th><th scope="col">Attention</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((r) => {
                  const c = asCockpit(r);
                  const d = countdown(r.start_date, today);
                  // Drafts (0074) get NO one-click status buttons in the list — every exit from
                  // draft (finalize / discard / cancel) lives on the detail page behind a confirm.
                  const isDraft = r.status === "draft";
                  const nexts = isDraft ? [] : nextReservationStatuses(r.status);
                  const dueArchive = r.end_date ? shouldArchive(r.status, r.end_date, today) : false;
                  const flags = attentionFlags(c, today);
                  const bal = balanceDue(c);
                  const ended = ["completed", "cancelled", "archived"].includes(r.status);
                  const payState = !r.hasInvoice ? null : r.paid <= 0 ? ["UNPAID", "bg-red-100 text-red-700"] : bal > 0 ? ["PARTLY", "bg-amber-100 text-amber-800"] : ["PAID", "bg-emerald-100 text-emerald-700"];
                  return (
                    <tr key={r.id} className="border-t border-slate-100 align-top text-slate-800">
                      <td className="px-4 py-2 font-mono text-xs font-semibold">
                        <Link href={`/reservations/${r.id}`} className="text-[#0c6f84] hover:underline">{r.code}</Link>
                        <div className="font-sans text-[10px] font-normal capitalize text-slate-400">{r.market}</div>
                      </td>
                      <td className="whitespace-nowrap">{r.partner_name ?? "—"}</td>
                      <td>{r.countries.length ? r.countries.map((x) => <span key={x} className="mr-1 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600">{x}</span>) : <span className="text-slate-300">—</span>}</td>
                      <td className="whitespace-nowrap text-xs">
                        {formatDMY(r.start_date)}
                        <div className={ended || isDraft ? "text-slate-400" : d == null ? "text-slate-400" : d < 0 ? "text-slate-400" : d < 7 ? "font-bold text-red-600" : d < 30 ? "font-semibold text-amber-700" : "text-slate-400"}>
                          {isDraft ? "in setup" : ended ? "ended" : d == null ? "" : d < 0 ? "started" : `in ${d}d`}
                        </div>
                      </td>
                      <td className={r.paxKnown ? "text-right tabular-nums" : "text-right text-slate-300"}>{r.paxLabel}</td>
                      <td>
                        <span className={`rounded px-2 py-0.5 text-xs font-bold ${badge(r.status)}`}>{RESERVATION_LABEL[r.status]}</span>
                        {dueArchive && <span className="ml-1 rounded bg-zinc-200 px-1.5 py-0.5 text-[10px] font-bold text-zinc-600" title="Completed +14 days">due archive</span>}
                        {nexts.length > 0 && (
                          <div className="mt-1 flex flex-wrap gap-1">
                            {nexts.map((s) => (
                              <button key={s} disabled={busy === r.id} onClick={() => run(r.id, s)}
                                className={`rounded px-2 py-0.5 text-[11px] font-semibold disabled:opacity-50 ${s === "cancelled" ? "border border-red-200 text-red-700 hover:bg-red-50" : "border border-slate-300 text-slate-700 hover:border-[#16a9c7]"}`}>
                                {RESERVATION_LABEL[s]}
                              </button>
                            ))}
                          </div>
                        )}
                      </td>
                      {canSeeFinance && (
                        <td>
                          {payState ? (
                            <>
                              <span className={`rounded px-2 py-0.5 text-[11px] font-bold ${payState[1]}`}>{payState[0]}</span>
                              {bal > 0 && <div className="text-[11px] font-semibold text-red-600">{usd(bal)} due</div>}
                            </>
                          ) : <span className="text-xs text-slate-400">—</span>}
                        </td>
                      )}
                      <td className="whitespace-nowrap text-[11px]">
                        {isDraft ? (
                          /* Drafts (0074): no invoice, no documents until finalized — the server
                             blocks them too; this only says so before the click. */
                          <>
                            <span className="mr-1 font-bold text-slate-300" title="Invoice — unlocks after finalize">I</span>
                            <span className="mr-1 font-bold text-slate-300" title="Final Itinerary — unlocks after finalize">F</span>
                            <span className="mr-1 font-bold text-slate-300" title="Voucher — unlocks after finalize">V</span>
                            <span className="mr-1 font-bold text-slate-300" title="Rooming List — unlocks after finalize">R</span>
                            <span className="font-bold text-slate-300" title="Guide Sheet — unlocks after finalize">G</span>
                          </>
                        ) : (
                          <>
                            {/* B2.3.4.2 (D2) — issuing a NEW invoice is AMF-only; opening an existing one stays available */}
                            <button disabled={busy === r.id || (!r.hasInvoice && !canSeeFinance)} onClick={() => openInvoice(r.id)} title={!r.hasInvoice && !canSeeFinance ? "No invoice yet — only Admin/Master/Finance can issue one." : "Invoice"} className={`mr-1 font-bold disabled:opacity-50 ${r.hasInvoice ? "text-emerald-600" : "text-slate-300 hover:text-[#0c6f84]"}`}>I</button>
                            <Link href={`/reservations/${r.id}/final-itinerary`} title="Final Itinerary" className="mr-1 font-bold text-slate-400 hover:text-[#0c6f84]">F</Link>
                            <Link href={`/reservations/${r.id}/voucher`} title="Voucher" className="mr-1 font-bold text-slate-400 hover:text-[#0c6f84]">V</Link>
                            <Link href={`/reservations/${r.id}/rooming-list`} title="Rooming List" className="mr-1 font-bold text-slate-400 hover:text-[#0c6f84]">R</Link>
                            <Link href={`/reservations/${r.id}/guide-sheet`} title="Guide Operation Sheet" className="font-bold text-slate-400 hover:text-[#0c6f84]">G</Link>
                          </>
                        )}
                      </td>
                      <td>
                        {flags.length ? (
                          /* S3e-4 — the truth chips are whole sentences: bound the column and
                             let chips wrap under each other instead of stretching the table. */
                          <div className="flex max-w-[240px] flex-wrap gap-1">
                            {flags.map((f, i) => (
                              <span key={i} className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-bold ${f.level === "red" ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-800"}`}>{f.text}</span>
                            ))}
                          </div>
                        ) : <span className="text-xs text-slate-300">—</span>}
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && <tr><td colSpan={colCount} className="py-8 text-center text-slate-400">No groups match.</td></tr>}
              </tbody>
            </table>
          </div>
          <p className="px-4 py-2 text-[11px] text-slate-400">Docs: <b>I</b>nvoice · <b>F</b>inal Itinerary · <b>V</b>oucher · <b>R</b>ooming · <b>G</b>uide sheet (green = invoice raised). PAX = actual → expected → quoted tier (— until set). Office users see only their groups; payment hidden for Regular/Supervisor. Completed groups auto-archive 14 days after the end date.</p>
        </section>
      </div>
    </main>
  );
}

function Kpi({ label, value, accent, title }: { label: string; value: string; accent?: boolean; title?: string }) {
  return (
    <div title={title} className={`min-w-[120px] rounded-xl border px-3 py-2 shadow-sm ${accent ? "border-[#16a9c7]/40 bg-[#f3fbfc]" : "border-slate-200 bg-white"}`}>
      <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{label}</div>
      <div className="text-lg font-extrabold tabular-nums text-[#1b2c46]">{value}</div>
    </div>
  );
}
