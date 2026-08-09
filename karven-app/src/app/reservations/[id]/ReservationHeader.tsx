"use client";

// P0-2 — Operational summary header. Presentational + two editable snapshot
// fields (route override, arrival/departure flights). All figures arrive
// pre-computed from the server; this component performs NO finance math and
// receives NO profit / cost-total / margin / commission / P&L / AP data.

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { updateHeaderFields } from "../headerActions";
import { linkReservationPartner } from "../linkPartnerActions";
import {
  linkConfirmPrompt, LINK_CONFIRM_TITLE, LINK_CONFIRM_ACTION, LINK_CONFIRM_CANCEL,
} from "@/lib/partner/linkPartner";
import { HEADER_SAVED, HEADER_SAVE_UNCONFIRMED, headerFieldMessage, type HeaderField } from "@/lib/reservation/headerSave";

export type HeaderFlag = { level: "red" | "amber"; text: string };
export type HeaderBlackout = { name: string; from_date: string; to_date: string };

export type HeaderData = {
  reservationId: string;
  code: string;
  status: string;
  statusLabel: string;
  partner: string;
  /** PCL-02 — the repair control's inputs, all decided on the SERVER.
   *  `linkablePartners` arrives EMPTY unless the reader may link, so the control has nothing to
   *  show even if the flag were ignored; the flag is what decides whether it renders at all. */
  canLinkPartner?: boolean;
  linkablePartners?: { id: string; name: string }[];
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

  // PCL-02 — the link-partner repair control keeps its own state, deliberately separate from the
  // header's queued field saves: this is a one-shot operation, not an on-blur field, and it must
  // not interleave with them or share their message line. The handler itself is defined BELOW the
  // field-save code on purpose — see the note there.
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkId, setLinkId] = useState("");
  const [linking, setLinking] = useState(false);
  const [linkMsg, setLinkMsg] = useState<string | null>(null);
  const [linkOk, setLinkOk] = useState(false);
  // MINOR-2 — the write is IRREVERSIBLE (linkDecision refuses every later attempt and no unlink
  // exists), so it sits behind an explicit confirm step that names the chosen partner.
  const [linkConfirming, setLinkConfirming] = useState(false);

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

  // PCL-02 — DEFINED HERE, BELOW runSave, ON PURPOSE. Two guards on the field-save path anchor
  // themselves to the FIRST `} catch {` and the FIRST `} finally {` in this file; putting a second
  // try/catch above runSave silently re-pointed them at the wrong function, so they still passed
  // while asserting nothing about the path they were written for. Order is load-bearing.
  /** Step one: nothing is written. It only moves the control into its confirm state. */
  function askLinkConfirm() {
    if (linking) return;
    if (!linkId) { setLinkOk(false); setLinkMsg("Choose a partner to link."); return; }
    setLinkMsg(null); setLinkConfirming(true);
  }

  /** Step two: the write. Reachable only from the confirm panel. */
  async function doLinkPartner() {
    if (linking) return; // one in flight at a time
    if (!linkId) { setLinkOk(false); setLinkMsg("Choose a partner to link."); return; }
    setLinking(true); setLinkMsg(null);
    try {
      const res = await linkReservationPartner(h.reservationId, linkId);
      setLinkOk(res.ok);
      setLinkMsg(res.ok ? res.data : res.message);
      if (res.ok) { setLinkOpen(false); setLinkConfirming(false); router.refresh(); }
    } catch {
      // The action returns its refusals as data, so reaching here means the answer was LOST, not
      // that a rule said no — and a lost answer may have committed. Say that, rather than
      // inviting a retry that could link twice.
      setLinkOk(false);
      setLinkMsg("KARVEN could not confirm whether the partner was linked. Reload the page and check before trying again.");
    } finally {
      setLinking(false);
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
        {/* PCL-02 — the repair control. Deliberately quiet: one link that opens one select, only
            on a booking that has no partner record and only for a reader who may link. It is not
            a catalogue browser and must never become one.

            NOTHING IN IT IS `disabled`. PR #113 removed disabled-mid-save from this header because
            disabling a control under the operator's cursor moves focus to the body and loses their
            place; two suites now guard the whole FILE against it in any spelling. The double-submit
            protection lives in the handler (`if (linking) return`) — which is the guarantee that
            actually mattered — and the button only reports the state. */}
        {h.canLinkPartner && (
          <span className="print:hidden">
            {!linkOpen ? (
              <button type="button" onClick={() => { setLinkOpen(true); setLinkMsg(null); }}
                className="rounded border border-dashed border-slate-300 px-2 py-0.5 text-xs font-semibold text-slate-500 hover:border-[#16a9c7] hover:text-[#0c6f84]">
                Link partner record
              </button>
            ) : linkConfirming ? (
              /* MINOR-2 — the confirm step. It names the partner, states what changes downstream,
                 and says plainly that this screen cannot undo it. Nothing has been written yet. */
              <span role="group" aria-label={LINK_CONFIRM_TITLE}
                className="inline-flex max-w-md flex-wrap items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2 py-1.5">
                <span className="block w-full text-[11px] font-semibold text-amber-900">{LINK_CONFIRM_TITLE}</span>
                <span className="block w-full text-[11px] leading-snug text-amber-800">
                  {linkConfirmPrompt((h.linkablePartners ?? []).find((p) => p.id === linkId)?.name)}
                </span>
                <button type="button" onClick={doLinkPartner} aria-busy={linking}
                  className="rounded bg-amber-600 px-2 py-0.5 text-xs font-semibold text-white hover:bg-amber-700">
                  {linking ? "Linking…" : LINK_CONFIRM_ACTION}
                </button>
                <button type="button" onClick={() => setLinkConfirming(false)}
                  className="rounded border border-amber-300 bg-white px-2 py-0.5 text-xs font-semibold text-amber-900">
                  {LINK_CONFIRM_CANCEL}
                </button>
              </span>
            ) : (
              <span className="inline-flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1">
                <select value={linkId} onChange={(e) => setLinkId(e.target.value)}
                  aria-label="Partner record to link"
                  className="rounded border border-slate-300 bg-white px-2 py-0.5 text-xs text-slate-800 focus:border-[#16a9c7] focus:outline-none">
                  <option value="">— choose a partner —</option>
                  {(h.linkablePartners ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                <button type="button" onClick={askLinkConfirm}
                  className="rounded bg-[#16a9c7] px-2 py-0.5 text-xs font-semibold text-white hover:bg-[#1391ab]">
                  Link
                </button>
                <button type="button" onClick={() => { setLinkOpen(false); setLinkMsg(null); }}
                  className="rounded border border-slate-300 bg-white px-2 py-0.5 text-xs font-semibold text-slate-600">
                  Cancel
                </button>
              </span>
            )}
            {linkMsg && (
              <span className={`ml-1.5 text-xs ${linkOk ? "text-emerald-700" : "text-red-700"}`} role="status">{linkMsg}</span>
            )}
          </span>
        )}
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
