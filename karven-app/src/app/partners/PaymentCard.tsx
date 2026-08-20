"use client";
// S1 / LEG-002/003 — Partner payment policy card. Controlled term selector with ONLY the
// fields relevant to the chosen term; payment METHOD stays a separate short label (never a
// taxonomy); Cash is the upon-arrival default when the method is blank and remains fully
// editable; Credit days anchor to the RETURN HOME date (never invoice/local tour dates).
// No hotel/option deadline pickers exist here (LEG-005 stays deferred). The DB (0070
// CHECKs + transition guard) is the final authority; this card mirrors it for clarity.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { inp } from "@/components/ui";
import { PAYMENT_TERM_CODES, PAYMENT_TERM_LABEL, PAYMENT_TERM_HINT, PAYMENT_METHOD_MAX_LEN, type PaymentTermCode } from "@/lib/partner/payment";
import { updatePartner } from "./actions";
import type { ReviewNote } from "./GeographyCard";
import ScreenMessageBox from "@/components/ui/ScreenMessageBox";
import type { ScreenMessage } from "@/lib/ui/saveOutcome";
import {
  PARTNER_WRITE_SUBJECTS, partnerWriteScreenMessage, partnerUnconfirmedMessage,
} from "@/lib/partner/writeOutcome";

const SUBJECT = PARTNER_WRITE_SUBJECTS.savePaymentPolicy;

export default function PaymentCard(props: {
  partnerId: string;
  termCode: string | null;
  method: string | null;
  prepaymentDays: number | null;
  creditDays: number | null;
  reviewNotes: ReviewNote[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  // PARTNER-WRITE-01 — text and tone as ONE value. The colour was chosen by asking whether the
  // sentence contained "✓", so every refusal that did not — including a bare production digest —
  // still rendered red by luck rather than by rule, and a database sentence containing a tick
  // would have rendered green.
  const [msg, setMsg] = useState<ScreenMessage | null>(null);
  const [term, setTerm] = useState<"" | PaymentTermCode>((props.termCode as PaymentTermCode | null) ?? "");
  const [method, setMethod] = useState(props.method ?? "");
  const [prepay, setPrepay] = useState(props.prepaymentDays == null ? "" : String(props.prepaymentDays));
  const [credit, setCredit] = useState(props.creditDays == null ? "" : String(props.creditDays));

  function pickTerm(next: "" | PaymentTermCode) {
    setTerm(next);
    // conditional-field normalization is VISIBLE in the form (nothing silently kept):
    if (next !== "full_prepayment" && next !== "split_50_50") setPrepay("");
    if (next !== "credit") setCredit("");
    if (next === "upon_arrival" && method.trim() === "") setMethod("Cash");
  }

  /** PARTNER-WRITE-01 — the four fields on this card are the operator's typed policy, and NOTHING
   *  clears them: a refusal leaves the form exactly as it was so the contradiction the server
   *  named can be corrected in place. Only a confirmed save reads the page back. */
  async function save() {
    setBusy(true); setMsg(null);
    try {
      const shown = partnerWriteScreenMessage(await updatePartner(props.partnerId, {
        payment_term_code: term === "" ? null : term,
        payment_method: method.trim() === "" ? null : method.trim(),
        prepayment_days_before_arrival: prepay === "" ? null : Number(prepay),
        credit_days: credit === "" ? null : Number(credit),
      }), SUBJECT);
      setMsg(shown);
      if (shown.tone === "ok") router.refresh();
    } catch { setMsg(partnerUnconfirmedMessage(SUBJECT)); } finally { setBusy(false); }
  }

  const showPrepay = term === "full_prepayment" || term === "split_50_50";
  const showCredit = term === "credit";

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="mb-1 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Payment policy (partner default)</h2>
      <p className="mb-3 text-xs text-slate-500">Seeds new reservations at conversion; existing reservations keep their own snapshot and are never rewritten by later changes here.</p>

      {props.reviewNotes.length > 0 && (
        <div className="mb-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          <span className="font-bold uppercase">Migration review needed:</span>{" "}
          {props.reviewNotes.map((n) => `“${n.legacyValue}”`).join(" · ")} — the legacy payment term could not be
          mapped automatically; pick the correct controlled term and save.
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <L label="Payment term">
          <select value={term} onChange={(e) => pickTerm(e.target.value as "" | PaymentTermCode)} className={inp + " w-full"}>
            <option value="">— not set —</option>
            {PAYMENT_TERM_CODES.map((c) => <option key={c} value={c}>{PAYMENT_TERM_LABEL[c]}</option>)}
          </select>
        </L>
        <L label="Payment method">
          <input value={method} onChange={(e) => setMethod(e.target.value)} maxLength={PAYMENT_METHOD_MAX_LEN}
            list="s1-payment-methods" placeholder="e.g. Cash / Bank transfer" className={inp + " w-full"} />
          <datalist id="s1-payment-methods">
            <option value="Cash" /><option value="Bank transfer" /><option value="Card" />
          </datalist>
        </L>
        {showPrepay && (
          <L label="Days before arrival (optional)">
            <input type="number" min={0} value={prepay} onChange={(e) => setPrepay(e.target.value)}
              placeholder="blank = any time before arrival" className={inp + " w-full text-right"} />
          </L>
        )}
        {showCredit && (
          <L label="Credit days (required)">
            <input type="number" min={1} value={credit} onChange={(e) => setCredit(e.target.value)}
              placeholder="counted from Return home date" className={inp + " w-full text-right"} />
          </L>
        )}
      </div>

      {term !== "" && <p className="mt-2 text-xs text-slate-500">{PAYMENT_TERM_HINT[term]}</p>}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" onClick={save} disabled={busy}
          className="rounded-lg bg-[#16a9c7] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1391ab] disabled:opacity-50">
          {busy ? "Saving…" : "Save payment policy"}
        </button>
        <ScreenMessageBox message={msg} className="w-full" />
      </div>
    </section>
  );
}

function L({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="text-sm text-slate-700"><div className="mb-1 text-xs font-semibold uppercase text-slate-500">{label}</div>{children}</label>;
}
