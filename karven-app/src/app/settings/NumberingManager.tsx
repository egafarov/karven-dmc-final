"use client";

// P1-A3 — document numbering rules (tenant_settings.config.numbering).
// Reservation + quotation patterns only: invoice numbers are the per-tenant DB
// sequence (INV-00001) by design and are NOT pattern-configurable (owner D1).
// Patterns apply to NEWLY issued numbers only — nothing is ever renumbered (Q3).
// Admin/Master only (server action + RLS enforce; UI mirrors via canEdit).

import { useState } from "react";
import { useRouter } from "next/navigation";
import { saveNumbering } from "./actions";
import ScreenMessageBox from "@/components/ui/ScreenMessageBox";
import { SETTINGS_WRITE_SUBJECTS, settingsUnconfirmedMessage, settingsWriteScreenMessage } from "@/lib/settings/writeOutcome";
import { type ScreenMessage } from "@/lib/ui/saveOutcome";

// SET-WRITE-01 — the action ANSWERS what it decided; the catch is only for the answer that
// never arrived, and it deliberately does not read the error at all. There is nothing an Error
// object can tell this screen that the server has not already said in an authored sentence, and
// everything it CAN tell it — PostgREST text, a masked framework digest — is unsafe.
const SUBJECT = SETTINGS_WRITE_SUBJECTS.saveNumbering;
const RESTORED: ScreenMessage = { text: "Restored built-in defaults — press Save to apply.", tone: "ok" };
import { DEFAULT_NUMBERING, NUMBER_TOKENS, isValidNumberPattern, previewNumber } from "@/lib/settings/numbering";

const inp = "w-full rounded border border-slate-300 bg-white px-2 py-1 text-sm text-slate-800 focus:border-[#16a9c7] focus:outline-none focus:ring-1 focus:ring-[#16a9c7]";

// SET-HYDR-01 — the preview is built by previewNumber, never by renderNumber.
// renderNumber draws a fresh {RAND4} on every call and reads the wall clock, so this
// client body — which renders once on the server and again in the browser to hydrate —
// produced two different strings and React aborted hydration of the whole route with
// error #418 on every hard load of /settings. previewNumber is deterministic: a fixed
// sample block, and the operational day threaded in from the server page, the same shape
// Sweeps A/B/C put on the quote builder and the hotels screen. A side benefit the operator
// actually feels: the preview no longer reshuffles itself on every keystroke.
function PatternField({ label, value, onChange, ariaLabel, today }: { label: string; value: string; onChange: (v: string) => void; ariaLabel: string; today: string }) {
  const valid = isValidNumberPattern(value);
  return (
    <label className="block text-sm text-slate-700">
      <div className="mb-1 text-xs font-semibold uppercase text-slate-500">{label}</div>
      <input value={value} onChange={(e) => onChange(e.target.value)} className={inp + " font-mono"} aria-label={ariaLabel} />
      {valid
        ? <p className="mt-0.5 text-[11px] text-slate-500">Preview: <span className="font-mono text-slate-700">{previewNumber(value, today)}</span> — a sample for today; the {"{RAND4}"} block is drawn fresh for each document.</p>
        : <p className="mt-0.5 text-[11px] font-semibold text-amber-800">Invalid pattern — must contain {"{RAND4}"}, only supported tokens and A–Z 0–9 - _ / literals. The built-in default will be used.</p>}
    </label>
  );
}

export default function NumberingManager({ reservation, quotation, canEdit, today }: { reservation: string; quotation: string; canEdit: boolean; today: string }) {
  const router = useRouter();
  const [res, setRes] = useState(reservation);
  const [quo, setQuo] = useState(quotation);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<ScreenMessage | null>(null);

  async function save() {
    setBusy(true); setMsg(null);
    try {
      setMsg(settingsWriteScreenMessage(await saveNumbering({ reservation: res, quotation: quo }), SUBJECT));
      router.refresh();
    } catch { setMsg(settingsUnconfirmedMessage(SUBJECT)); } finally { setBusy(false); }
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="mb-1 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Document numbering rules</h2>
      <p className="mb-3 text-xs text-slate-500">
        Tokens: {NUMBER_TOKENS.join(" ")} · {"{RAND4}"} is required. Applies to <b>new</b> numbers only — existing reservation codes and quotation numbers never change. <b>Invoice numbers are sequential (INV-00001) by design and are not pattern-configurable.</b>
      </p>
      <fieldset disabled={!canEdit || busy} className="space-y-3">
        <PatternField label="Reservation code pattern" value={res} onChange={setRes} ariaLabel="Reservation pattern" today={today} />
        <PatternField label="Quotation number pattern" value={quo} onChange={setQuo} ariaLabel="Quotation pattern" today={today} />
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => { setRes(DEFAULT_NUMBERING.reservation); setQuo(DEFAULT_NUMBERING.quotation); setMsg(RESTORED); }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-600 hover:border-[#16a9c7]">Reset to built-in defaults</button>
          {canEdit && <button type="button" onClick={save}
            className="rounded-lg bg-[#16a9c7] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#1391ab] disabled:opacity-50">{busy ? "Saving…" : "Save numbering"}</button>}
        </div>
      </fieldset>
      <ScreenMessageBox message={msg} className="mt-2" />
    </section>
  );
}
