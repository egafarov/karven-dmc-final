import { redirect } from "next/navigation";
import Link from "next/link";
import PageHeader from "@/components/nav/PageHeader";
import { Button, Badge } from "@/components/ui/primitives";
import { ITINERARIES_LABEL, ITINERARIES_NAV_ITEMS } from "@/lib/nav/itinerariesNav";
import { createClient } from "@/lib/supabase/server";
import { signout } from "../login/actions";
import { invoiceTotal, type InvoiceLine } from "@/lib/invoice/lines";
import { sumPayments, balance } from "@/lib/payment/balance";
import { holdDeadlineAlert, holdAlertText, holdDeadlineActionable, type HoldDeadlineAlert } from "@/lib/reservation/holdAlerts";
import { deriveOptionRelease, type Hold } from "@/lib/reservation/holds";
import { operationalToday } from "@/lib/time/operationalDay";
import { QUOTATION_LABEL, type QuotationStatus, RESERVATION_LABEL, type ReservationStatus } from "@/lib/quote/status";

export const dynamic = "force-dynamic";

const usd = (x: number) => "USD " + Math.round(x).toLocaleString("en-US");

export default async function Dashboard() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase.from("profile").select("role, full_name").eq("id", user.id).single();
  // S3e-4 — the operational day in Baku, not the UTC day: deadline alerts must not flip at
  // 04:00 or 20:00 local. One value feeds every classifier on this page.
  const today = operationalToday();

  const [{ data: quotations }, { data: reservations }, { data: invoices }, { data: payments }] = await Promise.all([
    supabase.from("quotation").select("id, status"),
    supabase.from("reservation").select("id, code, title, status, option_release_date, start_date"),
    supabase.from("invoice").select("id, number, status, lines, partner_name"),
    supabase.from("payment").select("invoice_id, amount, voided").eq("kind", "client"),
  ]);

  const q = quotations ?? [];
  const res = reservations ?? [];
  const inv = invoices ?? [];
  const pays = payments ?? [];

  // S3e-4 — the minimal classifier diet for the deadline-truth alerts: which holds BIND and
  // their dates, fetched ONLY for reservations whose deadline is still ACTIONABLE. That is the
  // very predicate the classifier itself gates on (live status — option / confirmed /
  // in_operation, widened by S3e-4b — AND the tour has not started), so the fetch can never
  // drift from what is able to alert, and the row count stays far below the PostgREST cap.
  // If this read fails — or suspiciously fills a whole 1000-row page and may be truncated —
  // the panel degrades to the legacy stored-date clock instead of inventing truth chips out
  // of rows it never saw. RLS scopes the rows to what this user may see.
  const liveIds = res.filter((x) => holdDeadlineActionable(x.status, x.start_date as string | null, today)).map((x) => x.id as string);
  const { data: holdRows, error: holdErr } = liveIds.length
    ? await supabase.from("reservation_hold").select("reservation_id, status, confirmed, release_date, rooms, rooms_released").in("reservation_id", liveIds)
    : { data: [], error: null };
  const holdsReliable = !holdErr && (holdRows ?? []).length < 1000;

  // quotation KPIs
  const openQ = q.filter((x) => !["won", "lost", "expired"].includes(x.status)).length;
  const followUps = q.filter((x) => ["sent", "follow_up"].includes(x.status)).length;
  const wonQ = q.filter((x) => x.status === "won").length;

  // reservation KPIs + option-deadline alerts. S3e-4: the shared classifier answers BOTH
  // questions — how soon (clock on the effective date) and whether the stored date is even
  // telling the truth (unbacked / mismatch vs the binding-hold minimum). Rows surface when
  // either answer needs a person; nothing here acts on a hold, ever.
  const activeRes = res.filter((x) => ["option", "confirmed", "in_operation"].includes(x.status)).length;
  const holdsByRes = new Map<string, Hold[]>();
  for (const h of holdRows ?? []) {
    const rid = (h.reservation_id as string | null) ?? null;
    if (!rid) continue;
    const arr = holdsByRes.get(rid) ?? [];
    arr.push({
      confirmed: h.confirmed === true,
      release_date: (h.release_date as string | null) ?? null,
      rooms: Number(h.rooms) || 0,
      status: (h.status as string | null) ?? null,
      rooms_released: (h.rooms_released as number | null) ?? null,
    });
    holdsByRes.set(rid, arr);
  }
  const alertRank = (a: HoldDeadlineAlert) => (a.clock.state === "overdue" ? 0 : a.clock.state === "due_soon" ? 1 : 2);
  const deadlineAlerts = res
    .map((x) => ({
      ...x,
      // Unreliable holds read → classify with derived = stored: equal dates carry no issue
      // and the clock runs on the stored date — byte-for-byte the legacy panel, never a
      // false "unbacked"/"mismatch" chip from data this render did not actually see.
      alert: holdDeadlineAlert(x.status, x.option_release_date as string | null, holdsReliable ? deriveOptionRelease(holdsByRes.get(x.id) ?? []) : (x.option_release_date as string | null), today, undefined, x.start_date as string | null),
    }))
    .filter((x) => x.alert.clock.state === "overdue" || x.alert.clock.state === "due_soon" || x.alert.issue !== "none")
    .sort((a, b) => alertRank(a.alert) - alertRank(b.alert) || (a.alert.clock.daysLeft ?? 0) - (b.alert.clock.daysLeft ?? 0));

  // invoice balances (AR)
  const paidByInvoice = new Map<string, number>();
  for (const p of pays) {
    if (!p.invoice_id) continue;
    const arr = paidByInvoice.get(p.invoice_id) ?? 0;
    paidByInvoice.set(p.invoice_id, arr + (p.voided ? 0 : Number(p.amount) || 0));
  }
  const invWithBal = inv
    .filter((i) => i.status !== "cancelled")
    .map((i) => {
      const total = invoiceTotal((i.lines as InvoiceLine[]) ?? []);
      const paid = sumPayments([{ amount: paidByInvoice.get(i.id) ?? 0 }]);
      return { id: i.id, number: i.number, partner: i.partner_name as string | null, status: i.status, total, due: balance(total, paid) };
    });
  const arOutstanding = invWithBal.reduce((s, i) => s + Math.max(0, i.due), 0);
  const unpaid = invWithBal.filter((i) => i.due > 0 && i.status !== "paid").sort((a, b) => b.due - a.due);

  // Itinerary modules (New Quotation / Saved Quotations / Itinerary Constructor / Templates / Tour
  // Library) are grouped separately below from the shared B1 model (AQA-028) — intentionally excluded
  // from this general Modules collection so each itinerary route appears exactly once on the Dashboard.
  const navCards: { href: string; label: string; desc: string }[] = [
    { href: "/reservations", label: "Reservations", desc: "Operations, P&L, documents" },
    { href: "/holds", label: "Hotel holds", desc: "Every live hold, deadlines first" },
    { href: "/partners", label: "Partners", desc: "B2B directory, terms, history" },
    { href: "/suppliers", label: "Payable suppliers", desc: "Who KARVEN actually pays" },
    { href: "/hotels", label: "Hotels & Rates", desc: "Supplier rate catalogue" },
    { href: "/landmarks", label: "Landmarks", desc: "Museums & sights catalogue" },
    { href: "/restaurants", label: "Restaurants", desc: "Menus, halal & commissions" },
    { href: "/guides", label: "Guides", desc: "Languages, rates & expenses" },
    { href: "/transport", label: "Transport", desc: "Vehicles, companies & routes" },
    { href: "/optionals", label: "Optionals", desc: "Reusable excursions & meals" },
    { href: "/extra-services", label: "Extra services", desc: "MICE & one-off services" },
    { href: "/reports", label: "Reports", desc: "P&L / AR / AP by date range" },
    { href: "/settings", label: "Settings", desc: "Brand & requisites on documents" },
    { href: "/offices", label: "Offices", desc: "Real & virtual offices, co-work" },
    { href: "/users", label: "Users", desc: "Team accounts, roles & offices" },
    { href: "/pricing", label: "Pricing sandbox", desc: "Raw pricing engine" },
  ];

  return (
    <main className="min-h-screen bg-slate-50 p-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <div>
          <img src="/karven-logo.png" alt="KARVEN" className="mb-2 h-9 object-contain" />
          <PageHeader
            title="Dashboard"
            description={
              <>Signed in as <b>{profile?.full_name ?? user.email}</b> · role{" "}
                <Badge tone="info">{profile?.role ?? "—"}</Badge></>
            }
            actions={
              <form action={signout}>
                <Button variant="secondary" type="submit">Sign out</Button>
              </form>
            }
          />
        </div>

        {/* KPI tiles */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Kpi label="Open quotations" value={String(openQ)} hint={`${wonQ} won`} />
          <Kpi label="Active reservations" value={String(activeRes)} />
          <Kpi label="AR outstanding" value={usd(arOutstanding)} hint={`${unpaid.length} unpaid`} accent />
          <Kpi label="Follow-ups due" value={String(followUps)} />
        </div>

        {/* Needs attention */}
        <section className="grid gap-4 lg:grid-cols-2">
          <Panel title="Hotel hold deadlines" accent={deadlineAlerts.length > 0}>
            {deadlineAlerts.length === 0 ? <Empty>No hotel hold deadline is due soon.</Empty> : (
              <ul className="divide-y divide-slate-100">
                {deadlineAlerts.map((x) => (
                  <li key={x.id} className="flex items-center justify-between py-2 text-sm">
                    {/* ROUTE-LIGHTENING A — row-unique href. The dashboard is the first page every
                        operator loads in the morning, all of them at once, and these alert rows point
                        at /reservations/[id], the heaviest route in the app AND one of the four that
                        cost TWO prefetch requests rather than one (route tree, then a second request
                        that renders down to reservations/[id]/loading.tsx).
                        This page owns no loading boundary, so switching the link off left the click with
                        NO feedback at all — the navigation cannot commit until the server answers, and
                        the URL does not even change meanwhile. Review called that out, and the fix is
                        src/app/loading.tsx: a root boundary is the only one that covers a jump into an
                        unrelated route subtree. The click now shows a neutral skeleton immediately.
                        The navigation CARDS further down are NOT changed here — and NOT because their
                        hrefs deduplicate: they are 21 DISTINCT hrefs (5 itinerary items + 16 module
                        cards) and they really do fire ~21 prefetches on every dashboard load, each one
                        running src/proxy.ts and its supabase.auth.getUser() first. Turning those off is
                        a deliberate product decision about the app's primary navigation, not a
                        mechanical sweep, so it is raised for the owner rather than taken here. */}
                    <Link href={`/reservations/${x.id}`} prefetch={false} title={`${x.code} · ${x.title}`} className="min-w-0 flex-1 truncate pr-2 text-[#0c6f84] hover:underline">{x.code} · {x.title}</Link>
                    <span className="flex flex-wrap items-center justify-end gap-1">
                      {(x.alert.clock.state === "overdue" || x.alert.clock.state === "due_soon") && (
                        <span className={`rounded px-2 py-0.5 text-xs font-bold ${x.alert.clock.state === "overdue" ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-800"}`}>
                          {x.alert.clock.state === "overdue" ? `${holdAlertText(x.alert.vocabulary).overdue} ${Math.abs(x.alert.clock.daysLeft ?? 0)}d` : `${holdAlertText(x.alert.vocabulary).due_soon} · ${x.alert.clock.daysLeft}d left`}
                        </span>
                      )}
                      {x.alert.issue !== "none" && (
                        <span
                          className="rounded bg-amber-100 px-2 py-0.5 text-right text-[11px] font-bold text-amber-800"
                          title={x.alert.issue === "unbacked"
                            ? "No confirmed hold carries a date behind this deadline — confirm a hold with its release date, or set the date deliberately."
                            : "The stored reservation deadline and the held-room minimum disagree — open the reservation; one of the two may even be missing."}
                        >
                          {holdAlertText(x.alert.vocabulary)[x.alert.issue]}
                        </span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="Unpaid invoices" accent={unpaid.length > 0}>
            {unpaid.length === 0 ? <Empty>All invoices settled.</Empty> : (
              <ul className="divide-y divide-slate-100">
                {unpaid.slice(0, 8).map((i) => (
                  <li key={i.id} className="flex items-center justify-between py-2 text-sm">
                    {/* NOT changed, on purpose, and the reason is FIXED COUNT — the same reason the
                        navigation cards and the sort headers keep theirs. `unpaid.slice(0, 8)` can
                        never render more than eight of these however many invoices exist, so this
                        link does not multiply with the data and is not the unpaginated-list problem
                        this slice is about. The rule turns prefetch off where row count is unbounded;
                        a hard cap of eight is outside it. Review reverted this one. */}
                    <Link href={`/invoices/${i.id}`} className="text-[#0c6f84] hover:underline">{i.number} · {i.partner ?? "—"}</Link>
                    <span className="tabular-nums font-semibold text-[#1b2c46]">{usd(i.due)} <span className="text-xs font-normal text-slate-400">{i.status}</span></span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </section>

        {/* Navigation — Itineraries (AQA-028): grouped from the shared B1 model; no duplicated labels/routes/descriptions */}
        <section>
          <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-slate-500">{ITINERARIES_LABEL}</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {ITINERARIES_NAV_ITEMS.map((c) => (
              <Link key={c.id} href={c.href} className="group rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:border-[#16a9c7]">
                <div className="font-bold text-[#1b2c46] group-hover:text-[#0c6f84]">{c.label} →</div>
                <div className="text-xs text-slate-500">{c.description}</div>
              </Link>
            ))}
          </div>
        </section>

        {/* Navigation — other modules */}
        <section>
          <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-slate-500">Modules</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {navCards.map((c) => (
              <Link key={c.href} href={c.href} className="group rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:border-[#16a9c7]">
                <div className="font-bold text-[#1b2c46] group-hover:text-[#0c6f84]">{c.label} →</div>
                <div className="text-xs text-slate-500">{c.desc}</div>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}

function Kpi({ label, value, hint, accent }: { label: string; value: string; hint?: string; accent?: boolean }) {
  return (
    <div className={`rounded-2xl border p-4 shadow-sm ${accent ? "border-[#16a9c7]/40 bg-[#f3fbfc]" : "border-slate-200 bg-white"}`}>
      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</div>
      <div className="text-2xl font-extrabold tabular-nums text-[#1b2c46]">{value}</div>
      {hint && <div className="text-[11px] text-slate-500">{hint}</div>}
    </div>
  );
}
function Panel({ title, accent, children }: { title: string; accent?: boolean; children: React.ReactNode }) {
  return (
    <div className={`rounded-2xl border bg-white p-5 shadow-sm ${accent ? "border-amber-300" : "border-slate-200"}`}>
      <h3 className="mb-2 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">{title}</h3>
      {children}
    </div>
  );
}
function Empty({ children }: { children: React.ReactNode }) {
  return <p className="py-3 text-center text-sm text-slate-400">{children}</p>;
}
