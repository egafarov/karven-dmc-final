"use client";

import { useState } from "react";
import Link from "next/link";
import ItinerariesNav from "@/components/nav/ItinerariesNav";
import PageHeader from "@/components/nav/PageHeader";
import { useRouter } from "next/navigation";
import { deleteTemplate } from "../quote/actions";
// PFR-TPL1 — the delete ANSWERS now, and this screen renders the answer. The tone vocabulary is
// the one every other write screen in KARVEN uses (lib/ui/saveOutcome), not a fourth private
// spelling of "amber".
import { type ScreenTone } from "@/lib/ui/saveOutcome";
import { deleteTemplateReaction, TEMPLATE_DELETE_ACTION_UNCONFIRMED } from "@/lib/template/deleteTemplateOutcome";

type Row = { id: string; name: string; market: string; notes: string | null; countries: string[] | null; halal_friendly: boolean | null; version: number | null; created_at: string; from_pp: number | null; stays: number };

export default function TemplatesClient({ rows }: { rows: Row[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  // Never green by default. A tone is always set beside the sentence it belongs to, and if that
  // ever stopped being true the box must fail SAFE — an unset tone painting a refusal green is
  // the exact defect the three-tone vocabulary exists to prevent.
  const [msgTone, setMsgTone] = useState<ScreenTone>("err");

  // PFR-TPL1 — the native confirm is UNCHANGED, deliberately: this slice owns what the screen says
  // AFTER the delete, not how it asks. What changed is everything after `await`. It used to be
  // `catch (e) { setMsg(e.message) }`, raw — the single door through which PostgREST's
  // `violates foreign key constraint "quotation_template_id_fkey"`, the thrown sentence
  // `Not found or not permitted.`, and (in a production build) Next's own generic page text plus a
  // `digest` all reached an operator. The catch no longer touches the error at all: there is
  // nothing it can tell this screen that the server has not already said in an authored sentence,
  // and everything it CAN tell it is unsafe to print.
  async function del(id: string) {
    if (typeof window !== "undefined" && !window.confirm("Delete this template? This cannot be undone.")) return;
    setBusy(id); setMsg(null);
    try {
      const r = deleteTemplateReaction(await deleteTemplate(id));
      // A real deletion says so by the row disappearing — the same confirmation this screen has
      // always given. Everything else keeps the row and puts a sentence above the table.
      if (r.done) { router.refresh(); return; }
      setMsg(r.message); setMsgTone(r.tone);
    } catch {
      setMsg(TEMPLATE_DELETE_ACTION_UNCONFIRMED); setMsgTone("warn");
    } finally { setBusy(null); }
  }

  return (
    <main className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-5xl space-y-5">
        <PageHeader
          breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Itineraries" }, { label: "Templates" }]}
          title="Program templates"
          description={<>Reusable itineraries. &ldquo;Use&rdquo; loads a template into the builder and recalculates at current rates for a new partner.</>}
          actions={
            <>
              <Link href="/quote" className="rounded-lg bg-[#16a9c7] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#1391ab]">+ New quotation</Link>
              <Link href="/dashboard" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">← Dashboard</Link>
            </>
          }
          sectionNav={<ItinerariesNav />}
        />

        {/* PFR-TPL1 — the same three-tone box the quotations and reservations lists use. Before
            this, a refusal and a lost answer shared one neutral white box with no `role` at all,
            so a screen-reader user was told nothing whatsoever when a delete was refused. `role`
            follows the TONE, and the box is announced assertively because "polite" means a screen
            reader may say it after the operator has already clicked the next row's delete.
            The `ok` branch is currently unreachable — a successful delete says so by the row
            disappearing, not by a green box — and it is kept anyway so this screen spells the
            three tones the same way as every other one. */}
        {msg && (
          <div
            role={msgTone === "ok" ? "status" : "alert"}
            aria-live={msgTone === "ok" ? "polite" : "assertive"}
            className={`rounded-lg border px-3 py-2 text-sm ${
              msgTone === "err"
                ? "border-red-300 bg-red-50 text-red-800"
                : msgTone === "warn"
                  ? "border-amber-300 bg-amber-50 text-amber-800"
                  : "border-emerald-300 bg-emerald-50 text-emerald-800"
            }`}
          >
            {msgTone === "err" ? "⛔ " : msgTone === "warn" ? "⚠️ " : ""}{msg}
          </div>
        )}

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-600">
                <th className="py-2" scope="col">Template</th><th scope="col">Countries</th><th scope="col">Market</th><th className="text-right" scope="col">Ver</th><th className="text-right" scope="col">Stays</th><th className="text-right" scope="col">From /pp</th><th scope="col">Action</th></tr></thead>
              <tbody>
                {rows.map((t) => (
                  <tr key={t.id} className="border-t border-slate-100 align-middle text-slate-800">
                    <td className="py-2 font-medium text-[#1b2c46]">
                      <Link href={`/templates/${t.id}`} className="hover:text-[#0c6f84] hover:underline">{t.name}</Link>
                      {t.halal_friendly ? <span className="ml-1 rounded bg-emerald-50 px-1 text-[10px] font-bold text-emerald-700">halal</span> : null}
                      {t.notes ? <span className="ml-1 text-xs text-slate-400">· {t.notes}</span> : null}
                    </td>
                    <td>{(t.countries ?? []).map((c) => <span key={c} className="mr-1 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600">{c}</span>)}{(t.countries ?? []).length === 0 && <span className="text-slate-400">—</span>}</td>
                    <td className="capitalize">{t.market}</td>
                    <td className="text-right tabular-nums text-slate-500">v{t.version ?? 1}</td>
                    <td className="text-right tabular-nums">{t.stays}</td>
                    <td className="text-right tabular-nums">{t.from_pp != null ? `$${t.from_pp.toLocaleString("en-US")}` : "—"}</td>
                    <td className="whitespace-nowrap">
                      <Link href={`/quote?template=${t.id}`} className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700">Use →</Link>
                      <Link href={`/templates/${t.id}`} className="ml-2 text-xs text-slate-500 hover:text-[#0c6f84]">history</Link>
                      <button onClick={() => del(t.id)} disabled={busy === t.id} className="ml-2 text-xs text-slate-400 hover:text-red-600 disabled:opacity-50">delete</button>
                    </td>
                  </tr>
                ))}
                {rows.length === 0 && <tr><td colSpan={7} className="py-8 text-center text-slate-400">No templates yet. Build a quotation and click &ldquo;Save as template&rdquo;.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </main>
  );
}
