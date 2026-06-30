import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const fromPpOf = (snap: unknown): number | null => {
  const results = (snap as { results?: { sell: number }[] } | null)?.results;
  return results?.length ? Math.min(...results.map((x) => Number(x.sell))) : null;
};
const staysOf = (snap: unknown): number => {
  const s = (snap as { stays?: unknown[] } | null)?.stays;
  return Array.isArray(s) ? s.length : 0;
};
const dt = (s: string) => new Date(s).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });

export default async function TemplateDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: tpl } = await supabase
    .from("program_template")
    .select("id, name, market, notes, countries, halal_friendly, version, snapshot, created_at, updated_at")
    .eq("id", id).maybeSingle();
  if (!tpl) notFound();

  const { data: versions } = await supabase
    .from("program_template_version")
    .select("version, note, created_at, snapshot")
    .eq("template_id", id)
    .order("version", { ascending: false });

  const fromPp = fromPpOf(tpl.snapshot);
  const stays = staysOf(tpl.snapshot);
  const countries = (tpl.countries as string[] | null) ?? [];

  return (
    <main className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-4xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <img src="/karven-logo.png" alt="KARVEN" className="mb-1 h-8 object-contain" />
            <h1 className="text-2xl font-bold text-[#1b2c46]">{tpl.name}</h1>
            <p className="text-sm text-slate-600">
              Program template · current <b>v{tpl.version}</b> · {stays} stay{stays === 1 ? "" : "s"}
              {fromPp != null && <> · from <b>${fromPp.toLocaleString("en-US")}</b> pp</>}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href={`/quote?template=${tpl.id}`} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-700">Use for a partner →</Link>
            <Link href={`/quote?template=${tpl.id}&recalc=1`} className="rounded-lg border border-violet-300 bg-violet-50 px-3 py-1.5 text-sm font-semibold text-violet-700 hover:border-violet-400">↻ Recalculate (current rates)</Link>
            <Link href="/templates" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">← Templates</Link>
          </div>
        </div>

        <section className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-4">
          <Field label="Market" value={<span className="capitalize">{tpl.market}</span>} />
          <Field label="Countries" value={countries.length ? countries.map((c) => <span key={c} className="mr-1 rounded bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-slate-600">{c}</span>) : "—"} />
          <Field label="Halal" value={tpl.halal_friendly ? <span className="font-semibold text-emerald-700">✓ halal-friendly</span> : "—"} />
          <Field label="Last updated" value={dt(tpl.updated_at as string)} />
          {tpl.notes ? <div className="sm:col-span-4"><Field label="Notes" value={tpl.notes as string} /></div> : null}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-1 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Version history</h2>
          <p className="mb-3 text-xs text-slate-500">Each recalculation is preserved as a numbered version. The newest is the live template.</p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-600">
                <th className="py-2" scope="col">Version</th><th scope="col">Date</th><th className="text-right" scope="col">From /pp</th><th scope="col">Note</th></tr></thead>
              <tbody>
                {(versions ?? []).map((v) => {
                  const fp = fromPpOf(v.snapshot);
                  const isLive = Number(v.version) === Number(tpl.version);
                  return (
                    <tr key={v.version} className="border-t border-slate-100 text-slate-800">
                      <td className="py-2 font-semibold text-[#1b2c46]">v{v.version}{isLive && <span className="ml-1.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">LIVE</span>}</td>
                      <td>{dt(v.created_at as string)}</td>
                      <td className="text-right tabular-nums">{fp != null ? `$${fp.toLocaleString("en-US")}` : "—"}</td>
                      <td className="text-slate-500">{v.note ?? "—"}</td>
                    </tr>
                  );
                })}
                {(versions ?? []).length === 0 && <tr><td colSpan={4} className="py-6 text-center text-slate-400">No version history recorded yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </main>
  );
}

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</div>
      <div className="text-sm text-slate-800">{value}</div>
    </div>
  );
}
