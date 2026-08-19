"use client";

// P1-A2/S1 — quote & document defaults (tenant_settings.config).
// Validity pre-fills NEW quotations; child policy + package excludes are printed
// on the Sales Itinerary AT RENDER TIME (all documents, old and new — owner Q8).
// Admin/Master only (server action + RLS enforce; UI mirrors via canEdit).

import { useState } from "react";
import { useRouter } from "next/navigation";
import { saveQuoteDocumentDefaults } from "./actions";
import ScreenMessageBox from "@/components/ui/ScreenMessageBox";
import { SETTINGS_WRITE_SUBJECTS, settingsUnconfirmedMessage, settingsWriteScreenMessage } from "@/lib/settings/writeOutcome";
import { type ScreenMessage } from "@/lib/ui/saveOutcome";

// SET-WRITE-01 — the action ANSWERS what it decided; the catch is only for the answer that
// never arrived, and it deliberately does not read the error at all. There is nothing an Error
// object can tell this screen that the server has not already said in an authored sentence, and
// everything it CAN tell it — PostgREST text, a masked framework digest — is unsafe.
const SUBJECT = SETTINGS_WRITE_SUBJECTS.saveQuoteDocumentDefaults;

const inp = "w-full rounded border border-slate-300 bg-white px-2 py-1 text-sm text-slate-800 focus:border-[#16a9c7] focus:outline-none focus:ring-1 focus:ring-[#16a9c7]";

export default function QuoteDocDefaultsManager({ validityDays, childPolicy, packageExcludes, canEdit }: {
  validityDays: number; childPolicy: string[]; packageExcludes: string[]; canEdit: boolean;
}) {
  const router = useRouter();
  const [days, setDays] = useState(String(validityDays));
  const [policy, setPolicy] = useState(childPolicy.join("\n"));
  const [excludes, setExcludes] = useState(packageExcludes.join("\n"));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<ScreenMessage | null>(null);

  async function save() {
    setBusy(true); setMsg(null);
    try {
      setMsg(settingsWriteScreenMessage(await saveQuoteDocumentDefaults({
        validityDays: parseInt(days, 10),
        childPolicy: policy.split("\n"),
        packageExcludes: excludes.split("\n"),
      }), SUBJECT));
      router.refresh();
    } catch { setMsg(settingsUnconfirmedMessage(SUBJECT)); } finally { setBusy(false); }
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="mb-1 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Quote &amp; document defaults</h2>
      <p className="mb-3 text-xs text-slate-500">Validity pre-fills <b>new</b> quotations (editable per quote). Child policy and package excludes are printed on the <b>Sales Itinerary at render time</b> — changing them affects how all itineraries print from now on. One line per bullet; max 10 lines.</p>
      <fieldset disabled={!canEdit || busy} className="space-y-3">
        <label className="block text-sm text-slate-700"><div className="mb-1 text-xs font-semibold uppercase text-slate-500">Default quotation validity (days, 1–120)</div>
          <input type="number" min={1} max={120} value={days} onChange={(e) => setDays(e.target.value)} className={inp + " w-28"} aria-label="Default validity days" /></label>
        <label className="block text-sm text-slate-700"><div className="mb-1 text-xs font-semibold uppercase text-slate-500">Child policy (Sales Itinerary bullets)</div>
          <textarea value={policy} onChange={(e) => setPolicy(e.target.value)} rows={4} className={inp} aria-label="Child policy lines" /></label>
        <label className="block text-sm text-slate-700"><div className="mb-1 text-xs font-semibold uppercase text-slate-500">Package excludes (Sales Itinerary bullets)</div>
          <textarea value={excludes} onChange={(e) => setExcludes(e.target.value)} rows={5} className={inp} aria-label="Package excludes lines" /></label>
        {canEdit && <button type="button" onClick={save}
          className="rounded-lg bg-[#16a9c7] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#1391ab] disabled:opacity-50">{busy ? "Saving…" : "Save defaults"}</button>}
      </fieldset>
      <ScreenMessageBox message={msg} className="mt-2" />
    </section>
  );
}
