"use client";

// P0-2 — Operational summary header. Presentational + two editable snapshot
// fields (route override, arrival/departure flights). All figures arrive
// pre-computed from the server; this component performs NO finance math and
// receives NO profit / cost-total / margin / commission / P&L / AP data.

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { updateHeaderFields } from "../headerActions";
import { HEADER_SAVED, HEADER_SAVE_UNCONFIRMED, headerFieldMessage, type HeaderField } from "@/lib/reservation/headerSave";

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
  releaseLabel: string | null;  // "release 3d (2026-…)" — only while on option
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
  const [saving, setSaving] = useState<HeaderField | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [tone, setTone] = useState<"ok" | "refused" | "unconfirmed">("ok");
  const [route, setRoute] = useState(h.routeOverride);
  const [arr, setArr] = useState(h.flightsArrival);
  const [dep, setDep] = useState(h.flightsDeparture);

  // A-005 — SAVES ARE QUEUED, NEVER DROPPED AND NEVER CONCURRENT.
  //
  // `onBlur` fires as focus LEAVES a field, so tabbing Route → Arrival → Departure starts three
  // saves in a row. Each one re-reads the snapshot server-side and merges into it, so two in
  // flight at once is a lost update: the second read happens before the first write commits, and
  // the middle field silently disappears — which is one of the ways alpha saw "I typed it, I
  // reloaded, it is blank".
  //
  // A `if (busy) return` guard would fix the overlap by DROPPING the second save, which is the
  // same bug wearing a different hat. Chaining costs one ref and loses nothing. `runSave` never
  // rejects, so the chain cannot break and strand every later edit.
  const chain = useRef<Promise<void>>(Promise.resolve());

  async function runSave(field: HeaderField, patch: { route?: string; flightsArrival?: string; flightsDeparture?: string }) {
    setSaving(field);
    setMsg(null);
    try {
      // Contract (headerActions.ts): null = written · string = the server DECIDED against it,
      // nothing written · throw = no usable answer, it MAY be written.
      //
      // ADDENDUM — every one of the three outcomes is now prefixed with the FIELD it belongs to
      // ("Route: Saved."). The three inputs share one message box, and because saves are queued a
      // quick tab through all three writes three messages into it in sequence; an unlabelled
      // refusal among them left the operator unable to tell which value had not landed.
      const refusal = await updateHeaderFields(h.reservationId, patch);
      if (refusal) { setMsg(headerFieldMessage(field, refusal)); setTone("refused"); }
      else { setMsg(headerFieldMessage(field, HEADER_SAVED)); setTone("ok"); }
    } catch {
      // Amber, and deliberately NOT red. A dropped socket or a 503 from a render is not the
      // database saying no — the value may well be on the record, and telling the operator it
      // definitely failed is how a screen teaches people to distrust it.
      setMsg(headerFieldMessage(field, HEADER_SAVE_UNCONFIRMED)); setTone("unconfirmed");
    } finally {
      // Refresh in `finally`: the write may have landed even on the path that threw, so the
      // stat grid must be re-read either way.
      router.refresh();
      setSaving(null);
    }
  }

  function save(field: HeaderField, patch: { route?: string; flightsArrival?: string; flightsDeparture?: string }) {
    if (!h.editable) return;
    chain.current = chain.current.then(() => runSave(field, patch));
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

      {/* A-005 — the header save now SAYS what happened.
          Three tones, the same vocabulary the rest of this screen uses (lib/ui/saveOutcome.ts):
          green = on the record · red = the server decided against it, nothing written ·
          amber = no usable answer, it may be saved, go and look. Before this slice there was no
          region here at all: `save()` ended in a bare `catch { }` and every failure — including
          "you may read this reservation but not edit it" — was discarded in silence.
          `role="alert"` for the two failures so a screen reader is interrupted; `role="status"`
          for the success so it is announced without stealing the operator's place. */}
      {msg && (
        <div
          role={tone === "ok" ? "status" : "alert"}
          aria-live={tone === "ok" ? "polite" : "assertive"}
          aria-atomic="true"
          className={`mb-3 rounded-xl border px-3 py-2 text-sm ${
            tone === "refused" ? "border-red-300 bg-red-50 font-semibold text-red-800"
              : tone === "unconfirmed" ? "border-amber-300 bg-amber-50 font-semibold text-amber-900"
                : "border-emerald-200 bg-emerald-50 text-emerald-800"}`}
        >
          <span className="sr-only">{tone === "refused" ? "Refused. " : tone === "unconfirmed" ? "Not confirmed. " : ""}</span>
          {tone === "refused" ? "⛔ " : tone === "unconfirmed" ? "⚠️ " : "✓ "}{msg}
        </div>
      )}

      {/* An in-flight save is announced rather than enforced. The inputs are deliberately NOT
          disabled while it runs: they used to be, and disabling the box the operator had just
          tabbed INTO dropped their focus mid-sentence, so the next keystrokes went nowhere and
          the field was blank at reload. Overlap is prevented by the queue above, not by taking
          the keyboard away. */}
      {saving && (
        <div role="status" aria-live="polite" className="mb-3 text-xs font-semibold text-slate-500">
          Saving…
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
              onBlur={() => { if (route.trim() !== h.routeOverride) save("route", { route: route.trim() }); }}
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
              onBlur={() => { if (arr.trim() !== h.flightsArrival) save("flightsArrival", { flightsArrival: arr.trim() }); }}
              className={inp + " w-full font-normal"} aria-label="Arrival flight" />
          ) : (h.flightsArrival || "—")}
        </Cell>
        <Cell label="Departure flight">
          {h.editable ? (
            <input value={dep} placeholder="e.g. J2 024 · 18:15" onChange={(e) => setDep(e.target.value)}
              onBlur={() => { if (dep.trim() !== h.flightsDeparture) save("flightsDeparture", { flightsDeparture: dep.trim() }); }}
              className={inp + " w-full font-normal"} aria-label="Departure flight" />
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
