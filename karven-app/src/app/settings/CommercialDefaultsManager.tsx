"use client";

// P1-A2/S2 — quotation commercial defaults (leaders/FOC + pricing tier ladder).
// Seeds BLANK NEW quotations only — saved quotes, templates, reservations and
// already sent prices are never changed (owner Q4). Markup values are internal
// and never printed on client documents. Admin/Master only (server action + RLS
// enforce; UI mirrors via canEdit).

import { useState } from "react";
import { useRouter } from "next/navigation";
import { saveCommercialDefaults } from "./actions";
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
  const [msg, setMsg] = useState<string | null>(null);

  const set = (i: number, patch: Partial<Row>) => setRows((p) => p.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  const reset = () => { setLdr(String(DEFAULT_LEADERS)); setRows(toRows(DEFAULT_TIERS)); setMsg("Restored built-in defaults — press Save to apply."); };

  async function save() {
    setBusy(true); setMsg(null);
    try {
      const tiersOut: Tier[] = rows.map((r) => ({
        pax: parseInt(r.pax, 10), veh: r.veh as Tier["veh"],
        pct: parseFloat(r.pct), pp: parseFloat(r.pp) || 0,
        ...(r.note.trim() ? { note: r.note.trim() } : {}),
      }));
      await saveCommercialDefaults({ leaders: parseInt(ldr, 10), tiers: tiersOut });
      setMsg("Saved ✓ — new quotations will start from this ladder (saved quotes and templates are unchanged).");
      router.refresh();
    } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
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
      {msg && <p className={`mt-2 text-sm ${msg.startsWith("Saved") || msg.startsWith("Restored") ? "text-emerald-700" : "text-red-600"}`}>{msg}</p>}
    </section>
  );
}
