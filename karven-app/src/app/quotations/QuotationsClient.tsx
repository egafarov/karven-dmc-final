"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import ItinerariesNav from "@/components/nav/ItinerariesNav";
import PageHeader from "@/components/nav/PageHeader";
import { useRouter } from "next/navigation";
import {
  type QuotationStatus, QUOTATION_LABEL, nextQuotationStatuses, canConvert,
} from "@/lib/quote/status";
import {
  effectiveStatus, isOverdue, kpiCounts, winRate, overdueCount, type PipelineQuote,
} from "@/lib/quote/pipeline";
import { setQuotationStatus, convertToReservation, setQuotationDates } from "../quote/actions";
// PFR-AH2 — the total mapping from conversion's answer to the one sentence for it.
import { convertQuotationScreenMessage, type ConvertSuccessText } from "@/lib/quote/convertOutcome";
// PFR-AH4 — the whole of `run`'s decision, and the tone vocabulary, live in pure modules so they
// are EXECUTED in tests rather than read out of a "use client" file no test can import.
import { quotationActionScreenMessage, QUOTATION_ACTION_UNCONFIRMED } from "@/lib/quote/quotationWriteOutcome";
import { type ScreenTone } from "@/lib/ui/saveOutcome";
// QUOTEMULTIRES-UI-01 — the shape and the label rule live in a pure module, so a test executes
// them instead of reading them out of this "use client" file.
import { type LinkedReservation } from "@/lib/quote/linkedReservations";
// QUOTEMULTIRES-UI-02 — the code is a real link and carries the reservation's own status.
// The whole item is one presentational component so a test can RENDER it.
import LinkedReservationLink from "@/components/reservation/LinkedReservationLink";
import { formatDMY, formatDMYRange } from "@/lib/format/date";

type Row = {
  id: string; title: string; partner_name: string | null; market: string;
  start_date: string | null; end_date: string | null; status: QuotationStatus;
  version: number; created_at: string; from_pp: number | null; value: number | null;
  valid_until: string | null; follow_up_date: string | null; sent_at: string | null;
  // QUOTEMULTIRES-UI-01 — a LIST, because a quotation may have more than one reservation.
  // Empty, never null, when it has none.
  linked_reservations: LinkedReservation[];
  // P0-1: convert-modal choices (hotel NAMES only; null when no stay has alternates)
  stay_options: { lead: string; alts: string[] }[] | null;
  quote_number: string | null; // P1-A3 (old quotes → null)
  // P2-CORE-1: commercial pax tiers for the OPTIONAL convert-time picker (never auto-selected)
  tier_options: { index: number; pax: number; foc: number; label: string }[];
};

const badge = (s: QuotationStatus) => ({
  draft: "bg-slate-100 text-slate-700", sent: "bg-sky-100 text-sky-700",
  follow_up: "bg-amber-100 text-amber-800", revised: "bg-violet-100 text-violet-700",
  won: "bg-emerald-100 text-emerald-700", lost: "bg-red-100 text-red-700",
  expired: "bg-zinc-200 text-zinc-600",
}[s]);

const usd = (x: number | null) => (x != null ? "$" + Math.round(x).toLocaleString("en-US") : "—");
const KPI_ORDER: QuotationStatus[] = ["draft", "sent", "follow_up", "revised", "won", "lost", "expired"];

/** PFR-AH — the success sentence stays owned by this screen (PFR-AH2 passes it into the outcome
 *  mapping rather than copying it into lib, so there is still exactly one place it is written). */
/*  PFR-AC2 — conversion now also drafts the HOTEL COST LINES, so the sentence names them too.
 *
 *  REVISOR MINOR-2 (PR #141) — AND THERE ARE TWO OF THEM, because one sentence could not be true
 *  in every branch. The first version said "open the reservation to check its hotel holds and its
 *  draft cost lines" for every successful conversion, reasoning that an instruction to look is
 *  weaker than a claim and therefore always safe. It is not: money RLS lets a Supervisor create
 *  the holds but refuses the cost lines on a tour that has already started, the fail-safe wrapper
 *  swallows that refusal by design, and the operator was sent to check rows nobody wrote.
 *
 *  So the server now says whether the rows landed and the screen keeps both sentences — still in
 *  one place, still passed into the outcome mapping rather than copied into lib. The first may
 *  name the cost lines because the server watched them land. The second names the RECOVERY: the
 *  same manual button, and the roles who can use it when the refusal was a permission one.
 *
 *  The holds are still spoken of as an instruction in both, never as a claim: that seeder is
 *  fail-safe and role-gated too, and PR #141 did not widen its answer. */
const CONVERT_SUCCESS: ConvertSuccessText = {
  withCostLines: "Converted → reservation created (Won). Its hotel cost lines were drafted from the quotation — open the reservation to check them, and its hotel holds.",
  withoutCostLines: "Converted → reservation created (Won). Its cost lines were not drafted — open the reservation, check its hotel holds, then use the Draft from quotation button on the cost table. If it will not draft them, ask Finance, Master or Admin.",
};

export default function QuotationsClient({ rows, today }: { rows: Row[]; today: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  // PFR-AH4 — the message box had no tone. A refusal and a success rendered in the same neutral
  // white box, on the screen where an operator moves a dozen quotations in a row, so "nothing was
  // changed" and "Status → Sent" looked identical at a glance. The three tones are the ones every
  // other write screen in KARVEN already uses (lib/ui/saveOutcome), not a fourth private spelling.
  const [msgTone, setMsgTone] = useState<ScreenTone>("ok");
  const [fStatus, setFStatus] = useState<QuotationStatus | "">("");
  const [fPartner, setFPartner] = useState("");
  const [q, setQ] = useState("");

  // PFR-AH2 — an action may now REPORT its own outcome by resolving to a sentence. Conversion does:
  // "this quotation is already converted" is a decision the server makes deliberately and writes
  // nothing for, and throwing it meant Next replaced it in production with a generic page and a
  // `digest`. A resolved value is not touched by that machinery. Actions that resolve to anything
  // else keep the caller's `okMsg` exactly as before, so no other button on this screen moves.
  //
  // PFR-AH4 — and the two OTHER mutations on this screen now do the same. What they used to do was
  // throw, and the line below used to end `catch (e) { setMsg(e.message) }` — RAW. That is the door
  // every unsafe string on this screen came through: PostgREST sentences from a status read, the
  // developer text `Invalid quotation transition draft → won` carrying database spellings, and, in
  // a production build, Next's own generic page text plus a `digest`. The catch no longer reads the
  // error at all. It cannot: there is nothing an Error object can tell this screen that the server
  // has not already said in an authored sentence, and everything it CAN tell it is unsafe.
  async function run(id: string, fn: () => Promise<unknown>, okMsg: string) {
    setBusy(id); setMsg(null);
    try {
      const shown = quotationActionScreenMessage(await fn(), okMsg);
      setMsg(shown.text); setMsgTone(shown.tone);
      router.refresh();
    } catch {
      setMsg(QUOTATION_ACTION_UNCONFIRMED); setMsgTone("warn");
    } finally { setBusy(null); }
  }

  // P0-1 — "Confirm hotels" + P2-CORE-1 "optional pax tier" convert modal. Every convert
  // goes through this modal now: hotel picks appear only when the quotation has alternates;
  // the pax tier is ALWAYS optional and defaults to "choose later" (never the first tier).
  const [pickFor, setPickFor] = useState<Row | null>(null);
  const [picks, setPicks] = useState<number[]>([]);
  const [tierSel, setTierSel] = useState<string>("");
  const openPick = (r: Row) => { setPickFor(r); setPicks((r.stay_options ?? []).map(() => 0)); setTierSel(""); };
  const confirmPick = () => {
    if (!pickFor) return;
    const r = pickFor;
    const asRecord: Record<number, number> | undefined = r.stay_options ? {} : undefined;
    if (asRecord) picks.forEach((p, i) => { asRecord[i] = p; });
    const tierIndex = tierSel === "" ? null : Number(tierSel);
    setPickFor(null);
    // PFR-AH — conversion now prepares the hotel hold rows itself, but this screen is a LIST and
    // the operator never sees them from here. The sentence therefore points at the reservation
    // instead of claiming what was written: seeding is deliberately fail-safe and role-gated, so
    // "3 holds prepared" would be false for a Finance user, for a quotation with no hotels, and for
    // the transient failure the conversion is built to survive. Saying "go and look" is true in
    // every one of those branches — the rows themselves are the report.
    // PFR-AH2 — the action answers with WHICH decision it reached, and the mapping over that union
    // is total, so an already-converted stale tab gets an authored sentence naming the reservation
    // that already exists instead of a framework error page. The success wording stays owned here.
    // The `okMsg` fallback is the WITHOUT-cost-lines sentence deliberately. It is only reachable
    // if the action ever stops resolving to a string, and in that state nothing is known about the
    // drafted rows — so the weaker of the two claims is the only honest default.
    // PFR-AH4 — the answer now carries its TONE as well as its sentence. `already_converted` and
    // "we could not tell" are amber, a stop-sale or an invalid pick is red, and only a real
    // conversion is green — where before all eleven answers rendered identically.
    run(r.id, async () => convertQuotationScreenMessage(await convertToReservation(r.id, asRecord, tierIndex), CONVERT_SUCCESS), CONVERT_SUCCESS.withoutCostLines);
  };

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
        <PageHeader
          title="Quotation Pipeline"
          description={<>Track every offer Draft → Sent → Follow-up → Revised → Won / Lost / Expired. <b>Won</b> converts to a reservation.</>}
          actions={
            <>
              <Link href="/quote" className="rounded-lg bg-[#16a9c7] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#1391ab]">+ New quotation</Link>
              <Link href="/reservations" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">Reservations</Link>
              <Link href="/dashboard" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">← Dashboard</Link>
            </>
          }
          sectionNav={<ItinerariesNav />}
        />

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
            <div className="text-[10px] font-medium text-emerald-600">{counts.won + counts.lost === 0 ? "no decided offers yet" : `${counts.won} won of ${counts.won + counts.lost} decided`}</div>
          </div>
        </div>

        {/* PFR-AH4 — the same three-tone box MultiQuoteClient already uses, and `role="alert"` so a
            refusal is announced rather than only coloured. The neutral white box this replaces
            rendered "nothing was changed" exactly like "Status → Sent". */}
        {msg && (
          <div
            role="alert"
            className={`rounded-lg border px-3 py-2 text-sm ${
              msgTone === "err"
                ? "border-red-300 bg-red-50 text-red-800"
                : msgTone === "warn"
                  ? "border-amber-300 bg-amber-50 text-amber-800"
                  : "border-emerald-300 bg-emerald-50 text-emerald-800"
            }`}
          >
            {msgTone === "err" ? "⛔ " : msgTone === "warn" ? "⚠️ " : ""}{msg}
          </div>
        )}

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
                        {r.quote_number && <span className="ml-2 font-mono text-xs text-slate-500">{r.quote_number}</span>}
                        <Link href={`/quotations/${r.id}/sales-itinerary`} className="ml-2 text-xs text-slate-400 hover:text-[#0c6f84] hover:underline">doc ↗</Link>
                      </td>
                      <td>{r.partner_name ?? "—"}</td>
                      <td className="text-xs">{formatDMYRange(r.start_date, r.end_date)}</td>
                      <td className="text-right tabular-nums">{usd(r.value)}</td>
                      <td className="text-xs text-slate-500">{formatDMY(r.sent_at)}</td>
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
                        {r.linked_reservations.length > 0 ? (
                          <span className="flex flex-col items-start gap-1">
                            {r.linked_reservations.map((res) => (
                              <LinkedReservationLink key={res.id} linked={res} />
                            ))}
                          </span>
                        ) : canConvert(r.status) ? (
                          <button disabled={busy === r.id}
                            onClick={() => openPick(r)}
                            className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
                            {/* QCONVERT-02 — this button OPENS the confirm dialog; it does not convert. The write
                                happens on `Confirm & convert →` inside that dialog. The two labels used to read almost
                                the same thing, so an operator who missed the dialog read the first click as a dead
                                button. The trailing ellipsis is the ordinary mark for "a dialog follows", and the arrow
                                is now carried only by the control that actually writes. */}
                            {busy === r.id ? "…" : "Convert…"}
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

      {/* P0-1 hotels + P2-CORE-1 optional pax tier — convert modal (names/labels only) */}
      {pickFor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" role="dialog" aria-modal="true" aria-label="Convert to reservation">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-xl">
            <h2 className="text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Convert to reservation</h2>
            <p className="mb-3 mt-0.5 text-xs text-slate-500">{pickFor.title}</p>

            {/* P2-CORE-1: OPTIONAL selected pax tier — quote tiers are price options, not the
                group size. Default = choose later; the reservation card then shows "not selected". */}
            <div className="mb-3 rounded-xl border border-slate-200 p-3">
              <div className="mb-1.5 text-xs font-semibold uppercase text-slate-500">Selected pax tier <span className="font-normal normal-case">(optional — what the partner seems to be buying)</span></div>
              <select value={tierSel} onChange={(e) => setTierSel(e.target.value)}
                className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-800" aria-label="Selected pax tier (optional)">
                <option value="">— choose later (pax not known yet)</option>
                {pickFor.tier_options.map((t) => <option key={t.index} value={t.index}>{t.label}</option>)}
              </select>
              <p className="mt-1 text-[11px] text-slate-500">Skipping selects nothing — the card will show “PAX not selected”. Expected pax stays editable on the reservation card either way.</p>
            </div>

            {pickFor.stay_options && (
              <p className="mb-2 text-xs text-slate-500">
                This quotation offers hotel alternatives. Choose the confirmed hotel for each stay; it becomes the reservation&rsquo;s operational hotel. All options stay in the quotation history.
              </p>
            )}
            <div className="max-h-80 space-y-3 overflow-y-auto">
              {(pickFor.stay_options ?? []).map((so, i) => (
                <div key={i} className="rounded-xl border border-slate-200 p-3">
                  <div className="mb-1.5 text-xs font-semibold uppercase text-slate-500">Stay {i + 1}</div>
                  <div className="space-y-1">
                    {[so.lead, ...so.alts].map((name, oi) => (
                      <label key={oi} className="flex items-center gap-2 text-sm text-slate-800">
                        <input type="radio" name={`stay-${i}`} checked={(picks[i] ?? 0) === oi}
                          onChange={() => setPicks((p) => p.map((v, k) => (k === i ? oi : v)))}
                          className="h-4 w-4 accent-[#16a9c7]" />
                        <span className={oi === 0 ? "font-semibold" : ""}>{name}</span>
                        <span className={`rounded px-1 py-0.5 text-[10px] font-bold ${oi === 0 ? "bg-[#16a9c7]/15 text-[#0c6f84]" : "bg-slate-200 text-slate-600"}`}>{oi === 0 ? "LEAD" : "ALT"}</span>
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => setPickFor(null)} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">Cancel</button>
              <button onClick={confirmPick} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-700">Confirm &amp; convert →</button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
