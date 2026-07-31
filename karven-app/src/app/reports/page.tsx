import { redirect } from "next/navigation";
import Link from "next/link";
import PageHeader from "@/components/nav/PageHeader";
import { createClient } from "@/lib/supabase/server";
import { invoiceTotal, type InvoiceLine } from "@/lib/invoice/lines";
import { balance } from "@/lib/payment/balance";
import { costLineUSD, sumCostUSD, quotedRevenueUSD, reservationPL } from "@/lib/reservation/pl";
import { isDirectReservation, serviceLinesRevenueUSD } from "@/lib/reservation/direct";
import { optionalsTotals, type OptionalTour } from "@/lib/reservation/optionals";
import { canSeeProfit } from "@/lib/finance/visibility";
import { RESERVATION_LABEL, type ReservationStatus } from "@/lib/quote/status";
import PrintButton from "@/components/PrintButton";
import { serializeReportCsv, serializeByOfficeCsv, serializeReportGroupCsv, reportCsvFilename, isFilteredExportActive, type ExportRow } from "@/lib/reports/exportCsv";
import { applyReportFilters, sortReportRows, groupByMonth, groupByPartner, isSortAllowed, partnerLabel } from "@/lib/reports/grouping";
import ReportExportButton from "./ReportExportButton";

export const dynamic = "force-dynamic";

const usd = (x: number) => "USD " + Math.round(x).toLocaleString("en-US");

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; office?: string; mode?: string; status?: string | string[]; partner?: string; ar?: string; ap?: string; sort?: string; dir?: string }> }) {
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

  // D1.2 — presentation-only filters/sorting (owner D1-Q1/Q5/Q6). They narrow the
  // DISPLAYED rows; the CSV payloads below stay built from the UNFILTERED rows so
  // export behavior is byte-identical to before (export changes = D1.3, separate).
  const statusFilter = (Array.isArray(sp.status) ? sp.status : sp.status ? [sp.status] : []).filter(Boolean);
  const partnerFilter = sp.partner || "";
  const arOnly = sp.ar === "1";
  const apOnly = sp.ap === "1"; // finance-gated in applyReportFilters (canP-only)
  const sortKey = sp.sort || "";
  const sortDir: "asc" | "desc" = sp.dir === "desc" ? "desc" : "asc";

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

  // D1.2 G7 badge — the selected entity view includes virtual child offices.
  const includedChildCodes = office && mode !== "parent" && childIds.length > 0
    ? childIds.map((id) => officeCode[id] ?? "?")
    : [];

  let resQuery = supabase
    .from("reservation").select("id, code, title, partner_name, status, start_date, end_date, office_id, quotation_id, snapshot")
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

  // Direct reservations (0073): their revenue comes from service lines. Fetched ONLY for the
  // direct ids in range — reports over quote-based reservations issue zero extra queries.
  const directIds = res.filter((r) => isDirectReservation(r)).map((r) => r.id);
  const { data: serviceLines } = directIds.length
    ? await supabase.from("reservation_service_line")
        .select("reservation_id, sell_basis, sell_qty, sell_unit_price, status")
        .in("reservation_id", directIds)
    : { data: [] as { reservation_id: string; sell_qty: number | null; sell_unit_price: number | null; status: string }[] };
  const slBy = group((serviceLines ?? []) as { reservation_id: string; sell_qty: number | null; sell_unit_price: number | null; status: string }[], "reservation_id");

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
      : isDirectReservation(r)
        ? serviceLinesRevenueUSD(slBy.get(r.id) ?? [], String((r.snapshot as { saleCurrency?: string } | null)?.saleCurrency ?? "USD"), fx)
      : quotedRevenueUSD(r.snapshot);
    const clientPaidUSD = myPays.filter((p) => p.kind === "client" && !p.voided).reduce((s, p) => s + costLineUSD(p as { amount: number; currency: string }, fx), 0);
    const ar = inv ? Math.max(0, balance(revenue, clientPaidUSD)) : 0;
    const supPaidUSD = myPays.filter((p) => p.kind === "supplier" && !p.voided).reduce((s, p) => s + costLineUSD(p as { amount: number; currency: string }, fx), 0);
    const ap = Math.max(0, Math.round((costUSD - supPaidUSD) * 100) / 100);
    const myComm = (commBy.get(r.id) ?? []).filter((c) => c.status !== "cancelled");
    const commUSD = sumCostUSD(myComm as { amount: number; currency: string }[], fx);
    const optProfit = r.status === "cancelled" ? 0 : optionalsTotals((optBy.get(r.id) ?? []) as unknown as OptionalTour[], fx).profitUSD;
    const pl = reservationPL(revenue, costUSD, commUSD + optProfit); // optionals net profit = operational income
    return { ...r, revenue: pl.revenue, cost: pl.cost, commission: pl.commission, profit: pl.profit, ar, ap };
  });

  const T = rows.reduce((a, r) => ({ revenue: a.revenue + r.revenue, cost: a.cost + r.cost, commission: a.commission + r.commission, profit: a.profit + r.profit, ar: a.ar + r.ar, ap: a.ap + r.ap }), { revenue: 0, cost: 0, commission: 0, profit: 0, ar: 0, ap: 0 });

  // P&L grouped by operating office (entity breakdown)
  const byOfficeOf = (src: typeof rows) => [...new Set(src.map((r) => r.office_id as string))].map((oid) => {
    const rs = src.filter((r) => r.office_id === oid);
    return {
      oid, office: officeCode[oid] ?? "—", count: rs.length,
      revenue: rs.reduce((a, r) => a + r.revenue, 0),
      cost: rs.reduce((a, r) => a + r.cost, 0),
      profit: rs.reduce((a, r) => a + r.profit, 0),
    };
  }).sort((a, b) => b.profit - a.profit);
  const byOffice = byOfficeOf(rows); // feeds the CSV — unchanged semantics (period+office only)

  // ---- D1.2 displayed rows: presentation-only filter + sort of the COMPUTED rows.
  // With no new filters/sort active, visible ≡ rows ⇒ table, totals and all
  // summaries are byte-identical to the D1.1 baseline.
  const visible = sortReportRows(
    applyReportFilters(rows, { statuses: statusFilter, partner: partnerFilter, arOnly, apOnly, canP })
      .map((r) => ({ ...r, officeCode: officeCode[r.office_id as string] ?? "—" })),
    sortKey, sortDir, canP,
  );
  const filtersActive = statusFilter.length > 0 || !!partnerFilter || arOnly || (apOnly && canP) || (!!sortKey && isSortAllowed(sortKey, canP));
  // D1.3.2 — gate for the filtered CSV export: real filters only, sorting alone
  // does NOT count (owner decision #3); AP counts only for canP (#4).
  const exportFiltersActive = isFilteredExportActive({ statusCount: statusFilter.length, partner: partnerFilter, arOnly, apOnly, canP });
  const Tv = visible.reduce((a, r) => ({ revenue: a.revenue + r.revenue, cost: a.cost + r.cost, commission: a.commission + r.commission, profit: a.profit + r.profit, ar: a.ar + r.ar, ap: a.ap + r.ap }), { revenue: 0, cost: 0, commission: 0, profit: 0, ar: 0, ap: 0 });
  const byOfficeV = byOfficeOf(visible);
  const byMonth = groupByMonth(visible, canP);
  const byPartner = groupByPartner(visible, canP);
  const partnerOptions = [...new Set(rows.map((r) => partnerLabel(r.partner_name)))].sort();
  const STATUS_OPTIONS = Object.keys(RESERVATION_LABEL) as ReservationStatus[];

  // Sort-header link: preserves period/office/filters, toggles direction on the active column.
  const qsBase: [string, string][] = [["from", from], ["to", to]];
  if (office) qsBase.push(["office", office], ["mode", mode]);
  for (const s of statusFilter) qsBase.push(["status", s]);
  if (partnerFilter) qsBase.push(["partner", partnerFilter]);
  if (arOnly) qsBase.push(["ar", "1"]);
  if (apOnly) qsBase.push(["ap", "1"]);
  const sortHref = (key: string) => {
    const p = new URLSearchParams(qsBase);
    p.set("sort", key);
    p.set("dir", sortKey === key && sortDir === "asc" ? "desc" : "asc");
    return `/reports?${p.toString()}`;
  };
  const sortMark = (key: string) => (sortKey === key ? (sortDir === "asc" ? " ▲" : " ▼") : "");
  // Sortable header cell. Finance columns render as plain text for non-canP roles
  // (they are not rendered at all in that case, but keep the guard for safety).
  const th = (key: string, label: string, right = false, extra = "") => (
    <th className={`${extra}${right ? " text-right" : ""}`.trim() || undefined} scope="col">
      {isSortAllowed(key, canP)
        ? <Link href={sortHref(key)} className="hover:text-[#0c6f84] hover:underline">{label}{sortMark(key)}</Link>
        : label}
    </th>
  );

  // ---- CSV export payloads (P0-3) ----------------------------------------
  // Built SERVER-SIDE after canP is known. When canP is false the gated
  // finance fields (cost / op.income / profit / AP) and the whole
  // by-office breakdown are NEVER serialized into the client payload — the
  // spread below adds nothing, so hidden values cannot leak via page source.
  // Values are the ALREADY-COMPUTED rows/T — nothing is recomputed.
  const toExportRow = (r: (typeof rows)[number]): ExportRow => ({
    code: String(r.code ?? ""),
    office: officeCode[r.office_id as string] ?? "—",
    partner: r.partner_name ?? "—",
    start: String(r.start_date ?? ""),
    status: RESERVATION_LABEL[r.status as ReservationStatus] ?? String(r.status),
    revenue: r.revenue,
    ar: r.ar,
    ...(canP ? { cost: r.cost, opIncome: r.commission, profit: r.profit, ap: r.ap } : {}),
  });
  const exportRows: ExportRow[] = rows.map(toExportRow);
  const exportTotals = {
    revenue: T.revenue,
    ar: T.ar,
    ...(canP ? { cost: T.cost, opIncome: T.commission, profit: T.profit, ap: T.ap } : {}),
  };
  const reportCsv = serializeReportCsv(exportRows, exportTotals, canP);
  // D1.3.2 — "Export filtered rows" payload: built ONLY when real filters are
  // active. Same serializer + same role stripping (toExportRow); rows are the
  // displayed `visible` in their current order; totals are the ALREADY-COMPUTED
  // screen Tv ("Total (filtered)"). Nothing is recalculated.
  const filteredReportCsv = exportFiltersActive
    ? serializeReportCsv(visible.map(toExportRow), {
        revenue: Tv.revenue,
        ar: Tv.ar,
        ...(canP ? { cost: Tv.cost, opIncome: Tv.commission, profit: Tv.profit, ap: Tv.ap } : {}),
      }, canP)
    : null;
  // D1.3.3 — by-month / by-partner CSV: serialize the SAME GroupSummary objects
  // the on-screen summaries render (built from `visible`, canP-shaped by D1.2).
  // Filenames carry `_filtered` exactly when real filters are active.
  const byMonthCsv = byMonth.length > 0 ? serializeReportGroupCsv("Month", byMonth, canP) : null;
  const byPartnerCsv = byPartner.length > 0 ? serializeReportGroupCsv("Partner", byPartner, canP) : null;
  // By-office CSV: only for canP roles and only when the on-screen table is shown.
  const byOfficeCsv = canP && byOffice.length > 1
    ? serializeByOfficeCsv(byOffice.map((o) => ({
        office: o.office, count: o.count, revenue: o.revenue, cost: o.cost, profit: o.profit,
      })))
    : null;
  const officeCodeForFile = office ? officeCode[office] : undefined;
  // -------------------------------------------------------------------------

  return (
    <main className="min-h-screen bg-slate-50 p-6 print:bg-white print:p-0">
      <style>{`@media print { .no-print{display:none!important} @page{margin:12mm} body{background:#fff} }`}</style>
      <div className="mx-auto max-w-6xl space-y-5">
        <PageHeader
          className="no-print"
          breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Reports" }]}
          title="Reports — P&L / AR / AP"
          description="By tour start date. Revenue from invoice if issued, else quotation. Costs in USD at each booking's FX."
          actions={
            <>
            <ReportExportButton
              csv={reportCsv}
              filename={reportCsvFilename(from, to, officeCodeForFile)}
              label="Export all rows ↓"
              disabled={rows.length === 0}
              disabledHint="No reservations in this period"
            />
            {filteredReportCsv && (
              <ReportExportButton
                csv={filteredReportCsv}
                filename={reportCsvFilename(from, to, officeCodeForFile, undefined, true)}
                label="Export filtered rows ↓"
              />
            )}
            {byOfficeCsv && (
              <ReportExportButton
                csv={byOfficeCsv}
                filename={reportCsvFilename(from, to, officeCodeForFile, "by-office")}
                label="By office CSV ↓"
              />
            )}
            {byMonthCsv && (
              <ReportExportButton
                csv={byMonthCsv}
                filename={reportCsvFilename(from, to, officeCodeForFile, "by-month", exportFiltersActive)}
                label="Export by month ↓"
              />
            )}
            {byPartnerCsv && (
              <ReportExportButton
                csv={byPartnerCsv}
                filename={reportCsvFilename(from, to, officeCodeForFile, "by-partner", exportFiltersActive)}
                label="Export by partner ↓"
              />
            )}
            <PrintButton />
            </>
          }
        />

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
          <label className="text-sm text-slate-700"><div className="mb-1 text-xs font-semibold uppercase text-slate-500">Status</div>
            <select name="status" multiple size={3} defaultValue={statusFilter} className="rounded border border-slate-300 px-2 py-1 text-sm" title="Ctrl/Cmd-click for multiple">
              {STATUS_OPTIONS.map((s) => <option key={s} value={s}>{RESERVATION_LABEL[s]}</option>)}
            </select></label>
          <label className="text-sm text-slate-700"><div className="mb-1 text-xs font-semibold uppercase text-slate-500">Partner</div>
            <select name="partner" defaultValue={partnerFilter} className="rounded border border-slate-300 px-2 py-1 text-sm">
              <option value="">All partners</option>
              {partnerOptions.map((p) => <option key={p} value={p}>{p}</option>)}
            </select></label>
          <label className="flex items-center gap-1.5 pb-1.5 text-sm text-slate-700">
            <input type="checkbox" name="ar" value="1" defaultChecked={arOnly} className="h-4 w-4 rounded border-slate-300" /> AR &gt; 0</label>
          {canP && (
            <label className="flex items-center gap-1.5 pb-1.5 text-sm text-slate-700">
              <input type="checkbox" name="ap" value="1" defaultChecked={apOnly} className="h-4 w-4 rounded border-slate-300" /> AP &gt; 0</label>
          )}
          {sortKey && isSortAllowed(sortKey, canP) && <><input type="hidden" name="sort" value={sortKey} /><input type="hidden" name="dir" value={sortDir} /></>}
          <button className="rounded-lg bg-[#16a9c7] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1391ab]">Apply</button>
          {filtersActive && <Link href={`/reports?from=${from}&to=${to}${office ? `&office=${office}&mode=${mode}` : ""}`} className="pb-2 text-sm font-semibold text-[#0c6f84] hover:underline">Reset filters</Link>}
        </form>

        {includedChildCodes.length > 0 && (
          <div className="inline-flex items-center gap-2 rounded-full border border-[#16a9c7]/40 bg-[#16a9c7]/10 px-3 py-1 text-xs font-semibold text-[#0c6f84] no-print">
            <span aria-hidden>⌂</span> Includes child offices: {includedChildCodes.join(", ")}
          </div>
        )}

        {!canP && <div className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">Profit and cost are visible to Master, Finance and Admin only. You see operational figures (revenue, receivables).</div>}

        {canP && byOfficeV.length > 1 && (
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="mb-1 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">P&amp;L by office / entity</h2>
            <p className="mb-3 text-xs text-slate-500">Each operating office&apos;s share{filtersActive ? " (filtered rows)" : ""}. Use the Entity filter to combine a parent with its sub-offices, or isolate either.</p>
            <table className="w-full text-sm">
              <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-600">
                <th className="py-1" scope="col">Office</th><th className="text-right" scope="col">Reservations</th><th className="text-right" scope="col">Revenue</th><th className="text-right" scope="col">Cost</th><th className="text-right" scope="col">Profit</th></tr></thead>
              <tbody>
                {byOfficeV.map((o) => (
                  <tr key={o.oid} className="border-t border-slate-100 text-slate-800">
                    <td className="py-1.5 font-semibold text-slate-700">{o.office}</td>
                    <td className="text-right tabular-nums">{o.count}</td>
                    <td className="text-right tabular-nums">{usd(o.revenue)}</td>
                    <td className="text-right tabular-nums">{usd(o.cost)}</td>
                    <td className={`text-right font-semibold tabular-nums ${o.profit < 0 ? "text-red-600" : "text-[#1b2c46]"}`}>{usd(o.profit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {visible.length > 0 && [
          { title: "Summary by month", note: "Grouped by tour start month.", groups: byMonth, keyHead: "Month" },
          { title: "Summary by partner", note: "Grouped by partner, largest revenue first.", groups: byPartner, keyHead: "Partner" },
        ].map((sec) => (
          <div key={sec.title} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="mb-1 text-sm font-bold uppercase tracking-wide text-[#1b2c46] print:text-base">{sec.title}</h2>
            <p className="mb-3 text-xs text-slate-500">{sec.note}{filtersActive ? " Reflects active filters." : ""} Group sums equal the report total.</p>
            <table className="w-full text-sm">
              <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-600">
                <th className="py-1" scope="col">{sec.keyHead}</th><th className="text-right" scope="col">Reservations</th>
                <th className="text-right" scope="col">Revenue</th>
                {canP && <><th className="text-right" scope="col">Cost</th><th className="text-right" scope="col">Op.income</th><th className="text-right" scope="col">Profit</th></>}
                <th className="text-right" scope="col">AR</th>{canP && <th className="text-right" scope="col">AP</th>}</tr></thead>
              <tbody>
                {sec.groups.map((g) => (
                  <tr key={g.key} className="border-t border-slate-100 text-slate-800">
                    <td className="py-1.5 font-semibold text-slate-700">{g.key}</td>
                    <td className="text-right tabular-nums">{g.count}</td>
                    <td className="text-right tabular-nums">{usd(g.revenue)}</td>
                    {canP && <>
                      <td className="text-right tabular-nums">{usd(g.cost ?? 0)}</td>
                      <td className="text-right tabular-nums text-emerald-700">{(g.opIncome ?? 0) > 0 ? usd(g.opIncome ?? 0) : "—"}</td>
                      <td className={`text-right font-semibold tabular-nums ${(g.profit ?? 0) < 0 ? "text-red-600" : "text-[#1b2c46]"}`}>{usd(g.profit ?? 0)}</td>
                    </>}
                    <td className="text-right tabular-nums text-slate-600">{g.ar > 0 ? usd(g.ar) : "—"}</td>
                    {canP && <td className="text-right tabular-nums text-slate-600">{(g.ap ?? 0) > 0 ? usd(g.ap ?? 0) : "—"}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-1 text-sm font-bold uppercase tracking-wide text-[#1b2c46] print:text-base">Management report</h2>
          <p className="mb-3 text-xs text-slate-500">Period {from} → {to} · {filtersActive ? `${visible.length} of ${rows.length} reservations (filtered)` : `${rows.length} reservations`}</p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-600">
                {th("code", "Code", false, "py-2")}{th("office", "Office")}{th("partner", "Partner")}{th("start", "Start")}{th("end", "End")}{th("status", "Status")}
                {th("revenue", "Revenue", true)}{canP && <>{th("cost", "Cost", true)}{th("opincome", "Op.income", true)}{th("profit", "Profit", true)}</>}
                {th("ar", "AR", true)}{canP && th("ap", "AP", true)}</tr></thead>
              <tbody>
                {visible.map((r) => (
                  <tr key={r.id} className="border-t border-slate-100 text-slate-800">
                    {/* ROUTE-LIGHTENING A — row-unique href, unpaginated report table: a default
                        <Link> fires one RSC prefetch per visible row straight at the heaviest
                        route in the app, and one of the four that cost TWO prefetch requests
                        rather than one (route tree, then a render down to the [id] boundary).
                        This page owns no loading boundary, so switching the link off left the
                        click with NO feedback — the navigation cannot commit until the server
                        answers and the URL does not change meanwhile. Review called that out;
                        src/app/loading.tsx now covers it, a root boundary being the only one
                        that catches a jump into an unrelated route subtree.
                        The sortable column headers above are NOT changed — but NOT because they
                        deduplicate. Review checked: sortHref() emits ELEVEN DISTINCT hrefs, they
                        sit above the fold, and every sort click rewrites all eleven and re-fires
                        them, each running src/proxy.ts and its supabase.auth.getUser() first.
                        They are left alone because they are the primary control of this page and
                        their count is FIXED by the column list, not by the number of rows — the
                        same fixed-count reason the toolbar links keep theirs. Whether to turn
                        them off anyway is a product call, raised separately rather than taken. */}
                    <td className="py-1.5 font-mono text-xs"><Link href={`/reservations/${r.id}`} prefetch={false} className="text-[#0c6f84] hover:underline">{r.code}</Link></td>
                    <td className="text-xs font-semibold text-slate-600">{r.officeCode}</td>
                    <td>{r.partner_name ?? "—"}</td>
                    <td className="text-xs">{r.start_date}</td>
                    <td className="text-xs">{r.end_date ?? "—"}</td>
                    <td className="text-xs">{RESERVATION_LABEL[r.status as ReservationStatus]}</td>
                    <td className="text-right tabular-nums">{usd(r.revenue)}</td>
                    {canP && <>
                      <td className="text-right tabular-nums">{usd(r.cost)}</td>
                      <td className="text-right tabular-nums text-emerald-700">{r.commission > 0 ? usd(r.commission) : "—"}</td>
                      <td className={`text-right font-semibold tabular-nums ${r.profit < 0 ? "text-red-600" : "text-[#1b2c46]"}`}>{usd(r.profit)}</td>
                    </>}
                    <td className="text-right tabular-nums text-slate-600">{r.ar > 0 ? usd(r.ar) : "—"}</td>
                    {canP && <td className="text-right tabular-nums text-slate-600">{r.ap > 0 ? usd(r.ap) : "—"}</td>}
                  </tr>
                ))}
                {visible.length === 0 && <tr><td colSpan={canP ? 12 : 8} className="py-8 text-center text-slate-400">{rows.length === 0 ? "No reservations in this period." : "No reservations match the current filters."}</td></tr>}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-300 font-bold text-[#1b2c46]">
                  <td className="py-2" colSpan={6}>Total{filtersActive ? " (filtered)" : ""}</td>
                  <td className="text-right tabular-nums">{usd(Tv.revenue)}</td>
                  {canP && <>
                    <td className="text-right tabular-nums">{usd(Tv.cost)}</td>
                    <td className="text-right tabular-nums">{usd(Tv.commission)}</td>
                    <td className="text-right tabular-nums">{usd(Tv.profit)}</td>
                  </>}
                  <td className="text-right tabular-nums">{usd(Tv.ar)}</td>
                  {canP && <td className="text-right tabular-nums">{usd(Tv.ap)}</td>}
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
