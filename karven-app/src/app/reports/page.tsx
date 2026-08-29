import { redirect } from "next/navigation";
import Link from "next/link";
import PageHeader from "@/components/nav/PageHeader";
import { createClient } from "@/lib/supabase/server";
import { invoiceTotal, type InvoiceLine } from "@/lib/invoice/lines";
import { balance } from "@/lib/payment/balance";
import { costLineUSD, sumCostUSD, reservationPL } from "@/lib/reservation/pl";
import { isDirectReservation, serviceLinesRevenueUSD } from "@/lib/reservation/direct";
// REVTIER01 — reservation detail and this report answer from ONE helper, so a booking cannot show
// two different revenues on two screens.
import { quotedRevenue, quotedRevenueUsd, isRevenueUnavailable } from "@/lib/reservation/quotedRevenue";
// REVTIER02 — three revenue states, one splitter. No total on this page adds revenue by hand any
// more, so a confirmed sale, a legacy estimate and an unresolvable tier cannot land in one column.
import {
  quotedRevenueState, totalsByState, revenueBasisLabel, unavailableNotice,
  REVENUE_BASIS_COMBINED, REVENUE_BASIS_CONFIRMED, REVENUE_BASIS_ESTIMATE, REVENUE_BASIS_UNAVAILABLE,
  REVENUE_CELL_UNAVAILABLE, PROFIT_CELL_UNAVAILABLE, type RevenueState,
} from "@/lib/reports/revenueState";
import { optionalsTotals, type OptionalTour } from "@/lib/reservation/optionals";
// MONEYCURR-04 — the report no longer counts an amount it cannot convert. Money whose currency has
// no finite positive rate on the booking's frozen FX table is held OUT of every USD figure on this
// page and reported at face value, in its own currency, with a count.
import {
  EMPTY_USD_TOTAL, mergeUsdTotals, spellBuckets, untranslatedNote, untranslatedWarning, usdTotal,
  type UntranslatedBucket, type UsdTotal,
} from "@/lib/money/usdTotals";
import { canSeeProfit } from "@/lib/finance/visibility";
import { RESERVATION_LABEL, type ReservationStatus } from "@/lib/quote/status";
import PrintButton from "@/components/PrintButton";
import { serializeReportCsv, serializeByOfficeCsv, serializeReportGroupCsv, reportCsvFilename, isFilteredExportActive, type ExportRow } from "@/lib/reports/exportCsv";
import { applyReportFilters, sortReportRows, groupByMonth, groupByPartner, isSortAllowed, partnerLabel } from "@/lib/reports/grouping";
import ReportExportButton from "./ReportExportButton";
import { operationalToday } from "@/lib/time/operationalDay";

export const dynamic = "force-dynamic";

const usd = (x: number) => "USD " + Math.round(x).toLocaleString("en-US");

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; office?: string; mode?: string; status?: string | string[]; partner?: string; ar?: string; ap?: string; sort?: string; dir?: string }> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: prof } = await supabase.from("profile").select("role").eq("id", user.id).single();
  const canP = canSeeProfit(prof?.role);

  // PACK-B: the DEFAULT report window follows the Baku year, not the UTC one. This is a server
  // component, so there was never a hydration seam here - the defect was purely which year.
  // The two disagree for four hours once a year: between 20:00 UTC on 31 Dec and midnight UTC,
  // Baku is already in January, so an operator opening /reports on New Year's morning was shown
  // LAST year's figures by default, with the date boxes quietly pre-filled to prove it.
  //
  // The year is taken from the canonical operational day rather than computed separately, so
  // there is exactly one definition of "what year is it here" in the app. Only the DEFAULT
  // moves: an explicit ?from=/&to= in the URL still wins, unchanged, and nothing about how the
  // rows are queried, filtered, summed or exported is touched.
  const year = operationalToday().slice(0, 4);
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
    // REVTIER01 — `selected_tier_pax` is what makes the revenue the tier the partner agreed to
    // rather than the largest one quoted. Read-only; no other column changes.
    .from("reservation").select("id, code, title, partner_name, status, start_date, end_date, office_id, quotation_id, snapshot, selected_tier_pax")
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
    const costTotal = sumCostUSD(myCosts as { amount: number; currency: string }[], fx);
    const costUSD = costTotal.usd;
    const inv = invBy.get(r.id);
    const myPays = paysBy.get(r.id) ?? [];
    // REVTIER02 — the quoted branch answers with a STATE as well as a number, and an unresolvable
    // tier answers with NO number at all. An invoice, service lines and a cancellation are facts,
    // so they are confirmed; only a quotation can be an estimate or unresolvable. The precedence
    // itself — cancelled, then invoice, then direct, then quoted — is untouched.
    const quoted = quotedRevenue(r.snapshot, (r as { selected_tier_pax?: number | null }).selected_tier_pax ?? null);
    const quotedBranch = r.status !== "cancelled" && !inv && !isDirectReservation(r);
    const revenueState: RevenueState = quotedBranch ? quotedRevenueState(quoted) : "confirmed";
    // MONEYCURR-04 — an invoice or a direct sale in a currency with no rate answers `null`, and
    // `null` already means "no figure, and no profit built on one" to every consumer on this page.
    const revenue: number | null = r.status === "cancelled" ? 0
      : inv ? costLineUSD({ amount: invoiceTotal((inv.lines as InvoiceLine[]) ?? []), currency: String(inv.currency ?? "USD") }, fx)
      : isDirectReservation(r)
        ? serviceLinesRevenueUSD(slBy.get(r.id) ?? [], String((r.snapshot as { saleCurrency?: string } | null)?.saleCurrency ?? "USD"), fx)
      : isRevenueUnavailable(quoted) ? null : quotedRevenueUsd(quoted);
    const clientPaidTotal = usdTotal(myPays.filter((p) => p.kind === "client" && !p.voided) as { amount: number; currency: string }[], fx);
    const clientPaidUSD = clientPaidTotal.usd;
    const ar = inv && revenue !== null ? Math.max(0, balance(revenue, clientPaidUSD)) : 0;
    const supPaidTotal = usdTotal(myPays.filter((p) => p.kind === "supplier" && !p.voided) as { amount: number; currency: string }[], fx);
    const supPaidUSD = supPaidTotal.usd;
    const ap = Math.max(0, Math.round((costUSD - supPaidUSD) * 100) / 100);
    const myComm = (commBy.get(r.id) ?? []).filter((c) => c.status !== "cancelled");
    const commTotal = sumCostUSD(myComm as { amount: number; currency: string }[], fx);
    const commUSD = commTotal.usd;
    const optT = optionalsTotals((optBy.get(r.id) ?? []) as unknown as OptionalTour[], fx);
    const optProfit = r.status === "cancelled" ? 0 : optT.profitUSD;
    // A cancelled reservation's optionals contribute no income, so they contribute no gap either.
    const optTotal: UsdTotal = r.status === "cancelled" ? EMPTY_USD_TOTAL
      : { usd: 0, translatedRows: 0, buckets: optT.buckets, untranslatedRows: optT.untranslatedRows, complete: optT.complete };
    // Everything this row could not convert, in one place. `usd: 0` on the optionals total is
    // deliberate — only its buckets and counts are being merged, never a second copy of its money.
    const untranslated = mergeUsdTotals(costTotal, clientPaidTotal, supPaidTotal, commTotal, optTotal);
    // Revenue is the ONE figure that can be missing for a reason unrelated to currency (REVTIER02:
    // an unresolvable tier). The two reasons are counted apart so the notice for each stays true.
    const revenueUntranslated = revenue === null && !quotedBranch;
    // optionals net profit = operational income
    const pl = revenue === null
      ? { revenue: null, cost: costUSD, commission: commUSD + optProfit, profit: null, complete: untranslated.complete }
      : reservationPL(revenue, costUSD, commUSD + optProfit, untranslated.complete);
    return {
      ...r, revenue: pl.revenue, cost: pl.cost, commission: pl.commission, profit: pl.profit, ar, ap,
      revenueState: revenue === null ? ("unavailable" as RevenueState) : revenueState,
      untranslatedRows: untranslated.untranslatedRows, buckets: untranslated.buckets,
      moneyComplete: untranslated.complete, revenueUntranslated,
    };
  });

  // REVTIER02 — revenue and profit come from the ONE splitter; cost, op.income, AR and AP are
  // facts about a booking whatever its revenue state, so they still sum over every row.
  // MONEYCURR-04 — ONE merge rule for every aggregate on this page, so the grand total, the office
  // breakdown and the CSV cannot disagree about what was left out.
  const gapOf = (r: { untranslatedRows: number; buckets: UntranslatedBucket[] }): UsdTotal =>
    ({ usd: 0, translatedRows: 0, buckets: r.buckets, untranslatedRows: r.untranslatedRows, complete: r.untranslatedRows === 0 });
  const gapOver = (src: readonly { untranslatedRows: number; buckets: UntranslatedBucket[] }[]): UsdTotal =>
    mergeUsdTotals(...src.map(gapOf));
  /** A group summary carries the same two fields, optionally — absent means nothing was left out. */
  const gapOfGroup = (g: { untranslatedRows?: number; buckets?: UntranslatedBucket[] }): UsdTotal =>
    gapOf({ untranslatedRows: g.untranslatedRows ?? 0, buckets: g.buckets ?? [] });
  const plain = (src: typeof rows) => ({
    cost: src.reduce((a, r) => a + r.cost, 0),
    commission: src.reduce((a, r) => a + r.commission, 0),
    ar: src.reduce((a, r) => a + r.ar, 0),
    ap: src.reduce((a, r) => a + r.ap, 0),
  });
  const T = { ...totalsByState(rows), ...plain(rows) };

  // P&L grouped by operating office (entity breakdown)
  const byOfficeOf = (src: typeof rows) => [...new Set(src.map((r) => r.office_id as string))].map((oid) => {
    const rs = src.filter((r) => r.office_id === oid);
    const t = totalsByState(rs);
    return {
      oid, office: officeCode[oid] ?? "—", count: rs.length,
      revenue: t.revenue, confirmedRevenue: t.confirmedRevenue, estimateRevenue: t.estimateRevenue,
      unavailableCount: t.unavailableCount,
      cost: rs.reduce((a, r) => a + r.cost, 0),
      profit: t.profit, confirmedProfit: t.confirmedProfit, estimateProfit: t.estimateProfit,
      gap: gapOver(rs),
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
  const Tv = { ...totalsByState(visible), ...plain(visible) };
  // What the WHOLE period and what the DISPLAYED rows could not convert. Two figures because the
  // page already shows two sets of totals, and a warning that quietly describes the other one is
  // worse than no warning at all.
  const gapAll = gapOver(rows);
  const gapVisible = gapOver(visible);
  // REVTIER02 counts an unresolvable TIER. MONEYCURR-04 counts an unconvertible CURRENCY. They are
  // different failures with different remedies, so they are counted apart and each notice names
  // only its own rows — the REVTIER sentence stays exactly as true as it was.
  const tierUnavailableCount = visible.filter((r) => r.revenue === null && !r.revenueUntranslated).length;
  const revenueUntranslatedCount = visible.filter((r) => r.revenueUntranslated).length;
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
    revenueBasis: revenueBasisLabel(r.revenueState),
    ar: r.ar,
    // MONEYCURR-04 — finance-gated exactly like the money it describes: for a non-canP role the
    // spread adds nothing, so the two columns are absent from the header AND from every row.
    ...(canP ? {
      cost: r.cost, opIncome: r.commission, profit: r.profit, ap: r.ap,
      untranslatedRows: r.untranslatedRows, untranslatedAmounts: spellBuckets(r.buckets),
    } : {}),
  });
  const exportRows: ExportRow[] = rows.map(toExportRow);
  const exportTotals = {
    confirmedRevenue: T.confirmedRevenue,
    estimateRevenue: T.estimateRevenue,
    unavailableCount: T.unavailableCount,
    ar: T.ar,
    ...(canP ? {
      cost: T.cost, opIncome: T.commission, confirmedProfit: T.confirmedProfit, estimateProfit: T.estimateProfit, ap: T.ap,
      untranslatedRows: gapAll.untranslatedRows, untranslatedAmounts: spellBuckets(gapAll.buckets),
    } : {}),
  };
  const reportCsv = serializeReportCsv(exportRows, exportTotals, canP);
  // D1.3.2 — "Export filtered rows" payload: built ONLY when real filters are
  // active. Same serializer + same role stripping (toExportRow); rows are the
  // displayed `visible` in their current order; totals are the ALREADY-COMPUTED
  // screen Tv ("Total (filtered)"). Nothing is recalculated.
  const filteredReportCsv = exportFiltersActive
    ? serializeReportCsv(visible.map(toExportRow), {
        confirmedRevenue: Tv.confirmedRevenue,
        estimateRevenue: Tv.estimateRevenue,
        unavailableCount: Tv.unavailableCount,
        ar: Tv.ar,
        ...(canP ? {
          cost: Tv.cost, opIncome: Tv.commission, confirmedProfit: Tv.confirmedProfit, estimateProfit: Tv.estimateProfit, ap: Tv.ap,
          untranslatedRows: gapVisible.untranslatedRows, untranslatedAmounts: spellBuckets(gapVisible.buckets),
        } : {}),
      }, canP)
    : null;
  // D1.3.3 — by-month / by-partner CSV: serialize the SAME GroupSummary objects
  // the on-screen summaries render (built from `visible`, canP-shaped by D1.2).
  // Filenames carry `_filtered` exactly when real filters are active.
  // MONEYCURR-04 — the summaries already carry their own merged buckets; only the SPELLING is
  // added here, so the export and the screen read from the same aggregation and cannot diverge.
  const withGap = <T extends { buckets?: UntranslatedBucket[] }>(g: T) =>
    ({ ...g, untranslatedAmounts: spellBuckets(g.buckets ?? []) });
  const byMonthCsv = byMonth.length > 0 ? serializeReportGroupCsv("Month", byMonth.map(withGap), canP) : null;
  const byPartnerCsv = byPartner.length > 0 ? serializeReportGroupCsv("Partner", byPartner.map(withGap), canP) : null;
  // By-office CSV: only for canP roles and only when the on-screen table is shown.
  const byOfficeCsv = canP && byOffice.length > 1
    ? serializeByOfficeCsv(byOffice.map((o) => ({
        office: o.office, count: o.count,
        confirmedRevenue: o.confirmedRevenue, estimateRevenue: o.estimateRevenue, unavailableCount: o.unavailableCount,
        cost: o.cost, confirmedProfit: o.confirmedProfit, estimateProfit: o.estimateProfit,
        untranslatedRows: o.gap.untranslatedRows, untranslatedAmounts: spellBuckets(o.gap.buckets),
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
          description="By tour start date. Revenue from invoice if issued, else quotation. Confirmed revenue and legacy estimates are subtotalled separately; a reservation whose agreed tier cannot be resolved shows no figure and enters no total. Costs in USD at each booking's FX."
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
                <th className="py-1" scope="col">Office</th><th className="text-right" scope="col">Reservations</th>
                <th className="text-right" scope="col">Confirmed</th><th className="text-right" scope="col">Estimate</th>
                <th className="text-right" scope="col">Revenue<span className="ml-1 font-normal normal-case text-slate-400">incl. est.</span></th>
                <th className="text-right" scope="col">Unavailable</th>
                <th className="text-right" scope="col">Cost</th>
                <th className="text-right" scope="col">Profit<span className="ml-1 font-normal normal-case text-slate-400">incl. est.</span></th></tr></thead>
              <tbody>
                {byOfficeV.map((o) => (
                  <tr key={o.oid} className="border-t border-slate-100 text-slate-800">
                    <td className="py-1.5 font-semibold text-slate-700">{o.office}</td>
                    <td className="text-right tabular-nums">{o.count}</td>
                    <td className="text-right tabular-nums">{usd(o.confirmedRevenue)}</td>
                    <td className="text-right tabular-nums text-amber-700">{o.estimateRevenue !== 0 ? usd(o.estimateRevenue) : "—"}</td>
                    <td className="text-right tabular-nums">{usd(o.revenue)}</td>
                    <td className="text-right tabular-nums text-slate-500">{o.unavailableCount > 0 ? o.unavailableCount : "—"}</td>
                    <td className="text-right tabular-nums">{usd(o.cost)}{!o.gap.complete && <span className="mt-0.5 block text-[10px] font-semibold leading-tight text-amber-700">{untranslatedNote(o.gap)}</span>}</td>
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
                <th className="text-right" scope="col">Confirmed</th><th className="text-right" scope="col">Estimate</th>
                <th className="text-right" scope="col">Revenue<span className="ml-1 font-normal normal-case text-slate-400">incl. est.</span></th>
                <th className="text-right" scope="col">Unavailable</th>
                {canP && <><th className="text-right" scope="col">Cost</th><th className="text-right" scope="col">Op.income</th><th className="text-right" scope="col">Profit<span className="ml-1 font-normal normal-case text-slate-400">incl. est.</span></th></>}
                <th className="text-right" scope="col">AR</th>{canP && <th className="text-right" scope="col">AP</th>}</tr></thead>
              <tbody>
                {sec.groups.map((g) => (
                  <tr key={g.key} className="border-t border-slate-100 text-slate-800">
                    <td className="py-1.5 font-semibold text-slate-700">{g.key}</td>
                    <td className="text-right tabular-nums">{g.count}</td>
                    <td className="text-right tabular-nums">{usd(g.confirmedRevenue)}</td>
                    <td className="text-right tabular-nums text-amber-700">{g.estimateRevenue !== 0 ? usd(g.estimateRevenue) : "—"}</td>
                    <td className="text-right tabular-nums">{usd(g.revenue)}</td>
                    <td className="text-right tabular-nums text-slate-500">{g.unavailableCount > 0 ? g.unavailableCount : "—"}</td>
                    {canP && <>
                      <td className="text-right tabular-nums">{usd(g.cost ?? 0)}{!gapOfGroup(g).complete && <span className="mt-0.5 block text-[10px] font-semibold leading-tight text-amber-700">{untranslatedNote(gapOfGroup(g))}</span>}</td>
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
          <p className="mb-1 text-xs text-slate-500">Period {from} → {to} · {filtersActive ? `${visible.length} of ${rows.length} reservations (filtered)` : `${rows.length} reservations`}</p>
          {/* REVTIER02 — a reservation whose agreed tier cannot be resolved is COUNTED here. It used
              to be reported as a booking worth zero, which is the one thing it certainly is not. */}
          {tierUnavailableCount > 0 && (
            <p className="mb-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800">{unavailableNotice(tierUnavailableCount)}</p>
          )}
          {/* MONEYCURR-04 — money the USD columns could not convert, said out loud. The count is
              here rather than in the tier notice above because the two have different causes and
              different fixes: one needs a tier resolving, this one needs an exchange rate. */}
          {canP && !gapVisible.complete && (
            <p className="mb-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800">{untranslatedWarning(gapVisible)}</p>
          )}
          {revenueUntranslatedCount > 0 && (
            <p className="mb-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              {revenueUntranslatedCount === 1
                ? "1 reservation shows no revenue because its sale currency has no exchange rate on file. It is excluded from every revenue and profit total."
                : `${revenueUntranslatedCount} reservations show no revenue because their sale currency has no exchange rate on file. They are excluded from every revenue and profit total.`}
            </p>
          )}
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-600">
                {th("code", "Code", false, "py-2")}{th("office", "Office")}{th("partner", "Partner")}{th("start", "Start")}{th("end", "End")}{th("status", "Status")}
                {th("revenue", "Revenue", true)}<th className="text-right" scope="col">Basis</th>{canP && <>{th("cost", "Cost", true)}{th("opincome", "Op.income", true)}{th("profit", "Profit", true)}</>}
                {th("ar", "AR", true)}{canP && th("ap", "AP", true)}</tr></thead>
              <tbody>
                {visible.map((r) => (
                  <tr key={r.id} className="border-t border-slate-100 text-slate-800">
                    <td className="py-1.5 font-mono text-xs"><Link href={`/reservations/${r.id}`} className="text-[#0c6f84] hover:underline">{r.code}</Link></td>
                    <td className="text-xs font-semibold text-slate-600">{r.officeCode}</td>
                    <td>{r.partner_name ?? "—"}</td>
                    <td className="text-xs">{r.start_date}</td>
                    <td className="text-xs">{r.end_date ?? "—"}</td>
                    <td className="text-xs">{RESERVATION_LABEL[r.status as ReservationStatus]}</td>
                    <td className="text-right tabular-nums">{r.revenue === null ? <span className="text-slate-400">{REVENUE_CELL_UNAVAILABLE}</span> : usd(r.revenue)}</td>
                    <td className={`text-right text-[11px] ${r.revenueState === "legacy_estimate" ? "font-semibold text-amber-700" : "text-slate-500"}`}>{revenueBasisLabel(r.revenueState)}</td>
                    {canP && <>
                      {/* MONEYCURR-04 — the figure, and directly under it what the figure leaves
                          out. A cost cell that stays silent is how $190 of test money became
                          dollars in the first place. */}
                      <td className="text-right tabular-nums">{usd(r.cost)}
                        {!r.moneyComplete && <span className="mt-0.5 block text-[10px] font-semibold leading-tight text-amber-700">{untranslatedNote(gapOf(r))}</span>}
                      </td>
                      <td className="text-right tabular-nums text-emerald-700">{r.commission > 0 ? usd(r.commission) : "—"}</td>
                      <td className={`text-right font-semibold tabular-nums ${(r.profit ?? 0) < 0 ? "text-red-600" : "text-[#1b2c46]"}`}>{r.profit === null ? <span className="font-normal text-slate-400">{PROFIT_CELL_UNAVAILABLE}</span> : usd(r.profit)}</td>
                    </>}
                    <td className="text-right tabular-nums text-slate-600">{r.ar > 0 ? usd(r.ar) : "—"}</td>
                    {canP && <td className="text-right tabular-nums text-slate-600">{r.ap > 0 ? usd(r.ap) : "—"}</td>}
                  </tr>
                ))}
                {visible.length === 0 && <tr><td colSpan={canP ? 13 : 9} className="py-8 text-center text-slate-400">{rows.length === 0 ? "No reservations in this period." : "No reservations match the current filters."}</td></tr>}
              </tbody>
              <tfoot>
                {/* REVTIER02 — THREE totals, in this order, and the combined one is labelled. A
                    single "Total" row was how a legacy estimate reached the owner as agreed
                    revenue. Cost, op.income, AR and AP are facts about a booking whatever its
                    revenue state, so they sit on the combined line and are not split. */}
                <tr className="border-t-2 border-slate-300 font-bold text-[#1b2c46]">
                  <td className="py-2" colSpan={6}>Confirmed revenue{filtersActive ? " (filtered)" : ""}</td>
                  <td className="text-right tabular-nums">{usd(Tv.confirmedRevenue)}</td>
                  <td className="text-right text-[11px] text-slate-500">{REVENUE_BASIS_CONFIRMED}</td>
                  {canP && <><td /><td /><td className="text-right tabular-nums">{usd(Tv.confirmedProfit)}</td></>}
                  <td />{canP && <td />}
                </tr>
                <tr className="font-semibold text-amber-800">
                  <td className="py-1.5" colSpan={6}>Legacy estimate — no tier was recorded at conversion</td>
                  <td className="text-right tabular-nums">{usd(Tv.estimateRevenue)}</td>
                  <td className="text-right text-[11px]">{REVENUE_BASIS_ESTIMATE}</td>
                  {canP && <><td /><td /><td className="text-right tabular-nums">{usd(Tv.estimateProfit)}</td></>}
                  <td />{canP && <td />}
                </tr>
                <tr className="border-t border-slate-300 font-bold text-[#1b2c46]">
                  <td className="py-2" colSpan={6}>Total including estimates{filtersActive ? " (filtered)" : ""}</td>
                  <td className="text-right tabular-nums">{usd(Tv.revenue)}</td>
                  <td className="text-right text-[11px] text-slate-500">{REVENUE_BASIS_COMBINED}</td>
                  {canP && <>
                    <td className="text-right tabular-nums">{usd(Tv.cost)}{!gapVisible.complete && <span className="mt-0.5 block text-[10px] font-semibold leading-tight text-amber-700">{untranslatedNote(gapVisible)}</span>}</td>
                    <td className="text-right tabular-nums">{usd(Tv.commission)}</td>
                    <td className="text-right tabular-nums">{usd(Tv.profit)}</td>
                  </>}
                  <td className="text-right tabular-nums">{usd(Tv.ar)}</td>
                  {canP && <td className="text-right tabular-nums">{usd(Tv.ap)}</td>}
                </tr>
                {Tv.unavailableCount > 0 && (
                  <tr className="font-semibold text-slate-500">
                    <td className="py-1.5" colSpan={6}>Revenue unavailable — the selected tier cannot be resolved</td>
                    <td className="text-right tabular-nums">{Tv.unavailableCount}</td>
                    <td className="text-right text-[11px]">{REVENUE_BASIS_UNAVAILABLE}</td>
                    {canP && <><td /><td /><td /></>}
                    <td />{canP && <td />}
                  </tr>
                )}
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
