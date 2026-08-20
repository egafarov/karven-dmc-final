"use client";

// P1-A2/S2 — quotation commercial defaults (leaders/FOC + pricing tier ladder).
// Seeds BLANK NEW quotations only — saved quotes, templates, reservations and
// already sent prices are never changed (owner Q4). Markup values are internal
// and never printed on client documents. Admin/Master only (server action + RLS
// enforce; UI mirrors via canEdit).

import { useState } from "react";
import { useRouter } from "next/navigation";
import { saveCommercialDefaults } from "./actions";
import ScreenMessageBox from "@/components/ui/ScreenMessageBox";
import { SETTINGS_WRITE_SUBJECTS, settingsUnconfirmedMessage, settingsWriteScreenMessage } from "@/lib/settings/writeOutcome";
import { type ScreenMessage } from "@/lib/ui/saveOutcome";

// SET-WRITE-01 — the action ANSWERS what it decided; the catch is only for the answer that
// never arrived, and it deliberately does not read the error at all. There is nothing an Error
// object can tell this screen that the server has not already said in an authored sentence, and
// everything it CAN tell it — PostgREST text, a masked framework digest — is unsafe.
const SUBJECT = SETTINGS_WRITE_SUBJECTS.saveCommercialDefaults;
const RESTORED: ScreenMessage = { text: "Restored built-in defaults — press Save to apply.", tone: "ok" };
import { DEFAULT_TIERS, DEFAULT_LEADERS, TIERS_MAX } from "@/lib/settings/config";
import type { Tier } from "@/lib/pricing/engine";

const inp = "rounded border border-slate-300 bg-white px-2 py-1 text-sm text-slate-800 focus:border-[#16a9c7] focus:outline-none focus:ring-1 focus:ring-[#16a9c7]";
const VEHS = ["sedan", "sprinter", "midi", "bus"] as const;

type Row = { note: string; pax: string; veh: string; pct: string; pp: string };
const toRows = (tiers: readonly Tier[]): Row[] =>
  tiers.map((t) => ({ note: t.note ?? "", pax: String(t.pax), veh: t.veh, pct: String(t.pct), pp: String(t.pp) }));

export default function CommercialDefaultsManager({ leaders, tiers, canEdit }: { leaders: number; tiers: Tier[]; canEdit: boolean }) {
  const router = useRouter();
  const [ldr, setLdr] = useState(String(leaders));
  const [rows, setRows] = useState<Row[]>(() => toRows(tiers));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<ScreenMessage | null>(null);

  const set = (i: number, patch: Partial<Row>) => setRows((p) => p.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  const reset = () => { setLdr(String(DEFAULT_LEADERS)); setRows(toRows(DEFAULT_TIERS)); setMsg(RESTORED); };

  async function save() {
    setBusy(true); setMsg(null);
    try {
      const tiersOut: Tier[] = rows.map((r) => ({
        pax: parseInt(r.pax, 10), veh: r.veh as Tier["veh"],
        pct: parseFloat(r.pct), pp: parseFloat(r.pp) || 0,
        ...(r.note.trim() ? { note: r.note.trim() } : {}),
      }));
      setMsg(settingsWriteScreenMessage(await saveCommercialDefaults({ leaders: parseInt(ldr, 10), tiers: tiersOut }), SUBJECT));
      router.refresh();
    } catch { setMsg(settingsUnconfirmedMessage(SUBJECT)); } finally { setBusy(false); }
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="mb-1 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Quotation commercial defaults</h2>
      <p className="mb-3 text-xs text-slate-500">Seeds <b>new</b> quotations only. Saved quotes, templates, reservations and already sent prices are never changed. Markup values are internal and never appear on client documents.</p>
      <fieldset disabled={!canEdit || busy} className="space-y-3">
        <label className="block text-sm text-slate-700"><div className="mb-1 text-xs font-semibold uppercase text-slate-500">Leaders / FOC default (0–10)</div>
          <input type="number" min={0} max={10} value={ldr} onChange={(e) => setLdr(e.target.value)} className={inp + " w-24"} aria-label="Leaders default" /></label>
        <div>
          <div className="mb-1 text-xs font-semibold uppercase text-slate-500">Default pricing tiers (markup ladder)</div>
          <p className="mb-2 text-xs text-slate-500">The same group size can appear more than once as different <b>transport options</b> — e.g. <b>10+1 Midi</b> and <b>10+1 Sprinter</b> are one 10+1 group, not two separate tiers. The label names the transport option; the vehicle changes the price.</p>
          {/* SETTINGS-COMMERCIAL-01 — visible column headers for the ladder editor. The two
              money columns previously relied on placeholder text, which disappears the moment a
              value is typed, so a filled ladder showed two unexplained numeric fields. Wording and
              order mirror the quote builder's own tier table, so an operator reads the same column
              names in both screens. Each header cell repeats its input's width class EXACTLY, so
              the headers sit over their own columns. Hidden below `md`: the editor row is ~586px
              wide and starts wrapping under a ~676px viewport, where a fixed header row would no
              longer line up with anything — the per-field aria-labels below still name every
              control there. aria-hidden because every input already carries its own aria-label,
              so this row is decoration for the eye only.
              Font size is 10px, not the quote table's 11px, and that is measured rather than
              taste: the longest header is 70.3px wide at 11px in the widest common UI fallback,
              inside a 72px content box — 1.7px of slack, i.e. an overflow into the neighbouring
              header on any machine with a slightly wider font. At 10px the worst case is 8.1px
              of slack. Widening the column instead would have moved the inputs, which this task
              must not do. */}
          <div aria-hidden="true" className="mb-1 hidden items-center gap-2 text-[10px] font-semibold uppercase tracking-wide text-slate-500 md:flex">
            <span className="w-40 shrink-0 pl-2">Label</span>
            <span className="w-20 shrink-0 pr-2 text-right">Pax</span>
            <span className="w-28 shrink-0 pl-2">Vehicle</span>
            <span className="w-20 shrink-0 whitespace-nowrap pr-2 text-right">Markup %</span>
            <span className="w-24 shrink-0 whitespace-nowrap pr-2 text-right">Markup / PP</span>
          </div>
          <div className="space-y-2">
            {rows.map((r, i) => (
              <div key={i} className="flex flex-wrap items-center gap-2">
                <input value={r.note} onChange={(e) => set(i, { note: e.target.value })} placeholder="label (e.g. 23+1 FOC)" maxLength={60} className={inp + " w-40"} aria-label={`Tier ${i + 1} label`} />
                <input value={r.pax} onChange={(e) => set(i, { pax: e.target.value })} type="number" min={1} max={500} placeholder="pax" className={inp + " w-20 text-right"} aria-label={`Tier ${i + 1} pax`} />
                <select value={r.veh} onChange={(e) => set(i, { veh: e.target.value })} className={inp + " w-28"} aria-label={`Tier ${i + 1} vehicle`}>
                  {VEHS.map((v) => <option key={v} value={v}>{v}</option>)}
                </select>
                <input value={r.pct} onChange={(e) => set(i, { pct: e.target.value })} type="number" min={0} max={100} step="any" placeholder="%" className={inp + " w-20 text-right"} aria-label={`Tier ${i + 1} markup pct`} />
                <input value={r.pp} onChange={(e) => set(i, { pp: e.target.value })} type="number" min={0} max={10000} step="any" placeholder="/pp" className={inp + " w-24 text-right"} aria-label={`Tier ${i + 1} markup pp`} />
                <button type="button" onClick={() => setRows((p) => p.filter((_, k) => k !== i))} disabled={rows.length <= 1}
                  className="px-1 text-slate-400 hover:text-red-600 disabled:opacity-30" title="Remove tier">✕</button>
              </div>
            ))}
          </div>
          <div className="mt-2 flex items-center gap-2">
            {rows.length < TIERS_MAX && (
              <button type="button" onClick={() => setRows((p) => [...p, { note: "", pax: "10", veh: "sprinter", pct: "15", pp: "0" }])}
                className="rounded-lg border border-dashed border-slate-300 px-3 py-1 text-xs font-semibold text-slate-600 hover:border-[#16a9c7]">+ tier</button>
            )}
            <button type="button" onClick={reset}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-600 hover:border-[#16a9c7]">Reset to built-in defaults</button>
            {canEdit && <button type="button" onClick={save}
              className="rounded-lg bg-[#16a9c7] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#1391ab] disabled:opacity-50">{busy ? "Saving…" : "Save commercial defaults"}</button>}
          </div>
        </div>
      </fieldset>
      <ScreenMessageBox message={msg} className="mt-2" />
    </section>
  );
}
