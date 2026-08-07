"use client";

// S3e-6 — the holds board SCREEN. Display + filters only: no buttons that change data, no
// server actions imported — the row's code links to the reservation where people act.
import { useMemo, useState } from "react";
import Link from "next/link";
import { stayLabel } from "@/lib/reservation/holdStay";
import PageHeader from "@/components/nav/PageHeader";
import { formatDMY } from "@/lib/format/date";
import {
  filterHoldsBoard, holdOnClosedReservation, CLOSED_STILL_HELD_TEXT,
  type HoldsBoardRow, type HoldsBoardView,
} from "@/lib/reservation/holdsBoard";
import { RESERVATION_LABEL, type ReservationStatus } from "@/lib/quote/status";
import { holdAlertText, holdAlertVocabulary } from "@/lib/reservation/holdAlerts";

const VIEWS: { key: HoldsBoardView; label: string }[] = [
  { key: "all", label: "All" },
  { key: "overdue", label: "Overdue" },
  { key: "no_deadline", label: "No deadline" },
  { key: "due_soon", label: "Due soon" },
  { key: "held", label: "Held" },
  { key: "requested", label: "Requested / Waiting" },
];

// S3e-4b — the board mixes options with confirmed and in-operation groups, so each row takes
// its words from its OWN reservation status: an option says "Overdue", a confirmed booking says
// "Hotel release overdue". The filter chips above stay generic — they select a clock state, not
// a kind of reservation.
const clockChip = (r: HoldsBoardRow): { text: string; cls: string } | null => {
  const T = holdAlertText(holdAlertVocabulary(r.resStatus));
  if (r.clock.state === "overdue") return { text: `${T.overdue} ${Math.abs(r.clock.daysLeft ?? 0)}d`, cls: "bg-red-100 text-red-700" };
  // Both states take the LOCKED phrase verbatim, and the dashboard panel builds its chip the
  // same way — a person moving between the board and the dashboard reads the identical words
  // about the identical row. (The dense cockpit and header chips use the short "Hotel release
  // Nd" form instead: they mirror the option chips' short "release Nd" and have no "· Nd left"
  // tail to hang a longer phrase on.)
  if (r.clock.state === "due_soon") return { text: `${T.due_soon} · ${r.clock.daysLeft}d left`, cls: "bg-amber-100 text-amber-800" };
  return null;
};

export default function HoldsBoardClient({ rows, officeCodes, possiblyTruncated, loadError }: {
  rows: HoldsBoardRow[]; officeCodes: string[]; possiblyTruncated: boolean; loadError: boolean;
}) {
  const [view, setView] = useState<HoldsBoardView>("all");
  const [office, setOffice] = useState("");
  const [q, setQ] = useState("");

  const filtered = useMemo(() => filterHoldsBoard(rows, { view, office, q }), [rows, view, office, q]);
  const counts = useMemo(() => ({
    overdue: rows.filter((r) => r.clock.state === "overdue").length,
    noDeadline: rows.filter((r) => r.noDeadline).length,
    dueSoon: rows.filter((r) => r.clock.state === "due_soon").length,
    held: rows.filter((r) => r.holdState === "held").length,
    requested: rows.filter((r) => r.holdState === "requested").length,
  }), [rows]);

  return (
    <main className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-7xl space-y-5">
        <PageHeader
          breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Hotel holds" }]}
          title="Hotel holds"
          description="Every live hold line across the reservations you can see — urgency first. Read-only: open the reservation to act; nothing is ever released from here."
        />

        {/* KPI chips — every number below counts hold LINES, not reservations. */}
        <div className="flex flex-wrap gap-2">
          <Kpi label="Overdue lines" value={String(counts.overdue)} accent={counts.overdue > 0} />
          <Kpi label="No deadline" value={String(counts.noDeadline)} accent={counts.noDeadline > 0} />
          <Kpi label="Due-soon lines" value={String(counts.dueSoon)} accent={counts.dueSoon > 0} />
          <Kpi label="Held lines" value={String(counts.held)} />
          <Kpi label="Waiting lines" value={String(counts.requested)} />
        </div>

        {loadError && (
          <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">
            Some hold data could not be loaded — this board may be incomplete or empty because of a loading
            problem, NOT because nothing is held. Reload the page; if it repeats, tell an administrator.
          </p>
        )}
        {possiblyTruncated && (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            Showing the first 1000 hold lines by earliest release date — the far-future and undated tail may be
            cut. The overdue head of the list is always inside the page.
          </p>
        )}

        <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-2.5">
            <div className="flex flex-wrap gap-1">
              {VIEWS.map((v) => (
                <button key={v.key} onClick={() => setView(v.key)}
                  className={`rounded-lg px-2.5 py-1 text-sm font-semibold ${view === v.key ? "bg-[#16a9c7] text-white" : "border border-slate-300 bg-white text-slate-700 hover:border-[#16a9c7]"}`}>
                  {v.label}
                </button>
              ))}
            </div>
            <div className="flex-1" />
            <span className="text-xs text-slate-500">{filtered.length} line(s)</span>
            <select value={office} onChange={(e) => setOffice(e.target.value)} aria-label="Office filter"
              className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-700 focus:border-[#16a9c7] focus:outline-none">
              <option value="">Office: all</option>
              {officeCodes.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search code / partner / hotel…"
              className="w-52 rounded-lg border border-slate-300 px-2 py-1.5 text-sm focus:border-[#16a9c7] focus:outline-none" />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wide text-slate-600">
                  <th className="px-4 py-2" scope="col">Code</th><th scope="col">Partner / group</th>
                  {/* DR-1 — "Stay" beside the hotel; "Release date" keeps its own column further
                      right. On this board the two are most easily confused, because the board exists
                      to chase deadlines — so they are never adjacent and never share a word. */}
                  <th scope="col">Reservation</th><th scope="col">Hotel</th><th scope="col">Stay</th><th scope="col">Room type</th>
                  <th className="text-right" scope="col">Rooms</th><th scope="col">Release date</th>
                  <th scope="col">Hold</th><th scope="col">Office</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((r) => {
                  const chip = clockChip(r);
                  const closed = holdOnClosedReservation(r);
                  return (
                    <tr key={r.holdId} className="border-t border-slate-100 align-top text-slate-800">
                      <td className="px-4 py-2 font-mono text-xs font-semibold">
                        <Link href={`/reservations/${r.reservationId}`} prefetch={false} className="text-[#0c6f84] hover:underline">{r.code}</Link>
                      </td>
                      <td className="max-w-[220px]"><div className="truncate" title={`${r.partner} · ${r.title}`}>{r.partner}<span className="text-slate-400"> · {r.title || "—"}</span></div></td>
                      <td>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600">{RESERVATION_LABEL[r.resStatus as ReservationStatus] ?? r.resStatus}</span>
                        {closed && <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800" title="The reservation is finished or cancelled, but this line still holds rooms at the hotel — open the reservation and decide.">{CLOSED_STILL_HELD_TEXT}</span>}
                      </td>
                      <td className="whitespace-nowrap">{r.hotel}</td>
                      <td className="whitespace-nowrap text-slate-600" title={r.checkIn || r.checkOut ? `Check-in ${r.checkIn ?? "?"} · Check-out ${r.checkOut ?? "?"}` : "No stay dates recorded"}>{stayLabel({ check_in: r.checkIn, check_out: r.checkOut })}</td>
                      <td className="uppercase text-slate-600">{r.roomTypeLabel}</td>
                      <td className="text-right tabular-nums">{r.rooms}</td>
                      <td className="whitespace-nowrap text-xs">
                        {formatDMY(r.releaseDate)}
                        {chip && <span className={`ml-1 rounded px-1.5 py-0.5 text-[10px] font-bold ${chip.cls}`}>{chip.text}</span>}
                        {r.noDeadline && <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800" title="Rooms are held on a live reservation, but no release date is set — nothing counts down. Open the reservation and set the hotel's date.">No deadline</span>}
                      </td>
                      <td><span className={`rounded px-1.5 py-0.5 text-[11px] font-bold ${r.holdState === "held" ? "bg-emerald-100 text-emerald-700" : "bg-amber-50 text-amber-800"}`}>{r.holdStatusLabel}</span></td>
                      <td className="text-xs font-semibold text-slate-600">{r.officeCode}</td>
                    </tr>
                  );
                })}
                {/* colSpan follows the TEN headers above. DR-1 added "Stay" and left this at 9, so
                    the empty row under-spanned the table by one column and the message sat short of
                    the right edge. Both tables are now counted by a guard rather than eyeballed —
                    a literal number in a test only records the drift, it does not prevent it. */}
                {filtered.length === 0 && (
                  <tr><td colSpan={10} className="py-8 text-center text-slate-400">
                    {rows.length === 0
                      ? "No live hold lines anywhere you can see — nothing is held or waiting right now."
                      : "No hold lines match the filters."}
                  </td></tr>
                )}
              </tbody>
            </table>
          </div>
          <p className="px-4 py-2 text-[11px] text-slate-400">
            The countdown runs while the reservation is live — on option, confirmed or in operation — and only on Held
            (hotel-confirmed) dated lines: a Waiting line is just an ask, so it shows its date without a clock, and its
            Rooms number is the rooms ASKED for, not held. On Held lines, Rooms is net of any partial release. An amber
            &ldquo;{CLOSED_STILL_HELD_TEXT}&rdquo; marker means the tour is finished or cancelled while rooms still
            stand at the hotel — open the reservation and decide. Office scope: you see exactly the reservations your
            account may see, nothing wider.
          </p>
        </section>
      </div>
    </main>
  );
}

function Kpi({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className={`min-w-[120px] rounded-xl border px-3 py-2 shadow-sm ${accent ? "border-amber-300 bg-amber-50" : "border-slate-200 bg-white"}`}>
      <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{label}</div>
      <div className="text-lg font-extrabold tabular-nums text-[#1b2c46]">{value}</div>
    </div>
  );
}
