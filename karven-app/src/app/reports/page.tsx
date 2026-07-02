import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { invoiceTotal, type InvoiceLine } from "@/lib/invoice/lines";
import { balance } from "@/lib/payment/balance";
import { costLineUSD, sumCostUSD, quotedRevenueUSD, reservationPL } from "@/lib/reservation/pl";
import { optionalsTotals, type OptionalTour } from "@/lib/reservation/optionals";
import { canSeeProfit } from "@/lib/finance/visibility";
import { RESERVATION_LABEL, type ReservationStatus } from "@/lib/quote/status";
import PrintButton from "@/components/PrintButton";
import { serializeReportCsv, serializeByOfficeCsv, reportCsvFilename, type ExportRow } from "@/lib/reports/exportCsv";
import ReportExportButton from "./ReportExportButton";

export const dynamic = "force-dynamic";

const usd = (x: number) => "USD " + Math.round(x).toLocaleString("en-US");

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; office?: string; mode?: string }> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: prof } = await supabase.from("profile").select("role").eq("id", user.id).single();
  const canP = canSeeProfit(prof?.role);

  const year = new Date().getUTCFullYear();
  const from = sp.from || `${year}-01-01`;
  const to = sp.to || `${year}-12-31`;
  const office = sp.office || "";
  const mode = sp.mode || "combined"; // combined (office + sub-offices) | parent (this office only) | child (sub-offices only)

  const { data: offices } = await supabase.from("office").select("id, code, parent_office_id").order("code");
  const officeCode = Object.fromEntries((offices ?? []).map((o) => [o.id, o.code]));
  const childIds = (offices ?? []).filter((o) => o.parent_office_id === office).map((o) => o.id);

  // Entity selection: a parent office can report combined with, only itself, or only its sub-offices.
  let officeIds: string[] | null = null;
  if (office) {
    if (mode === "parent") officeIds = [office];
    else if (mode === "child") officeIds = childIds.length ? childIds : ["00000000-0000-0000-0000-000000000000"];
    else officeIds = [office, ...childIds];
  }

  let resQuery = supabase
    .from("reservation").select("id, code, title, partner_name, status, start_date, end_date, office_id, snapshot")
    .gte("start_date", from).lte("start_date", to);
  if (officeIds) resQuery = resQuery.in("office_id", officeIds);
  const { data: reservations } = await resQuery.order("start_date");
  const res = reservations ?? [];
  const ids = res.map((r) => r.id);

  const [{ data: costs }, { data: invoices }, { data: payments }, { data: commissions }, { data: optionals }] = ids.length
    ? await Promise.all([
        supabase.from("reservation_cost").select("reservation_id, amount, currency, status").in("reservation_id", ids),
        supabase.from("invoice").select("reservation_id, lines, status, currency").in("reservation_id", ids),
        supabase.from("payment").select("reservation_id, invoice_id, kind, amount, currency, voided").in("reservation_id", ids),
        supabase.from("reservation_commission").select("reservation_id, amount, currency, status").in("reservation_id", ids),
        supabase.from("optional_tour").select("reservation_id, channel, price_pp, cost_pp, currency, min_pax, pax, guide_pct, tl_pct").in("reservation_id", ids),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }, { data: [] }, { data: [] }];

  const costsBy = group(costs ?? [], "reservation_id");
  const invBy = new Map((invoices ?? []).map((i) => [i.reservation_id as string, i]));
  const paysBy = group(payments ?? [], "reservation_id");
  const commBy = group(commissions ?? [], "reservation_id");
  const optBy = group(optionals ?? [], "reservation_id");

  const rows = res.map((r) => {
    const fx = ((r.snapshot as { fx?: Record<string, number> } | null)?.fx) ?? { USD: 1 };
    const myCosts = (costsBy.get(r.id) ?? []).filter((c) => c.status !== "cancelled");
    const costUSD = sumCostUSD(myCosts as { amount: number; currency: string }[], fx);
    const inv = invBy.get(r.id);
    const myPays = paysBy.get(r.id) ?? [];
    const revenue = r.status === "cancelled" ? 0
      : inv ? costLineUSD({ amount: invoiceTotal((inv.lines as InvoiceLine[]) ?? []), currency: String(inv.currency ?? "USD") }, fx)
      : quotedRevenueUSD(r.snapshot);
    const clientPaidUSD = myPays.filter((p) => p.kind === "client" && !p.voided).reduce((s, p) => s + costLineUSD(p as { amount: number; currency: string }, fx), 0);
    const ar = inv ? Math.max(0, balance(revenue, clientPaidUSD)) : 0;
    const supPaidUSD = myPays.filter((p) => p.kind === "supplier" && !p.voided).reduce((s, p) => s + costLineUSD(p as { amount: number; currency: string }, fx), 0);
    const ap = Math.max(0, Math.round((costUSD - supPaidUSD) * 100) / 100);
    const myComm = (commBy.get(r.id) ?? []).filter((c) => c.status !== "cancelled");
    const commUSD = sumCostUSD(myComm as { amount: number; currency: string }[], fx);
    const optProfit = r.status === "cancelled" ? 0 : optionalsTotals((optBy.get(r.id) ?? []) as unknown as OptionalTour[], fx).profitUSD;
    const pl = reservationPL(revenue, costUSD, commUSD + optProfit); // optionals net profit = operational income
    return { ...r, revenue: pl.revenue, cost: pl.cost, commission: pl.commission, profit: pl.profit, margin: pl.marginPct, ar, ap };
  });

  const T = rows.reduce((a, r) => ({ revenue: a.revenue + r.revenue, cost: a.cost + r.cost, commission: a.commission + r.commission, profit: a.profit + r.profit, ar: a.ar + r.ar, ap: a.ap + r.ap }), { revenue: 0, cost: 0, commission: 0, profit: 0, ar: 0, ap: 0 });
  const tMargin = T.revenue > 0 ? Math.round((T.profit / T.revenue) * 1000) / 10 : 0;

  // P&L grouped by operating office (entity breakdown)
  const byOffice = [...new Set(rows.map((r) => r.office_id as string))].map((oid) => {
    const rs = rows.filter((r) => r.office_id === oid);
    return {
      oid, office: officeCode[oid] ?? "—", count: rs.length,
      revenue: rs.reduce((a, r) => a + r.revenue, 0),
      cost: rs.reduce((a, r) => a + r.cost, 0),
      profit: rs.reduce((a, r) => a + r.profit, 0),
    };
  }).sort((a, b) => b.profit - a.profit);

  // ---- CSV export payloads (P0-3) ----------------------------------------
  // Built SERVER-SIDE after canP is known. When canP is false the gated
  // finance fields (cost / op.income / profit / margin / AP) and the whole
  // by-office breakdown are NEVER serialized into the client payload — the
  // spread below adds nothing, so hidden values cannot leak via page source.
  // Values are the ALREADY-COMPUTED rows/T/tMargin — nothing is recomputed.
  const exportRows: ExportRow[] = rows.map((r) => ({
    code: String(r.code ?? ""),
    office: officeCode[r.office_id as string] ?? "—",
    partner: r.partner_name ?? "—",
    start: String(r.start_date ?? ""),
    status: RESERVATION_LABEL[r.status as ReservationStatus] ?? String(r.status),
    revenue: r.revenue,
    ar: r.ar,
    ...(canP ? { cost: r.cost, opIncome: r.commission, profit: r.profit, margin: r.margin, ap: r.ap } : {}),
  }));
  const exportTotals = {
    revenue: T.revenue,
    ar: T.ar,
    ...(canP ? { cost: T.cost, opIncome: T.commission, profit: T.profit, margin: tMargin, ap: T.ap } : {}),
  };
  const reportCsv = serializeReportCsv(exportRows, exportTotals, canP);
  // By-office CSV: only for canP roles and only when the on-screen table is shown.
  const byOfficeCsv = canP && byOffice.length > 1
    ? serializeByOfficeCsv(byOffice.map((o) => ({
        office: o.office, count: o.count, revenue: o.revenue, cost: o.cost, profit: o.profit,
        margin: o.revenue > 0 ? Math.round((o.profit / o.revenue) * 1000) / 10 : 0, // same formula as the table cell
      })))
    : null;
  const officeCodeForFile = office ? officeCode[office] : undefined;
  // -------------------------------------------------------------------------

  return (
    <main className="min-h-screen bg-slate-50 p-6 print:bg-white print:p-0">
      <style>{`@media print { .no-print{display:none!important} @page{margin:12mm} body{background:#fff} }`}</style>
      <div className="mx-auto max-w-6xl space-y-5">
        <div className="flex items-center justify-between no-print">
          <div>
            <img src="/karven-logo.png" alt="KARVEN" className="mb-1 h-8 object-contain" />
            <h1 className="text-2xl font-bold text-[#1b2c46]">Reports — P&amp;L / AR / AP</h1>
            <p className="text-sm text-slate-600">By tour start date. Revenue from invoice if issued, else quotation. Costs in USD at each booking&apos;s FX.</p>
          </div>
          <div className="flex gap-2">
            <ReportExportButton
              csv={reportCsv}
              filename={reportCsvFilename(from, to, officeCodeForFile)}
              label="Export CSV ↓"
              disabled={rows.length === 0}
              disabledHint="No reservations in this period"
            />
            {byOfficeCsv && (
              <ReportExportButton
                csv={byOfficeCsv}
                filename={reportCsvFilename(from, to, officeCodeForFile, "by-office")}
                label="By office CSV ↓"
              />
            )}
            <PrintButton />
            <Link href="/dashboard" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">← Dashboard</Link>
          </div>
        </div>

        <form method="get" className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm no-print">
          <label className="text-sm text-slate-700"><div className="mb-1 text-xs font-semibold uppercase text-slate-500">From</div>
            <input type="date" name="from" defaultValue={from} className="rounded border border-slate-300 px-2 py-1 text-sm" /></label>
          <label className="text-sm text-slate-700"><div className="mb-1 text-xs font-semibold uppercase text-slate-500">To</div>
            <input type="date" name="to" defaultValue={to} className="rounded border border-slate-300 px-2 py-1 text-sm" /></label>
          <label className="text-sm text-slate-700"><div className="mb-1 text-xs font-semibold uppercase text-slate-500">Office</div>
            <select name="office" defaultValue={office} className="rounded border border-slate-300 px-2 py-1 text-sm">
              <option value="">All offices</option>
              {(offices ?? []).map((o) => <option key={o.id} value={o.id}>{o.code}</option>)}
            </select></label>
          <label className="text-sm text-slate-700"><div className="mb-1 text-xs font-semibold uppercase text-slate-500">Entity</div>
            <select name="mode" defaultValue={mode} className="rounded border border-slate-300 px-2 py-1 text-sm">
              <option value="combined">Office + sub-offices</option>
              <option value="parent">This office only</option>
              <option value="child">Sub-offices only</option>
            </select></label>
          <button className="rounded-lg bg-[#16a9c7] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1391ab]">Apply</button>
        </form>

        {!canP && <div className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">Profit, cost and margin are visible to Master, Finance and Admin only. You see operational figures (revenue, receivables).</div>}

        {canP && byOffice.length > 1 && (
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="mb-1 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">P&amp;L by office / entity</h2>
            <p className="mb-3 text-xs text-slate-500">Each operating office&apos;s share. Use the Entity filter to combine a parent with its sub-offices, or isolate either.</p>
            <table className="w-full text-sm">
              <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-600">
                <th className="py-1" scope="col">Office</th><th className="text-right" scope="col">Reservations</th><th className="text-right" scope="col">Revenue</th><th className="text-right" scope="col">Cost</th><th className="text-right" scope="col">Profit</th><th className="text-right" scope="col">Margin</th></tr></thead>
              <tbody>
                {byOffice.map((o) => (
                  <tr key={o.oid} className="border-t border-slate-100 text-slate-800">
                    <td className="py-1.5 font-semibold text-slate-700">{o.office}</td>
                    <td className="text-right tabular-nums">{o.count}</td>
                    <td className="text-right tabular-nums">{usd(o.revenue)}</td>
                    <td className="text-right tabular-nums">{usd(o.cost)}</td>
                    <td className={`text-right font-semibold tabular-nums ${o.profit < 0 ? "text-red-600" : "text-[#1b2c46]"}`}>{usd(o.profit)}</td>
                    <td className="text-right tabular-nums text-slate-600">{o.revenue > 0 ? Math.round((o.profit / o.revenue) * 1000) / 10 : 0}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-1 text-sm font-bold uppercase tracking-wide text-[#1b2c46] print:text-base">Management report</h2>
          <p className="mb-3 text-xs text-slate-500">Period {from} → {to} · {rows.length} reservations</p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-600">
                <th className="py-2" scope="col">Code</th><th scope="col">Office</th><th scope="col">Partner</th><th scope="col">Start</th><th scope="col">Status</th>
                <th className="text-right" scope="col">Revenue</th>{canP && <><th className="text-right" scope="col">Cost</th><th className="text-right" scope="col">Op.income</th><th className="text-right" scope="col">Profit</th><th className="text-right" scope="col">Margin</th></>}
                <th className="text-right" scope="col">AR</th>{canP && <th className="text-right" scope="col">AP</th>}</tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-t border-slate-100 text-slate-800">
                    <td className="py-1.5 font-mono text-xs"><Link href={`/reservations/${r.id}`} className="text-[#0c6f84] hover:underline">{r.code}</Link></td>
                    <td className="text-xs font-semibold text-slate-600">{officeCode[r.office_id as string] ?? "—"}</td>
                    <td>{r.partner_name ?? "—"}</td>
                    <td className="text-xs">{r.start_date}</td>
                    <td className="text-xs">{RESERVATION_LABEL[r.status as ReservationStatus]}</td>
                    <td className="text-right tabular-nums">{usd(r.revenue)}</td>
                    {canP && <>
                      <td className="text-right tabular-nums">{usd(r.cost)}</td>
                      <td className="text-right tabular-nums text-emerald-700">{r.commission > 0 ? usd(r.commission) : "—"}</td>
                      <td className={`text-right font-semibold tabular-nums ${r.profit < 0 ? "text-red-600" : "text-[#1b2c46]"}`}>{usd(r.profit)}</td>
                      <td className={`text-right tabular-nums ${r.margin < 10 ? "text-amber-600" : "text-emerald-700"}`}>{r.margin}%</td>
                    </>}
                    <td className="text-right tabular-nums text-slate-600">{r.ar > 0 ? usd(r.ar) : "—"}</td>
                    {canP && <td className="text-right tabular-nums text-slate-600">{r.ap > 0 ? usd(r.ap) : "—"}</td>}
                  </tr>
                ))}
                {rows.length === 0 && <tr><td colSpan={canP ? 12 : 7} className="py-8 text-center text-slate-400">No reservations in this period.</td></tr>}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-300 font-bold text-[#1b2c46]">
                  <td className="py-2" colSpan={5}>Total</td>
                  <td className="text-right tabular-nums">{usd(T.revenue)}</td>
                  {canP && <>
                    <td className="text-right tabular-nums">{usd(T.cost)}</td>
                    <td className="text-right tabular-nums">{usd(T.commission)}</td>
                    <td className="text-right tabular-nums">{usd(T.profit)}</td>
                    <td className="text-right tabular-nums">{tMargin}%</td>
                  </>}
                  <td className="text-right tabular-nums">{usd(T.ar)}</td>
                  {canP && <td className="text-right tabular-nums">{usd(T.ap)}</td>}
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </div>
    </main>
  );
}

function group<T extends Record<string, unknown>>(rows: T[], key: keyof T): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const r of rows) {
    const k = String(r[key]);
    if (!m.has(k)) m.set(k, []);
    m.get(k)!.push(r);
  }
  return m;
}
