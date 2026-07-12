import { redirect } from "next/navigation";
import Link from "next/link";
import { ITINERARIES_LABEL, ITINERARIES_NAV_ITEMS } from "@/lib/nav/itinerariesNav";
import { createClient } from "@/lib/supabase/server";
import { signout } from "../login/actions";
import { invoiceTotal, type InvoiceLine } from "@/lib/invoice/lines";
import { sumPayments, balance } from "@/lib/payment/balance";
import { optionReleaseStatus } from "@/lib/reservation/option";
import { QUOTATION_LABEL, type QuotationStatus, RESERVATION_LABEL, type ReservationStatus } from "@/lib/quote/status";

export const dynamic = "force-dynamic";

const usd = (x: number) => "USD " + Math.round(x).toLocaleString("en-US");

export default async function Dashboard() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase.from("profile").select("role, full_name").eq("id", user.id).single();
  const today = new Date().toISOString().slice(0, 10);

  const [{ data: quotations }, { data: reservations }, { data: invoices }, { data: payments }] = await Promise.all([
    supabase.from("quotation").select("id, status"),
    supabase.from("reservation").select("id, code, title, status, option_release_date"),
    supabase.from("invoice").select("id, number, status, lines, partner_name"),
    supabase.from("payment").select("invoice_id, amount, voided").eq("kind", "client"),
  ]);

  const q = quotations ?? [];
  const res = reservations ?? [];
  const inv = invoices ?? [];
  const pays = payments ?? [];

  // quotation KPIs
  const openQ = q.filter((x) => !["won", "lost", "expired"].includes(x.status)).length;
  const followUps = q.filter((x) => ["sent", "follow_up"].includes(x.status)).length;
  const wonQ = q.filter((x) => x.status === "won").length;

  // reservation KPIs + option alerts
  const activeRes = res.filter((x) => ["option", "confirmed", "in_operation"].includes(x.status)).length;
  const optionAlerts = res
    .map((x) => ({ ...x, opt: optionReleaseStatus(x.status, x.option_release_date as string | null, today) }))
    .filter((x) => x.opt.state === "overdue" || x.opt.state === "due_soon")
    .sort((a, b) => (a.opt.daysLeft ?? 0) - (b.opt.daysLeft ?? 0));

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
    { href: "/partners", label: "Partners", desc: "B2B directory, terms, history" },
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
        <div className="flex items-center justify-between">
          <div>
            <img src="/karven-logo.png" alt="KARVEN" className="mb-1 h-9 object-contain" />
            <p className="text-sm text-slate-600">
              Signed in as <b>{profile?.full_name ?? user.email}</b> · role{" "}
              <span className="rounded bg-[#e7f6f9] px-2 py-0.5 text-xs font-bold text-[#0c6f84]">{profile?.role ?? "—"}</span>
            </p>
          </div>
          <form action={signout}>
            <button className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">Sign out</button>
          </form>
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
          <Panel title="Option deadlines" accent={optionAlerts.length > 0}>
            {optionAlerts.length === 0 ? <Empty>No options nearing release.</Empty> : (
              <ul className="divide-y divide-slate-100">
                {optionAlerts.map((x) => (
                  <li key={x.id} className="flex items-center justify-between py-2 text-sm">
                    <Link href={`/reservations/${x.id}`} className="text-[#0c6f84] hover:underline">{x.code} · {x.title}</Link>
                    <span className={`rounded px-2 py-0.5 text-xs font-bold ${x.opt.state === "overdue" ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-800"}`}>
                      {x.opt.state === "overdue" ? `overdue ${Math.abs(x.opt.daysLeft ?? 0)}d` : `${x.opt.daysLeft}d left`}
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
