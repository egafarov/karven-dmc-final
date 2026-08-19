// SET-WRITE-01 — the three-tone answer box, written once.
//
// PFR-AH4 named the vocabulary (ok / warn / err) and QuotationsClient rendered it inline. Seven
// settings managers then needed the same box, and seven inline copies is how one of them ends up
// painting an amber "we do not know" in the green of a save that worked. The colours, the icon
// and `role="alert"` live here so that cannot happen: a screen chooses the OUTCOME, never the
// paint.
//
// Presentational only — no state, no clock, no effects — so it is safe inside a hydrated subtree.
import type { ScreenMessage } from "@/lib/ui/saveOutcome";

const TONE_CLASS = {
  ok: "border-emerald-300 bg-emerald-50 text-emerald-800",
  warn: "border-amber-300 bg-amber-50 text-amber-800",
  err: "border-red-300 bg-red-50 text-red-800",
} as const;

const TONE_MARK = { ok: "", warn: "⚠️ ", err: "⛔ " } as const;

export default function ScreenMessageBox({ message, className = "" }: { message: ScreenMessage | null; className?: string }) {
  if (!message) return null;
  return (
    <div role="alert" className={`rounded-lg border px-3 py-2 text-sm ${TONE_CLASS[message.tone]} ${className}`}>
      {TONE_MARK[message.tone]}{message.text}
    </div>
  );
}
