"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import OpeningIndicator from "./OpeningIndicator";
import PageHeader from "@/components/nav/PageHeader";
import {
  type ReservationStatus, RESERVATION_LABEL, nextReservationStatuses, shouldArchive,
} from "@/lib/quote/status";
import { countdown, attentionFlags, needsAttention, balanceDue, departingSoon, type CockpitRes } from "@/lib/reservation/cockpit";
import { setReservationStatus } from "../quote/actions";
// PFR-RS1 — the whole of `run`'s decision, the invoice-error boundary and the tone vocabulary live
// in pure modules, so they are EXECUTED in tests rather than read out of a "use client" file.
import {
  reservationActionScreenMessage, invoiceOpenFailureMessage, RESERVATION_ACTION_UNCONFIRMED,
} from "@/lib/reservation/reservationWriteOutcome";
import { type ScreenTone } from "@/lib/ui/saveOutcome";
import { createInvoiceForReservation } from "../invoices/actions";
import { formatDMY } from "@/lib/format/date";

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

/** UX-RES-LIST-001 — ONE padding rhythm for every cell in this table.
 *
 *  Only the FIRST cell of each row carried padding, so every other column sat flush against its
 *  neighbour. In the header that was visible as printed text: "PAX" and "Status / advance" ran
 *  together into "PAXSTATUS / ADVANCE", and in the body a right-aligned pax count touched the
 *  status pill beside it. Nine columns with no gutters read as one dense block, which is the
 *  "crowded" the owner reported.
 *
 *  `first:`/`last:` give the row its outer margin without a second constant, and they beat the
 *  base `px-2.5` on specificity (class + pseudo-class), so the edges stay at 1rem exactly as the
 *  card's other rows do. Applied to every `th` and `td` so a future column cannot be added
 *  without a gutter.
 *
 *  2.5 and not 3: nine columns pay for the gutter nine times over. A review measured px-3 pushing
 *  the table's minimum width past a 1366px screen, which cost the Attention column — the one the
 *  "Need attention" KPI exists to drive — more room than the gutters gave back. 10px each side is
 *  still 20px between two columns that used to touch. */
const CELL = "px-2.5 py-2.5 first:pl-4 last:pr-4";

export default function ReservationsClient({ rows, canSeeFinance, today }: { rows: CockpitRow[]; canSeeFinance: boolean;
  /** The Baku operational day, computed ONCE on the server for this request. Required, not
   *  optional: a default would silently reintroduce the client-side clock this prop removes. */
  today: string }) {
  const router = useRouter();
  // S3e-4 — the operational day in Baku, not the UTC day: deadlines must not flip at 04:00
  // or 20:00 local. Every classifier call below reads this one value.
  //
  // HYDRATION: it arrives from the SERVER and is never recomputed here. This is a "use client"
  // component, so a fresh load renders it twice — once on the server into the HTML, then again in
  // the browser — and computing the day here asked TWO DIFFERENT MACHINES' CLOCKS. The badges
  // below ("in 9d", "started", the attention flags) are all derived from it, so any disagreement
  // is a React #418 hydration mismatch. That is exactly what happened on reservation detail
  // before PR #92; this list has the identical shape and was clean only because the data in it
  // had not yet triggered the mismatch — not because it was safe.
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  // PFR-RS1 — the box had no tone, and worse: it announced everything as `role="status"
  // aria-live="polite"`. A refusal reached a screen-reader user as a polite status update, in the
  // same neutral white as a success. The three tones are the ones every other write screen in
  // KARVEN already uses (lib/ui/saveOutcome), not a fourth private spelling.
  const [msgTone, setMsgTone] = useState<ScreenTone>("ok");
  const [fStatus, setFStatus] = useState("");
  const [fCountry, setFCountry] = useState("");
  const [fAtt, setFAtt] = useState(false);
  const [q, setQ] = useState("");

  const asCockpit = (r: CockpitRow): CockpitRes => ({
    status: r.status, startDate: r.start_date, endDate: r.end_date, optionReleaseDate: r.option_release_date,
    derivedRelease: r.derived_release,
    invoiceTotal: r.invoiceTotal, paid: r.paid, hasInvoice: r.hasInvoice,
  });

  // PFR-RS1 — the status change ANSWERS now, so this reads a decision instead of an exception.
  // What it used to do was `catch (e) { setMsg(e.message) }`, raw: that was the one door through
  // which PostgREST text from the status read, the developer sentence
  // `Invalid reservation transition option → archived`, and — in a production build — Next's own
  // generic page text plus a `digest` all reached an operator. The catch no longer touches the
  // error at all, because there is nothing it can tell this screen that the server has not already
  // said in an authored sentence, and everything it CAN tell it is unsafe to print.
  async function run(id: string, to: ReservationStatus) {
    setBusy(id); setMsg(null);
    try {
      const shown = reservationActionScreenMessage(await setReservationStatus(id, to), `Status → ${RESERVATION_LABEL[to]}`);
      setMsg(shown.text); setMsgTone(shown.tone);
      router.refresh();
    } catch {
      setMsg(RESERVATION_ACTION_UNCONFIRMED); setMsgTone("warn");
    } finally { setBusy(null); }
  }
  // The list's OTHER mutation. This one still READS the thrown sentence, and that is deliberate:
  // the invoices module states in its own header that it carries no refusal marker because this
  // screen had no decoder, so "the distinction is carried by the WORDS — which is the only channel
  // it actually has". Discarding them would lose four authored refusals an operator can act on.
  // So the sentence is read but never trusted: `invoiceOpenFailureMessage` prints it only if it
  // looks authored, and substitutes a neutral one for anything carrying a database or framework
  // fingerprint. Amber, always — the invoice may already exist on the lost-answer path, and no
  // marker exists to tell that apart from a refusal.
  async function openInvoice(id: string) {
    setBusy(id); setMsg(null);
    try { const invId = await createInvoiceForReservation(id); router.push(`/invoices/${invId}`); }
    catch (e) {
      const shown = invoiceOpenFailureMessage(e);
      setMsg(shown.text); setMsgTone(shown.tone); setBusy(null);
    }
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

        {/* The one place a status change reports back. It was a plain div, so a screen-reader user
            got no confirmation at all that the transition landed — the row simply re-rendered. */}
        {/* PFR-RS1 — the same three-tone box the quotations list and the multi-quote builder use.
            `role` follows the TONE: a success stays a polite status update, but a refusal or a
            lost answer is an alert, because "polite" means a screen reader may say it after the
            operator has already moved on to the next row. */}
        {msg && (
          <div
            role={msgTone === "ok" ? "status" : "alert"}
            aria-live={msgTone === "ok" ? "polite" : "assertive"}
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
            {/* An unnamed 9-column table is just "table" in a screen reader's element list, and
                the row count and active filters live outside it. */}
            <table aria-label="Reservations" className="w-full text-sm">
              <thead>
                {/* The header used to be white-on-white with no rule under it, so at a glance the
                    column names read as just another row of data. A tint plus one firm rule is
                    enough to separate them without turning the card into a grid of boxes. */}
                <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-[11px] uppercase tracking-wide text-slate-600">
                  <th className={CELL} scope="col">Code</th><th className={CELL} scope="col">Partner</th><th className={CELL} scope="col">Route</th>
                  {/* "Status / advance" meant "the status, and the buttons that advance it". Once
                      the column had a gutter and the header a tint, the phrase became legible for
                      the first time — and to a Russian/Turkish/Azerbaijani reader "advance" is
                      "аванс" / "avans", a DEPOSIT, sitting one column left of "Payment". The
                      column shows a status and its next steps; "Status" says that without the
                      false lead. */}
                  <th className={CELL} scope="col">Travel</th><th className={`${CELL} text-right`} scope="col">PAX</th><th className={CELL} scope="col">Status</th>
                  {canSeeFinance && <th className={CELL} scope="col">Payment</th>}<th className={CELL} scope="col">Docs</th><th className={CELL} scope="col">Attention</th>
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
                    /* One firm rule between groups (slate-100 was almost invisible once the rows
                       had no gutters either), plus a hover tint: nine columns wide, the eye needs
                       something to hold onto to carry a row from Code across to Attention.
                       The tint is a faint accent, not a grey. slate-50 IS the page background (the
                       "highlighted" row read as a hole punched through the card) and slate-100 is
                       the exact token the AZ/GE route chips use — hovering dissolved those chips
                       into loose text on the one row being pointed at. sky-50 collides with
                       neither and sits under the house accent. */
                    <tr key={r.id} className="border-t border-slate-200 align-top text-slate-800 hover:bg-sky-50 focus-within:bg-sky-50">
                      <td className={`${CELL} font-mono text-xs font-semibold`}>
                        {/* OpeningIndicator lives INSIDE the Link on purpose: useLinkStatus reads
                            the router's pending state for its enclosing <Link>, so the feedback is
                            scoped to the row actually clicked and clears itself. No Suspense
                            boundary, nothing rendered on a direct fresh load. */}
                        <Link href={`/reservations/${r.id}`} className="text-[#0c6f84] hover:underline">
                          {r.code}
                          <OpeningIndicator />
                        </Link>
                        <div className="font-sans text-[10px] font-normal capitalize text-slate-400">{r.market}</div>
                      </td>
                      {/* NOT nowrap. A partner name is unbounded operator-entered text and was
                          measured as the single largest term in this table's minimum width — one
                          long name pushed the reservation code itself onto two lines. Letting it
                          wrap costs one line of one cell and buys every other column room. */}
                      <td className={CELL}>{r.partner_name ?? "—"}</td>
                      <td className={CELL}>{r.countries.length ? <span className="flex flex-wrap gap-1.5">{r.countries.map((x) => <span key={x} className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600">{x}</span>)}</span> : <span className="text-slate-300">—</span>}</td>
                      <td className={`${CELL} whitespace-nowrap text-xs`}>
                        {formatDMY(r.start_date)}
                        <div className={ended || isDraft ? "text-slate-400" : d == null ? "text-slate-400" : d < 0 ? "text-slate-400" : d < 7 ? "font-bold text-red-600" : d < 30 ? "font-semibold text-amber-700" : "text-slate-400"}>
                          {isDraft ? "in setup" : ended ? "ended" : d == null ? "" : d < 0 ? "started" : `in ${d}d`}
                        </div>
                      </td>
                      <td className={`${CELL} text-right ${r.paxKnown ? "tabular-nums" : "text-slate-300"}`}>{r.paxLabel}</td>
                      {/* WHAT IT IS on the first line, WHAT YOU CAN DO on the second. The two used
                          to share a line and a shape — a filled state pill and outlined action
                          chips of the same size, separated by a 4px margin — so "Confirmed" as a
                          fact and "Confirmed" as a button looked like siblings. The state keeps the
                          pill; the actions are now plainly buttons: white, taller, rounder, under
                          their own gap. No label, status or transition rule changed. */}
                      <td className={CELL}>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {/* NOT nowrap. "Option / Waiting Confirmation" is the longest label on
                              the screen; pinning it to one line was measured to more than double
                              this column's minimum width and it was the Attention column that
                              paid. Two lines inside the pill cost nobody else a pixel. */}
                          <span className={`rounded px-2 py-0.5 text-xs font-bold ${badge(r.status)}`}>{RESERVATION_LABEL[r.status]}</span>
                          {dueArchive && <span className="whitespace-nowrap rounded bg-zinc-200 px-1.5 py-0.5 text-[10px] font-bold text-zinc-600" title="Completed +14 days">due archive</span>}
                        </div>
                        {nexts.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {nexts.map((s) => (
                              /* The visible word is the DESTINATION status, which read as a second
                                 state label to a screen reader — "Cancelled, button" in a column
                                 called Status. The accessible name keeps the visible string (so
                                 voice control still matches it) and adds what it does and to
                                 which group; nine columns of table give no row context otherwise.
                                 min-h-6 pins the 24px target the padding currently reaches only
                                 via the inherited line-height. */
                              <button key={s} disabled={busy === r.id} onClick={() => run(r.id, s)}
                                aria-label={`Set ${r.code} to ${RESERVATION_LABEL[s]}`}
                                className={`min-h-6 whitespace-nowrap rounded-md bg-white px-2 py-1 text-[11px] font-semibold disabled:opacity-50 ${s === "cancelled" ? "border border-red-200 text-red-700 hover:bg-red-50" : "border border-slate-300 text-slate-700 hover:border-[#16a9c7]"}`}>
                                {RESERVATION_LABEL[s]}
                              </button>
                            ))}
                          </div>
                        )}
                      </td>
                      {canSeeFinance && (
                        <td className={CELL}>
                          {payState ? (
                            <>
                              <span className={`whitespace-nowrap rounded px-2 py-0.5 text-[11px] font-bold ${payState[1]}`}>{payState[0]}</span>
                              {/* red-700, not red-600: on the hovered row red-600 measures 4.47:1,
                                  just under the 4.5:1 floor — and this is a money figure. */}
                              {bal > 0 && <div className="mt-1 whitespace-nowrap text-[11px] font-semibold text-red-700">{usd(bal)} due</div>}
                            </>
                          ) : <span className="text-xs text-slate-400">—</span>}
                        </td>
                      )}
                      {/* Five one-letter links 4px apart read as one word, "IFVRG". A flex row with
                          a real gap separates them. Their COLOURS are left exactly as they were —
                          emerald = an invoice exists, slate-400 = a document you can open,
                          slate-300 = no invoice yet / locked until finalize. Note for whoever picks
                          this up: those two greys are not a clean taxonomy (a live reservation with
                          no invoice shows slate-300 too) and neither reaches 4.5:1 on white. That
                          is a real fix, but it is a colour-and-hit-target pass across the app, not
                          a spacing change to one column — deliberately NOT smuggled in here. */}
                      <td className={`${CELL} text-[11px]`}>
                        <div className="flex items-center gap-2.5">
                        {isDraft ? (
                          /* Drafts (0074): no invoice, no documents until finalized — the server
                             blocks them too; this only says so before the click. */
                          <>
                            <span className="font-bold text-slate-300" title="Invoice — unlocks after finalize">I</span>
                            <span className="font-bold text-slate-300" title="Final Itinerary — unlocks after finalize">F</span>
                            <span className="font-bold text-slate-300" title="Voucher — unlocks after finalize">V</span>
                            <span className="font-bold text-slate-300" title="Rooming List — unlocks after finalize">R</span>
                            <span className="font-bold text-slate-300" title="Guide Sheet — unlocks after finalize">G</span>
                          </>
                        ) : (
                          <>
                            {/* B2.3.4.2 (D2) — issuing a NEW invoice is AMF-only; opening an existing one stays available */}
                            <button disabled={busy === r.id || (!r.hasInvoice && !canSeeFinance)} onClick={() => openInvoice(r.id)} title={!r.hasInvoice && !canSeeFinance ? "No invoice yet — only Admin/Master/Finance can issue one." : "Invoice"} className={`font-bold disabled:opacity-50 ${r.hasInvoice ? "text-emerald-600" : "text-slate-300 hover:text-[#0c6f84]"}`}>I</button>
                            <Link href={`/reservations/${r.id}/final-itinerary`} title="Final Itinerary" className="font-bold text-slate-400 hover:text-[#0c6f84]">F</Link>
                            <Link href={`/reservations/${r.id}/voucher`} title="Voucher" className="font-bold text-slate-400 hover:text-[#0c6f84]">V</Link>
                            <Link href={`/reservations/${r.id}/rooming-list`} title="Rooming List" className="font-bold text-slate-400 hover:text-[#0c6f84]">R</Link>
                            <Link href={`/reservations/${r.id}/guide-sheet`} title="Guide Operation Sheet" className="font-bold text-slate-400 hover:text-[#0c6f84]">G</Link>
                          </>
                        )}
                        </div>
                      </td>
                      <td className={CELL}>
                        {flags.length ? (
                          /* S3e-4 — the truth chips are whole sentences: bound the column and
                             let chips wrap under each other instead of stretching the table. */
                          <div className="flex max-w-[240px] flex-wrap gap-1.5">
                            {flags.map((f, i) => (
                              <span key={i} className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-bold ${f.level === "red" ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-800"}`}>{f.text}</span>
                            ))}
                          </div>
                        ) : <span className="text-xs text-slate-300">—</span>}
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && <tr className="border-t border-slate-200"><td colSpan={colCount} className="py-8 text-center text-slate-400">No groups match.</td></tr>}
              </tbody>
            </table>
          </div>
          {/* The legend sat directly under the last row with nothing between them, so it read as
              a final, half-empty group. One hairline separates the key from the data. */}
          <p className="border-t border-slate-100 px-4 py-2.5 text-[11px] text-slate-400">Docs: <b>I</b>nvoice · <b>F</b>inal Itinerary · <b>V</b>oucher · <b>R</b>ooming · <b>G</b>uide sheet (green = invoice raised). PAX = actual → expected → quoted tier (— until set). Office users see only their groups; payment hidden for Regular/Supervisor. Completed groups auto-archive 14 days after the end date.</p>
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
