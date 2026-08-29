import { redirect, notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { invoiceTotal, type InvoiceLine } from "@/lib/invoice/lines";
import { costLineUSD } from "@/lib/reservation/pl";
// MONEYCURR-04 — money this screen cannot convert is held out of its USD figures and reported at
// face value, rather than divided by an invented rate of one.
import { EMPTY_USD_TOTAL, mergeUsdTotals, usdTotal } from "@/lib/money/usdTotals";
// REVTIER01 — the quoted fallback now answers from the tier recorded at conversion.
import {
  quotedRevenue, quotedRevenueUsd, quotedRevenueSource, isRevenueUnavailable,
} from "@/lib/reservation/quotedRevenue";
// REVTIER02 — the same three states the report uses, so one booking cannot be "confirmed" on one
// screen and an estimate on the other.
import { quotedRevenueState } from "@/lib/reports/revenueState";
import { canEditMoney } from "@/lib/reservation/phase";
import { canSeeProfit } from "@/lib/finance/visibility";
import { blackoutsForRange, type Blackout } from "@/lib/blackout";
import { resolveCatalogCountryCode } from "@/lib/catalog/countryScope";
import type { CatalogOptional, CatalogOptionalCost } from "@/lib/reservation/optionalPick";
import { attentionFlags } from "@/lib/reservation/cockpit";
import { holdDeadlineAlert, holdAlertText } from "@/lib/reservation/holdAlerts";
import { deriveOptionRelease } from "@/lib/reservation/holds";
import { bookingNamesHotel } from "@/lib/reservation/holdsDraftOffer";
import { operationalToday } from "@/lib/time/operationalDay";
import {
  routeFromProgram, routeFromStays, serviceConfirmSummary, archiveCountdown,
  paymentStatus, tourPhaseLabel, headerFieldsFromSnapshot,
} from "@/lib/reservation/header";
import { paxDisplay, durationLabel, tierOptionsFromSnapshot } from "@/lib/reservation/truth";
import { formatDMYRange } from "@/lib/format/date";
import { isDirectReservation, serviceLinesRevenueUSD } from "@/lib/reservation/direct";
import { RESERVATION_LABEL, type ReservationStatus } from "@/lib/quote/status";
import ReservationDetailClient from "./ReservationDetailClient";
import RoomingHoldsAdvisory from "./RoomingHoldsAdvisory";
import { reconcileRoomingVsHolds, type ReconHold } from "@/lib/reservation/roomingReconciliation";
import type { HeaderData } from "./ReservationHeader";
import { isRoomingReceived } from "./supplierAssignmentPanelModel";
import { showLinkControl } from "@/lib/partner/linkPartner";
import DirectServicesPanel from "./DirectServicesPanel";
import DirectDraftBar from "./DirectDraftBar";
import type { ServiceLineRow } from "../serviceLineActions";

export const dynamic = "force-dynamic";

export default async function ReservationDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: r } = await supabase
    .from("reservation").select("id, code, title, partner_id, partner_name, market, status, start_date, end_date, option_release_date, brand_id, office_id, quotation_id, snapshot, selected_tier_label, selected_tier_pax, selected_tier_foc, expected_pax, expected_foc, expected_pax_note, rooming_status, actual_pax, actual_foc, room_mix, held_rooms_summary, block_log, released_rooms_note, sales_stage, payment_term_code, payment_method, prepayment_days_before_arrival, credit_days, return_home_date").eq("id", id).single();
  if (!r) notFound();
  // PERF (no behavior change): every read that depends only on `id`/`user` is fetched in ONE parallel
  // batch instead of ~14 sequential round-trips. Identical queries, identical results; only the wire
  // pattern changes. Order-sensitive derivations (role/showProfit/blackouts) and the reads that depend
  // on this batch (supplier names, audit, people) still run AFTER it, exactly as before.
  // S3e-4 — the operational day in Baku, not the UTC day (one helper for every classifier).
  const today = operationalToday();
  const [
    { data: brands }, { data: offices }, { data: segments }, { data: prof },
    { data: inv }, { data: costs }, { data: supplierPayments }, { data: travelers }, { data: clientPayments },
    { data: commissions }, { data: days }, { data: holds }, { data: optionals }, { data: guideCash },
    { data: allBlackouts }, { data: noteRows },
    { data: optionalCatalog, error: optionalCatalogError }, { data: landmarks, error: landmarkError },
  ] = await Promise.all([
    supabase.from("brand").select("id, name").order("is_default", { ascending: false }).order("name"),
    supabase.from("office").select("id, code, name, countries").order("code"),
    supabase.from("reservation_segment").select("*").eq("reservation_id", id).order("created_at"),
    supabase.from("profile").select("role").eq("id", user.id).single(),
    supabase.from("invoice").select("lines, status, number, currency").eq("reservation_id", id).maybeSingle(),
    supabase.from("reservation_cost").select("*").eq("reservation_id", id).order("created_at"),
    supabase.from("payment").select("id, supplier_id, office_id, amount, currency, paid_on, method, reference, voided").eq("reservation_id", id).eq("kind", "supplier").order("paid_on"),
    supabase.from("traveler").select("id, full_name, kind, room_no, room_type, nationality").eq("reservation_id", id).order("room_no").order("created_at"),
    supabase.from("payment").select("amount, currency, voided").eq("reservation_id", id).eq("kind", "client"), // P0-2 header: AR side only
    supabase.from("reservation_commission").select("*").eq("reservation_id", id).order("created_at"),
    supabase.from("itinerary_day").select("*").eq("reservation_id", id).order("day_no"),
    // DR-1 — ordered by the STAY the group actually travels, not by the hotel's give-back
    // deadline. `release_date` is set per hotel and can be equal or inverted across a split
    // stay, which is what made Baku 10-11 / Sheki 11-12 come out backwards. Undated rows sort
    // last (nullsFirst: false) so the lines nobody has filled in do not head the itinerary.
    // The select is already `*`, so check_in / check_out were being fetched and thrown away.
    supabase.from("reservation_hold").select("*").eq("reservation_id", id)
      .order("check_in", { ascending: true, nullsFirst: false })
      .order("check_out", { ascending: true, nullsFirst: false })
      .order("release_date", { ascending: true, nullsFirst: false })
      // ADDENDUM — the seeded set ties on all three keys above (createDefaultHolds writes every
      // row with no stay dates and one shared suggested release date), so without this the server
      // order fell back to whatever the planner returned. created_at is immutable per 0078.
      .order("created_at", { ascending: true }),
    supabase.from("optional_tour").select("*").eq("reservation_id", id).order("created_at"),
    supabase.from("guide_cash").select("*").eq("reservation_id", id).order("created_at"),
    supabase.from("blackout").select("country, city, name, kind, from_date, to_date, note"),
    supabase.from("reservation_note").select("id, body, visibility, created_at, created_by, office_id").eq("reservation_id", id).order("created_at", { ascending: false }),
    // D1-A - the two reusable catalogues the Optional tours block picks from. Tenant reference
    // data, small and already readable by anyone who can open this page (0047 / 0041 select
    // policies are tenant-wide), so they join the batch above rather than adding a round trip.
    // They are NOT direct-only: every reservation has the optionals block, unlike the Services
    // panel. Inactive rows are left out - a catalogue entry withdrawn from sale should not be
    // offered for a new booking; rows already ON a reservation are unaffected, they are copies.
    // `country` is FREE TEXT on both (0077 explicitly excluded optionals/landmarks from the
    // controlled country_code). It is used to LABEL and to ORDER the picker, never to filter.
    supabase.from("optional_catalog").select("id, name, city, country, type, description, price_pp, currency, min_pax, guide_kind, guide_val, tl_kind, tl_val, op_kind, op_val, validity_note, optional_catalog_cost(optional_id, label, basis, amount, currency)").eq("active", true).order("name"),
    supabase.from("landmark").select("id, name, city, country, type, paid, fee, currency, duration_min, closed_days, museum_guide_required, museum_guide_cost, museum_guide_currency, description").eq("active", true).order("city").order("name"),
  ]);

  // D1-A - the cost lines come back NESTED inside their own catalogue row (a PostgREST embed
  // over the 0047 foreign key). No second round trip, and no ?in=(...) URL that grows with the
  // catalogue until something in front of the database truncates it. RLS still applies to the
  // embedded table, so this reads exactly what a separate query would have read.
  //
  // The error is checked EXPLICITLY, because the two failure modes are not the same thing: an
  // empty catalogue means "there is nothing to pick", a FAILED read means "we do not know what
  // there is". Treating the second as the first would hand the operator a picker whose costs are
  // quietly missing, and a prefill with absent costs overstates every margin it fills in.
  const catalogUnavailable = !!optionalCatalogError || !!landmarkError;
  const catalogRows = (optionalCatalog ?? []) as unknown as (CatalogOptional & { optional_catalog_cost?: CatalogOptionalCost[] | null })[];
  const optionalCatalogCosts: CatalogOptionalCost[] = catalogRows.flatMap((row) => row.optional_catalog_cost ?? []);
  const optionalCatalogRows: CatalogOptional[] = catalogRows.map((row) => {
    const flat: CatalogOptional & { optional_catalog_cost?: unknown } = { ...row };
    delete flat.optional_catalog_cost; // the nested copy must not be serialised to the browser twice
    return flat;
  });

  // D1-A - which country is this booking actually operating in? `reservation` has NO country
  // column of its own (checked across every migration), so this is DERIVED and never guessed:
  // the lead co-work segment country, else the owning office country when that office works in
  // exactly one. Anything ambiguous stays null - and a null context leaves the catalogue order
  // untouched, because sortByCountryRelevance orders and never removes.
  const segRows = (segments ?? []) as { country?: string | null; is_lead?: boolean }[];
  const leadSegment = segRows.find((s) => s.is_lead) ?? segRows[0];
  const officeRows = (offices ?? []) as { id: string; code: string; name: string; countries?: string[] | null }[];
  const ownOfficeCountries = (officeRows.find((o) => o.id === (r.office_id as string))?.countries ?? []).filter(Boolean);
  const activeCountryCode =
    resolveCatalogCountryCode(leadSegment?.country) ??
    (ownOfficeCountries.length === 1 ? resolveCatalogCountryCode(ownOfficeCountries[0]) : null);

  const role = (prof?.role as string) ?? "regular";
  const moneyEditable = canEditMoney((prof?.role as string) ?? "regular", r.status as string, r.start_date as string | null, today);
  const showProfit = canSeeProfit((prof?.role as string) ?? "regular");
  const blackouts = blackoutsForRange((allBlackouts ?? []) as Blackout[], r.start_date, r.end_date);

  // PCL-02 — the link-partner repair control. `showLinkControl` answers from the ROLE and the
  // booking's current binding, and only then is the catalogue queried. The query is GUARDED, not
  // merely ordered: for anyone else it is never issued, so no partner name reaches this page's
  // RSC payload — the same rule PCL-01 applies to /quote and /reservations/new. It is also
  // narrowed to the booking's own office, because that is the only office the action will accept
  // a partner from, and offering a choice the server would refuse is worse than offering none.
  const canLinkPartner = showLinkControl((prof?.role as string) ?? "regular", (r.partner_id as string | null) ?? null);
  const { data: linkablePartnerRows } = canLinkPartner
    ? await supabase.from("partner").select("id, name")
        .eq("office_id", r.office_id as string).eq("status", "active").order("name")
    : { data: [] as { id: string; name: string }[] };

  // Direct reservations (0073): revenue comes from service lines. Fetched ONLY when the
  // reservation is direct (quotation_id IS NULL) — quote-based pages issue ZERO extra queries,
  // so quote→reservation behavior stays byte-identical (regression-pinned).
  const direct = isDirectReservation(r);
  const { data: serviceLines } = direct
    ? await supabase.from("reservation_service_line")
        .select("id, name, category, supplier_id, service_date, sell_basis, sell_qty, sell_unit_price, sell_currency, cost_basis, cost_qty, cost_unit_price, cost_currency, cost_line_id, status, note, sort_order, created_at")
        .eq("reservation_id", id).order("sort_order").order("created_at")
    : { data: [] as { sell_qty: number | null; sell_unit_price: number | null; status: string }[] };

  // PR-2 — the Services panel needs the supplier directory (category-filtered picker with a
  // show-all fallback) and the extra-services catalog (quick-pick prefill). Fetched ONLY when
  // direct, so quote-based pages keep issuing ZERO extra queries (same doctrine as above).
  // …and the typical-meal LABELS for the "… - TBA" quick-add. The column list is the safety
  // property, not a convenience: `price_pp` and `currency` are NOT selected, so the accounting
  // value never reaches the browser and cannot be copied into a sale price. A direct service line
  // has no settable sell currency (0073 derives it from the reservation), so a meal default priced
  // in AZN/GEL would otherwise be redenominated as USD/EUR. Labels only — see
  // lib/reservation/typicalMealTba. Fetched ONLY when direct, like the two above.
  const [{ data: directSuppliers }, { data: directCatalog }, { data: directMealLabels }] = direct
    ? await Promise.all([
        supabase.from("supplier").select("id, name, category, city, active").order("name"),
        supabase.from("extra_service").select("id, name, supplier, city, type, unit, cost, currency").eq("active", true).order("type").order("name"),
        // ADDENDUM — `country` joins the safe, non-money column list so the picker can tell an
        // Azerbaijan default apart from an identically-labelled Georgian one. It is a text
        // disambiguator, NOT a filter: the query is deliberately still unscoped by country/office,
        // because hiding rows an operator may legitimately want is a worse failure than a long list.
        // `price_pp` and `currency` remain unselected — see lib/reservation/typicalMealTba for why
        // letting either reach the browser would silently redenominate money.
        supabase.from("meal_price_default").select("id, meal_kind, label, country").eq("active", true).order("meal_kind").order("label"),
      ])
    : [{ data: null }, { data: null }, { data: null }];

  // names for any supplier referenced by a cost line or a supplier payment (depends on the batch above)
  const supIds = [...new Set([...(costs ?? []).map((c) => c.supplier_id), ...(supplierPayments ?? []).map((p) => p.supplier_id)].filter(Boolean))] as string[];
  const { data: sups } = supIds.length ? await supabase.from("supplier").select("id, name").in("id", supIds) : { data: [] as { id: string; name: string }[] };
  const supplierNames = Object.fromEntries((sups ?? []).map((s) => [s.id, s.name]));

  const canSeeAudit = ["admin", "master", "finance"].includes(role);
  const relatedIds = [
    id,
    ...(costs ?? []).map((c) => c.id as string),
    ...(commissions ?? []).map((c) => c.id as string),
    ...(supplierPayments ?? []).map((p) => p.id as string),
    ...(segments ?? []).map((sg) => sg.id as string),
  ];
  const { data: auditRows } = canSeeAudit
    ? await supabase.from("audit_log").select("id, action, table_name, row_id, reason, actor, created_at")
        .in("row_id", relatedIds).order("created_at", { ascending: false }).limit(100)
    : { data: [] as { id: number; action: string; table_name: string; row_id: string; reason: string | null; actor: string | null; created_at: string }[] };

  // resolve people names (note authors + audit actors)
  const personIds = [...new Set([
    ...(noteRows ?? []).map((n) => n.created_by as string | null),
    ...(auditRows ?? []).map((a) => a.actor as string | null),
  ].filter(Boolean))] as string[];
  const { data: people } = personIds.length ? await supabase.from("profile").select("id, full_name").in("id", personIds) : { data: [] as { id: string; full_name: string | null }[] };
  const nameById = new Map((people ?? []).map((p) => [p.id as string, (p.full_name as string | null) || "User"]));
  const officeCodeById = new Map((offices ?? []).map((o) => [o.id as string, o.code as string]));

  const notes = (noteRows ?? []).map((n) => ({
    id: n.id as string, body: n.body as string, visibility: n.visibility as string, created_at: n.created_at as string,
    author_name: nameById.get(n.created_by as string) ?? "User", office_code: officeCodeById.get(n.office_id as string) ?? null,
    own: (n.created_by as string) === user.id,
  }));
  const audit = (auditRows ?? []).map((a) => ({
    id: String(a.id), action: a.action as string, table_name: a.table_name as string, created_at: a.created_at as string,
    actor_name: a.actor ? (nameById.get(a.actor as string) ?? "User") : "system", reason: (a.reason as string | null) ?? null,
  }));
  const canDeleteAny = ["admin", "master"].includes(role);

  const snap = r.snapshot as Record<string, unknown> | null;
  // DFB-DIRECT-02 — the one question `Draft from booking` depends on, answered on the server
  // because the snapshot never leaves it. A direct reservation's snapshot carries no `stays`,
  // so the seeder could only ever refuse; the screen stops offering the press.
  const snapshotNamesHotel = bookingNamesHotel(snap);
  const fx = (snap?.fx as Record<string, number>) ?? { USD: 1 };
  const cancelled = r.status === "cancelled";
  // REVTIER01 — a reservation keeps the sale terms of the tier chosen at conversion. The old
  // helper took whichever tier had the most pax, which overstated every booking sold at a smaller
  // one. This answers from `selected_tier_pax`, and when it cannot resolve that tier it says so
  // rather than substituting a different one.
  const quoted = quotedRevenue(snap, r.selected_tier_pax as number | null);
  // MONEYCURR-04 — `null` from either money branch means the same thing REVTIER02 already taught
  // this screen: show no figure, and build no profit on one.
  const revenueOrNull: number | null = cancelled ? 0
    : inv ? costLineUSD({ amount: invoiceTotal((inv.lines as InvoiceLine[]) ?? []), currency: String(inv.currency ?? "USD") }, fx)
    : direct ? serviceLinesRevenueUSD(serviceLines ?? [], String((snap?.saleCurrency as string | undefined) ?? "USD"), fx)
    : quotedRevenueUsd(quoted);
  // MONEYCURR-04 — `revenueUSD` stays a plain number, and `revenueOrNull` carries the refusal.
  // Splitting them keeps the finance-gating pins (reservationProfitVisibility, directReservationUi,
  // directReservationBackend, quotedRevenueRevTier01) reading the line they were written to guard:
  // those pins are about ROLE VISIBILITY, which this slice does not touch, and rewriting them to
  // accommodate a money change would have quietly widened what they no longer check.
  const revenueUSD = revenueOrNull ?? 0;
  // Only the QUOTED branch can be unknown: an invoice, service lines and a cancellation are all
  // facts. When it is, the screen shows no figure at all and no profit built on one.
  const revenueUnavailable = revenueOrNull === null || (!cancelled && !inv && !direct && isRevenueUnavailable(quoted));
  // Which of the two reasons it is, so the card can say the true one rather than the likely one.
  const revenueUntranslated = revenueOrNull === null;
  // REVTIER02 — a legacy estimate is not a confirmed sale, so the profit built on it must not be
  // presented as one either. Only the QUOTED branch can be an estimate.
  const revenueEstimated = !cancelled && !inv && !direct && quotedRevenueState(quoted) === "legacy_estimate";
  // REVTIER02 — the quoted sentences now name their own state ("Confirmed from…", "Estimate from…",
  // "Revenue unavailable —…"), so the screen prints them WHOLE. The other three branches keep the
  // wording they had, composed here rather than in the card, so one prop carries one finished
  // sentence and the card never has to know which branch it came from.
  const revenueSource = cancelled ? "from cancelled — retained charges only" : inv ? `from invoice ${inv.number}` : direct ? "from service lines" : quotedRevenueSource(quoted);

  // ---- P0-2 operational summary header (server-computed payload) ----------
  // Operational + AR-side data only. NO profit / supplier-cost-total / margin /
  // commission / P&L / AP-settlement value is computed for or passed into the
  // header, for any role (owner decision D-A).
  // MONEYCURR-04 — the header is operational, not P&L, and it must not INVENT a figure either.
  // An invoice in a currency with no rate, or a client payment in one, no longer contributes its
  // digits as dollars: it is excluded, and `invoiceComplete` / `clientPaidComplete` say so, so the
  // payment status below is computed from money that was actually valued.
  const invTotal = inv
    ? usdTotal([{ amount: invoiceTotal((inv.lines as InvoiceLine[]) ?? []), currency: String(inv.currency ?? "USD") }], fx)
    : EMPTY_USD_TOTAL;
  const invUSD = invTotal.usd;
  const clientPaidTotal = usdTotal((clientPayments ?? []).filter((p) => !p.voided) as { amount: number; currency: string }[], fx);
  const clientPaidUSD = clientPaidTotal.usd;
  const headerMoney = mergeUsdTotals(invTotal, clientPaidTotal);
  const stored = headerFieldsFromSnapshot(snap);
  // S3e-4 — ONE classifier for header, list and dashboard: the clock runs on the EARLIEST of
  // stored/derived, and the truth flags (unbacked / mismatch) ride into `flags` below, so this
  // header can no longer sit calm on a date the list is flagging red.
  const derivedRel = deriveOptionRelease((holds ?? []) as { confirmed: boolean; release_date: string | null; rooms: number }[]);
  const storedRel = (r.option_release_date as string | null) ?? null;
  const holdAlert = holdDeadlineAlert(r.status as string, storedRel, derivedRel, today, undefined, r.start_date as string | null);
  const releaseDate = holdAlert.effectiveDate;
  const rel = holdAlert.clock;
  const activeCosts = (costs ?? []).map((c) => ({ status: c.status as string }));
  const officesInvolved = [...new Set([
    r.office_id as string,
    ...(segments ?? []).map((s) => s.office_id as string),
    ...(costs ?? []).map((c) => c.office_id as string).filter(Boolean),
  ])].map((oid) => officeCodeById.get(oid) ?? "—");
  const pay = paymentStatus(invUSD, clientPaidUSD, !!inv);
  const arch = archiveCountdown(r.status as string, r.end_date as string | null, today);
  // E3 — route: programme titles first (unchanged behavior); ONLY when the
  // programme yields nothing AND no manual override exists, fall back to the
  // stays' catalogue cities (read-only lookup; view-only value, never persisted).
  const programRoute = routeFromProgram((snap as { program?: unknown } | null)?.program);
  let routeDerived = programRoute;
  if (!programRoute && !stored.route) {
    const snapStays = Array.isArray((snap as { stays?: unknown } | null)?.stays)
      ? ((snap as { stays: { hotelId?: unknown }[] }).stays)
      : [];
    const stayIds = [...new Set(snapStays
      .map((s) => (typeof s?.hotelId === "string" ? s.hotelId.trim() : ""))
      .filter((id) => id && id !== "__manual__"))];
    if (stayIds.length > 0) {
      const { data: stayHotels } = await supabase.from("supplier").select("id, city").in("id", stayIds);
      const cityById = Object.fromEntries((stayHotels ?? []).map((h) => [h.id as string, (h.city as string | null) ?? ""]));
      routeDerived = routeFromStays(snapStays as { hotelId?: string | null }[], cityById);
    }
  }
  const header: HeaderData = {
    reservationId: r.id as string,
    code: r.code as string,
    status: r.status as string,
    statusLabel: RESERVATION_LABEL[r.status as ReservationStatus] ?? (r.status as string),
    partner: (r.partner_name as string | null) ?? "—",
    canLinkPartner,
    linkablePartners: (linkablePartnerRows ?? []).map((p) => ({ id: p.id as string, name: p.name as string })),
    market: r.market as string,
    title: r.title as string,
    dates: formatDMYRange(r.start_date as string | null, r.end_date as string | null),
    durationLabel: durationLabel(r.start_date as string | null, r.end_date as string | null),
    phase: tourPhaseLabel(r.start_date as string | null, r.end_date as string | null, today),
    routeDerived,
    routeOverride: stored.route,
    flightsArrival: stored.arrival,
    flightsDeparture: stored.departure,
    // P2-CORE-1: truth fallback (actual → expected → selected tier → "not selected") —
    // NEVER the first/default quote tier (AQA-019).
    paxLabel: paxDisplay({
      actualPax: r.actual_pax as number | null, actualFoc: r.actual_foc as number | null,
      expectedPax: r.expected_pax as number | null, expectedFoc: r.expected_foc as number | null,
      selectedTierLabel: r.selected_tier_label as string | null,
    }, (travelers ?? []).length).label,
    officesInvolved,
    ownerOffice: officeCodeById.get(r.office_id as string) ?? "—",
    quotationId: (r.quotation_id as string | null) ?? null,
    serviceConfirmLabel: serviceConfirmSummary(activeCosts).label,
    paymentState: pay.state,
    paymentLabel: pay.label,
    invoiceLabel: inv ? `${inv.number ?? "—"} · ${inv.status ?? "—"}` : "No invoice",
    archiveLabel: arch.label,
    // S3e-4b: the header clock follows the classifier's own status gate and its own choice of
    // words — an option keeps the short "release Nd", a confirmed / in-operation booking gets
    // the owner's operational wording so nothing reads as if it were still on option.
    releaseLabel: rel.state !== "none"
      ? (holdAlert.vocabulary === "option"
        ? (rel.state === "overdue" ? `release overdue ${Math.abs(rel.daysLeft ?? 0)}d` : `release ${rel.daysLeft}d${releaseDate ? ` (${releaseDate})` : ""}`)
        : (rel.state === "overdue"
          ? `${holdAlertText(holdAlert.vocabulary).overdue} ${Math.abs(rel.daysLeft ?? 0)}d`
          : `Hotel release ${rel.daysLeft}d${releaseDate ? ` (${releaseDate})` : ""}`))
      : null,
    releaseLevel: rel.state !== "none" ? (rel.state === "overdue" ? "red" : rel.state === "due_soon" ? "amber" : "ok") : null,
    blackouts: blackouts.map((b) => ({ name: b.name, from_date: b.from_date, to_date: b.to_date })),
    flags: attentionFlags({
      status: r.status as string,
      startDate: r.start_date as string | null,
      endDate: r.end_date as string | null,
      optionReleaseDate: storedRel,
      derivedRelease: derivedRel,
      invoiceTotal: invUSD,
      paid: clientPaidUSD,
      hasInvoice: !!inv,
    }, today),
    editable: !cancelled && r.status !== "archived",
  };
  // -------------------------------------------------------------------------

  // P2-CORE-1: lifecycle truth payload + the quotation's tier OPTIONS (labels only) for the card picker.
  const truth = {
    selected_tier_label: r.selected_tier_label as string | null,
    selected_tier_pax: r.selected_tier_pax as number | null,
    selected_tier_foc: r.selected_tier_foc as number | null,
    expected_pax: r.expected_pax as number | null,
    expected_foc: r.expected_foc as number | null,
    expected_pax_note: r.expected_pax_note as string | null,
    rooming_status: (r.rooming_status as string) ?? "not_received",
    actual_pax: r.actual_pax as number | null,
    actual_foc: r.actual_foc as number | null,
    room_mix: r.room_mix,
    held_rooms_summary: r.held_rooms_summary as string | null,
    block_log: r.block_log,
    released_rooms_note: r.released_rooms_note as string | null,
    sales_stage: (r.sales_stage as string) ?? "quote_sent",
    start_date: r.start_date as string | null,
    end_date: r.end_date as string | null,
  };
  const tierOptions = tierOptionsFromSnapshot(snap);

  // CORE-3A B3 — supplier-assignment state + catalogues for the readiness panel. Read-only within the
  // existing tenant/office RLS (normal authenticated client; no service-role). A missing category row
  // is interpreted as not_started by the panel — NO backfill / NO row is created merely by viewing the
  // page. Cancelled assignments still load for history. Only the fields the panel needs are selected
  // (never cost_pp / currency — AQA-030/AQA-031 financial separation). Catalogues load without an
  // active filter so historical assignments to a now-inactive catalogue row still resolve their name;
  // the panel offers only active rows as new options.
  const [
    { data: rscRows }, { data: rsaRows },
    { data: hotelCat }, { data: restaurantCat }, { data: menuCat }, { data: guideCat }, { data: transportCat },
  ] = await Promise.all([
    supabase.from("reservation_supplier_category").select("category, status, note").eq("reservation_id", id).order("category"),
    supabase.from("reservation_supplier_assignment").select("id, category, status, hotel_supplier_id, restaurant_id, restaurant_menu_id, guide_id, transport_company_id, note").eq("reservation_id", id).order("created_at"),
    supabase.from("supplier").select("id, name, city, active").eq("category", "hotel").order("name"),
    supabase.from("restaurant").select("id, name, city, active, halal, capacity").order("city").order("name"),
    supabase.from("restaurant_menu").select("id, restaurant_id, name, menu_type, applies, active").order("name"),
    supabase.from("guide").select("id, first_name, last_name, nickname, active").order("last_name").order("first_name"),
    supabase.from("transport_company").select("id, name, city, active").order("name"),
  ]);
  const supplierAssignment = {
    categoryRows: rscRows ?? [], assignmentRows: rsaRows ?? [],
    hotels: hotelCat ?? [], restaurants: restaurantCat ?? [], menus: menuCat ?? [],
    guides: guideCat ?? [], transports: transportCat ?? [],
    roomingReceived: isRoomingReceived(r.rooming_status as string | null),
  };

  // PR-2 — cost rows OWNED by service lines (two-writer contract, F13): the cost sheet tags
  // them and blocks the hard delete that the FK (ON DELETE RESTRICT) would refuse anyway.
  // Includes cancelled lines' rows — the FK protects those too.
  const directCostLineIds = direct
    ? (((serviceLines ?? []) as ServiceLineRow[]).map((l) => l.cost_line_id).filter(Boolean) as string[])
    : [];

  // Draft bar UX hint: does this draft already hold ANY child data? Computed from the loads
  // this page already makes (all 14 cascade-child tables are represented above — payment via
  // its two kind-filtered reads). Decides only WHICH button shows (Discard vs Cancel); the
  // 0074 server guard re-checks emptiness as owner and stays authoritative either way.
  const draftHasData = direct && r.status === "draft" ? Boolean(
    (serviceLines ?? []).length || (costs ?? []).length || inv || (supplierPayments ?? []).length ||
    (clientPayments ?? []).length || (travelers ?? []).length || (days ?? []).length ||
    (holds ?? []).length || (optionals ?? []).length || (guideCash ?? []).length ||
    (commissions ?? []).length || (segments ?? []).length || (noteRows ?? []).length ||
    (rscRows ?? []).length || (rsaRows ?? []).length
  ) : false;

  // S3e-5 — advisory rooming-vs-holds reconciliation, computed from the SAME holds and
  // travelers this page already fetched. Pure classification; the panel is display-only.
  // LIVE reservations only: a cancelled/archived/completed tour (or an unfinalized draft)
  // must not read imperative advice about rooms — its holds card already says the record
  // is closed, and the advisory would point the wrong way.
  const roomingRecon = ["option", "confirmed", "in_operation"].includes(r.status as string)
    ? reconcileRoomingVsHolds(
      (holds ?? []) as ReconHold[],
      (travelers ?? []) as { full_name?: string | null; kind?: string | null; room_no?: string | null; room_type?: string | null }[],
    )
    : null;

  return (
    <ReservationDetailClient
      today={today}
      reservation={r}
      header={header}
      truth={truth}
      tierOptions={tierOptions}
      costs={costs ?? []}
      supplierPayments={supplierPayments ?? []}
      supplierNames={supplierNames}
      travelers={travelers ?? []}
      commissions={showProfit ? (commissions ?? []) : []}
      days={days ?? []}
      fx={fx}
      revenueUSD={showProfit ? revenueUSD : 0}
        revenueUntranslated={revenueUntranslated}
        serverMoneyGap={{ buckets: headerMoney.buckets, untranslatedRows: headerMoney.untranslatedRows, complete: headerMoney.complete }}
        revenueSource={revenueSource}
        revenueUnavailable={revenueUnavailable}
        revenueEstimated={revenueEstimated}
      moneyEditable={moneyEditable}
      amf={["admin", "master", "finance"].includes((prof?.role as string) ?? "regular")}
      holds={holds ?? []}
      bookingNamesHotel={snapshotNamesHotel}
      optionals={optionals ?? []}
      optionalCatalog={catalogUnavailable ? [] : optionalCatalogRows}
      optionalCatalogCosts={catalogUnavailable ? [] : optionalCatalogCosts}
      landmarks={catalogUnavailable ? [] : (landmarks ?? [])}
      catalogUnavailable={catalogUnavailable}
      activeCountryCode={activeCountryCode}
      guideCash={guideCash ?? []}
      brands={brands ?? []}
      blackouts={blackouts}
      offices={officeRows.map((o) => ({ id: o.id, code: o.code, name: o.name }))}
      segments={segments ?? []}
      showProfit={showProfit}
      notes={notes}
      audit={audit}
      canSeeAudit={canSeeAudit}
      canDeleteAny={canDeleteAny}
      role={role}
      supplierAssignment={supplierAssignment}
      linkedCostLineIds={direct ? directCostLineIds : undefined}
      roomingAdvisory={roomingRecon ? <RoomingHoldsAdvisory recon={roomingRecon} /> : undefined}
      directDraftBar={direct && r.status === "draft" ? (
        <DirectDraftBar reservationId={r.id as string} code={r.code as string} hasData={draftHasData}
          startDate={(r.start_date as string | null) ?? null} today={today} readOnly={role === "finance"} />
      ) : undefined}
      directServices={direct ? (
        <DirectServicesPanel
          reservationId={r.id as string}
          saleCurrency={String((snap?.saleCurrency as string | undefined) ?? "USD")}
          expectedPax={(r.expected_pax as number | null) ?? (r.selected_tier_pax as number | null)}
          lines={(serviceLines ?? []) as ServiceLineRow[]}
          suppliers={(directSuppliers ?? []).map((s) => ({
            id: s.id as string, name: s.name as string,
            category: (s.category as string | null) ?? "other",
            city: (s.city as string | null) ?? null,
            active: s.active !== false,
          }))}
          catalog={(directCatalog ?? []).map((c) => ({
            id: c.id as string, name: c.name as string,
            supplier: (c.supplier as string | null) ?? null,
            city: (c.city as string | null) ?? null,
            type: (c.type as string | null) ?? null,
            unit: String((c.unit as string | null) ?? "PG").toUpperCase(),
            cost: Number(c.cost) || 0,
            currency: String((c.currency as string | null) ?? "USD").toUpperCase(),
          }))}
          mealDefaults={(directMealLabels ?? []).map((m) => ({
            id: m.id as string,
            meal_kind: String((m.meal_kind as string | null) ?? "Both"),
            label: (m.label as string | null) ?? null,
            country: (m.country as string | null) ?? null,
            // No price_pp / currency — they were never selected, so there is nothing to pass on.
          }))}
          canSaveCatalog={["admin", "master", "supervisor"].includes(role)}
          locked={!moneyEditable || cancelled || r.status === "archived"}
        />
      ) : undefined}
    />
  );
}
