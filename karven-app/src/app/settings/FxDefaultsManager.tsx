"use client";

// P1-A1 — tenant FX defaults editor (tenant_settings.config.fxDefaults).
// Units per USD; pre-fills NEW quotations only — saved quotes keep their frozen
// snapshot FX. Empty list = the builder's current hardcoded defaults (D12).
// Admin/Master only (server action + RLS enforce; UI mirrors via canEdit).

import { useState } from "react";
import { useRouter } from "next/navigation";
import { saveFxDefaults } from "./actions";
import ScreenMessageBox from "@/components/ui/ScreenMessageBox";
import { SETTINGS_WRITE_SUBJECTS, settingsUnconfirmedMessage, settingsWriteScreenMessage } from "@/lib/settings/writeOutcome";
import { type ScreenMessage } from "@/lib/ui/saveOutcome";

// SET-WRITE-01 — the action ANSWERS what it decided; the catch is only for the answer that
// never arrived, and it deliberately does not read the error at all. There is nothing an Error
// object can tell this screen that the server has not already said in an authored sentence, and
// everything it CAN tell it — PostgREST text, a masked framework digest — is unsafe.
const SUBJECT = SETTINGS_WRITE_SUBJECTS.saveFxDefaults;

const inp = "rounded border border-slate-300 bg-white px-2 py-1 text-sm text-slate-800 focus:border-[#16a9c7] focus:outline-none focus:ring-1 focus:ring-[#16a9c7]";

type Row = { ccy: string; rate: string };

export default function FxDefaultsManager({ fxDefaults, canEdit }: { fxDefaults: Record<string, number>; canEdit: boolean }) {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>(() => {
    const e = Object.entries(fxDefaults);
    return e.length ? e.map(([ccy, rate]) => ({ ccy, rate: String(rate) })) : [];
  });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<ScreenMessage | null>(null);

  const set = (i: number, patch: Partial<Row>) => setRows((p) => p.map((r, k) => (k === i ? { ...r, ...patch } : r)));

  async function save() {
    setBusy(true); setMsg(null);
    try {
      const fx: Record<string, number> = {};
      for (const r of rows) {
        const ccy = r.ccy.trim().toUpperCase();
        const rate = parseFloat(r.rate);
        if (ccy && Number.isFinite(rate) && rate > 0) fx[ccy] = rate;
      }
      setMsg(settingsWriteScreenMessage(await saveFxDefaults(fx), SUBJECT));
      router.refresh();
    } catch { setMsg(settingsUnconfirmedMessage(SUBJECT)); } finally { setBusy(false); }
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="mb-1 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">FX defaults (units per USD)</h2>
      <p className="mb-3 text-xs text-slate-500">Pre-fill the FX table of every <b>new</b> quotation. Saved quotations keep their frozen snapshot FX. Leave empty to use the built-in defaults. USD is always 1.</p>
      <fieldset disabled={!canEdit || busy} className="space-y-2">
        {rows.map((r, i) => (
          <div key={i} className="flex items-center gap-2">
            <input value={r.ccy} onChange={(e) => set(i, { ccy: e.target.value })} placeholder="AZN" maxLength={3} className={inp + " w-20 uppercase"} aria-label={`Currency ${i + 1}`} />
            <input value={r.rate} onChange={(e) => set(i, { rate: e.target.value })} placeholder="1.70" type="number" step="any" min="0" className={inp + " w-28 text-right"} aria-label={`Rate ${i + 1}`} />
            <button type="button" onClick={() => setRows((p) => p.filter((_, k) => k !== i))} className="px-1 text-slate-400 hover:text-red-600" title="Remove">✕</button>
          </div>
        ))}
        <div className="flex items-center gap-2 pt-1">
          <button type="button" onClick={() => setRows((p) => [...p, { ccy: "", rate: "" }])}
            className="rounded-lg border border-dashed border-slate-300 px-3 py-1 text-xs font-semibold text-slate-600 hover:border-[#16a9c7]">+ currency</button>
          {canEdit && <button type="button" onClick={save}
            className="rounded-lg bg-[#16a9c7] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#1391ab] disabled:opacity-50">{busy ? "Saving…" : "Save FX defaults"}</button>}
        </div>
      </fieldset>
      <ScreenMessageBox message={msg} className="mt-2" />
    </section>
  );
}
