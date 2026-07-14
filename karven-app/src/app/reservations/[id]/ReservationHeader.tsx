"use client";

// P0-2 — Operational summary header. Presentational + two editable snapshot
// fields (route override, arrival/departure flights). All figures arrive
// pre-computed from the server; this component performs NO finance math and
// receives NO profit / cost-total / margin / commission / P&L / AP data.

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { updateHeaderFields } from "../headerActions";

export type HeaderFlag = { level: "red" | "amber"; text: string };
export type HeaderBlackout = { name: string; from_date: string; to_date: string };

export type HeaderData = {
  reservationId: string;
  code: string;
  status: string;
  statusLabel: string;
  partner: string;
  market: string;
  title: string;
  dates: string;            // "2026-11-08 → 2026-11-11" or "—"
  durationLabel: string;    // P2-CORE-1: "3 nights" (NIGHTS, never days) or "—"
  phase: string;            // "departs in 129d" | "day 2 of tour" | "" …
  routeDerived: string;     // auto-derived (shown when no override)
  routeOverride: string;    // snapshot.route ("" when unset)
  flightsArrival: string;
  flightsDeparture: string;
  paxLabel: string;         // "23+1 FOC · names 8/23"
  officesInvolved: string[];
  ownerOffice: string;
  quotationId: string | null;
  serviceConfirmLabel: string; // "5/6 confirmed" | "—"
  paymentState: "none" | "unpaid" | "partial" | "paid";
  paymentLabel: string;     // AR side only
  invoiceLabel: string;     // "INV-… · sent" | "No invoice"
  archiveLabel: string;     // "auto-archives in 7d (…)" | "Archived" | "—"
  releaseLabel: string | null;  // "release in 3d (2026-…)" — only while on option
  releaseLevel: "red" | "amber" | "ok" | null;
  blackouts: HeaderBlackout[];
  flags: HeaderFlag[];
  editable: boolean;        // false for cancelled/archived
};

const chipCls = (level: "red" | "amber") =>
  level === "red" ? "rounded bg-red-100 px-2 py-0.5 text-xs font-bold text-red-700"
    : "rounded bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800";

const STATUS_STYLE: Record<string, string> = {
  option: "bg-amber-100 text-amber-800",
  confirmed: "bg-emerald-100 text-emerald-700",
  in_operation: "bg-sky-100 text-sky-700",
  completed: "bg-slate-200 text-slate-700",
  cancelled: "bg-red-100 text-red-700",
  archived: "bg-slate-100 text-slate-500",
};

const inp = "rounded border border-slate-300 px-2 py-1 text-sm text-slate-800 focus:border-[#16a9c7] focus:outline-none";

function Cell({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg bg-slate-50 px-3 py-2">
      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</div>
      <div className="text-sm font-semibold text-[#1b2c46]">{children}</div>
    </div>
  );
}

export default function ReservationHeader({ h }: { h: HeaderData }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [route, setRoute] = useState(h.routeOverride);
  const [arr, setArr] = useState(h.flightsArrival);
  const [dep, setDep] = useState(h.flightsDeparture);

  async function save(patch: { route?: string; flightsArrival?: string; flightsDeparture?: string }) {
    if (!h.editable) return;
    setBusy(true);
    try { await updateHeaderFields(h.reservationId, patch); router.refresh(); }
    catch { /* surfaced via unchanged UI; card-level msg system stays untouched */ }
    finally { setBusy(false); }
  }

  const paymentTone = h.paymentState === "paid" ? "text-emerald-700" : h.paymentState === "none" ? "text-slate-500" : "text-amber-700";

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" aria-label="Operational summary">
      {/* badges row */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className={`rounded px-2 py-0.5 text-xs font-bold uppercase ${STATUS_STYLE[h.status] ?? "bg-slate-100 text-slate-600"}`}>{h.statusLabel}</span>
        <span className="font-mono text-xs text-slate-500">{h.code}</span>
        <span className="text-sm font-semibold text-slate-700">{h.partner}</span>
        <span className="text-xs text-slate-500">· {h.market}</span>
        {h.phase && <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">{h.phase}</span>}
        {h.releaseLabel && h.releaseLevel && h.releaseLevel !== "ok" && (
          <span className={`${chipCls(h.releaseLevel)} print:hidden`}>⏰ {h.releaseLabel}</span>
        )}
        <span className="print:hidden">
          {h.flags.map((f, i) => <span key={i} className={chipCls(f.level) + " mr-1"}>{f.text}</span>)}
        </span>
      </div>

      {/* blackout banner */}
      {h.blackouts.length > 0 && (
        <div className="mb-3 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          ⚠ Blackout overlaps these dates: {h.blackouts.map((b) => `${b.name} (${b.from_date} → ${b.to_date})`).join("; ")}
        </div>
      )}

      {/* stat grid */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        <Cell label="Dates">{h.dates}</Cell>
        <Cell label="Duration">{h.durationLabel}</Cell>
        <Cell label="Route">
          {h.editable ? (
            <input
              value={route}
              placeholder={h.routeDerived || "e.g. Baku → Gabala → Sheki"}
              onChange={(e) => setRoute(e.target.value)}
              onBlur={() => { if (route.trim() !== h.routeOverride) save({ route: route.trim() }); }}
              disabled={busy}
              className={inp + " w-full font-normal"}
              aria-label="Route (editable override)"
            />
          ) : (h.routeOverride || h.routeDerived || "—")}
        </Cell>
        <Cell label="PAX">{h.paxLabel}</Cell>
        <Cell label="Offices">{h.officesInvolved.join(" · ") || h.ownerOffice}</Cell>
        <Cell label="Owner office">{h.ownerOffice}</Cell>
        <Cell label="Source quote">
          {h.quotationId
            ? <Link href={`/quotations/${h.quotationId}/sales-itinerary`} target="_blank" rel="noopener noreferrer" className="text-[#0c6f84] hover:underline">open quotation ↗<span className="sr-only"> (opens in a new tab)</span></Link>
            : <span className="text-slate-500">—</span>}
        </Cell>
        <Cell label="Arrival flight">
          {h.editable ? (
            <input value={arr} placeholder="e.g. J2 023 · 10:40" onChange={(e) => setArr(e.target.value)}
              onBlur={() => { if (arr.trim() !== h.flightsArrival) save({ flightsArrival: arr.trim() }); }}
              disabled={busy} className={inp + " w-full font-normal"} aria-label="Arrival flight" />
          ) : (h.flightsArrival || "—")}
        </Cell>
        <Cell label="Departure flight">
          {h.editable ? (
            <input value={dep} placeholder="e.g. J2 024 · 18:15" onChange={(e) => setDep(e.target.value)}
              onBlur={() => { if (dep.trim() !== h.flightsDeparture) save({ flightsDeparture: dep.trim() }); }}
              disabled={busy} className={inp + " w-full font-normal"} aria-label="Departure flight" />
          ) : (h.flightsDeparture || "—")}
        </Cell>
        <Cell label="Services">{h.serviceConfirmLabel}</Cell>
        <Cell label="Payment"><span className={paymentTone}>{h.paymentLabel}</span></Cell>
        <Cell label="Invoice">{h.invoiceLabel}</Cell>
        <Cell label="Archive">{h.archiveLabel}</Cell>
      </div>
    </section>
  );
}
