import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { signout } from "../login/actions";

export default async function Dashboard() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profile")
    .select("role, office_id, full_name")
    .eq("id", user.id)
    .single();

  const { data: offices } = await supabase
    .from("office")
    .select("code, name, kind, currency")
    .order("code");

  return (
    <main className="min-h-screen bg-slate-50 p-8">
      <div className="mx-auto max-w-3xl">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <div className="text-xl font-extrabold tracking-[0.25em] text-[#1b2c46]">KARVEN</div>
            <p className="text-sm text-slate-600">
              Signed in as <b>{profile?.full_name ?? user.email}</b> · role{" "}
              <span className="rounded bg-[#e7f6f9] px-2 py-0.5 text-xs font-bold text-[#0c6f84]">
                {profile?.role ?? "—"}
              </span>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <a href="/partners"
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">
              Partners
            </a>
            <a href="/hotels"
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">
              Hotels &amp; Rates
            </a>
            <a href="/pricing"
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">
              Pricing
            </a>
            <a href="/quotations"
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">
              Quotations
            </a>
            <a href="/reservations"
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">
              Reservations
            </a>
            <a href="/quote"
              className="rounded-lg bg-[#16a9c7] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#1391ab]">
              Quotation →
            </a>
            <form action={signout}>
              <button className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">
                Sign out
              </button>
            </form>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-slate-500">
            Offices (from the database, RLS-scoped to your tenant)
          </h2>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase text-slate-600">
                <th className="py-2">Code</th>
                <th>Name</th>
                <th>Kind</th>
                <th>Currency</th>
              </tr>
            </thead>
            <tbody>
              {(offices ?? []).map((o) => (
                <tr key={o.code} className="border-t border-slate-100 text-slate-800">
                  <td className="py-2 font-semibold text-[#1b2c46]">{o.code}</td>
                  <td>{o.name}</td>
                  <td>{o.kind}</td>
                  <td>{o.currency}</td>
                </tr>
              ))}
              {(offices ?? []).length === 0 && (
                <tr>
                  <td colSpan={4} className="py-6 text-center text-slate-400">
                    No offices visible (check your profile/tenant).
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="mt-4 text-xs text-slate-500">
          M3 demo: real Supabase Auth + RLS. This list comes live from your database — you only see your tenant&apos;s rows.
        </p>
      </div>
    </main>
  );
}
