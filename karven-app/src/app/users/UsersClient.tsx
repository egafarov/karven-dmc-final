"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { UsersResult } from "@/lib/users/list";
import { createUser, setUserRoleOffice, setUserActive } from "./actions";
import { CAPABILITIES, ALL_ROLES, roleHas } from "@/lib/auth/capabilities";
import { inp } from "@/components/ui";

type Office = { id: string; code: string; name: string };
const ROLES = ["admin", "master", "supervisor", "regular", "finance"];

export default function UsersClient({ result, offices }: { result: UsersResult; offices: Office[] }) {
  const router = useRouter();
  const officeCode = Object.fromEntries(offices.map((o) => [o.id, o.code]));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [f, setF] = useState({ email: "", password: "", fullName: "", role: "regular", officeId: offices[0]?.id ?? "" });

  async function wrap(fn: () => Promise<unknown>, ok?: string) {
    setBusy(true); setMsg(null);
    try { await fn(); if (ok) setMsg(ok); router.refresh(); }
    catch (e) { setMsg(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  }
  const create = () => wrap(async () => { await createUser(f); setF({ email: "", password: "", fullName: "", role: "regular", officeId: offices[0]?.id ?? "" }); }, "User created ✓");

  return (
    <main className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-4xl space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <img src="/karven-logo.png" alt="KARVEN" className="mb-1 h-8 object-contain" />
            <h1 className="text-2xl font-bold text-[#1b2c46]">Users &amp; roles</h1>
            <p className="text-sm text-slate-600">Admin/Master only. Roles drive data access; office sets visibility.</p>
          </div>
          <Link href="/dashboard" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">← Dashboard</Link>
        </div>

        {msg && <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700">{msg}</div>}

        {!result.isAdmin && (
          <div className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-800">Only Admin/Master can manage users.</div>
        )}

        {result.isAdmin && !result.serviceKey && (
          <div className="rounded-2xl border border-amber-300 bg-amber-50 p-5 text-sm text-amber-900">
            <p className="font-bold">Service role key not configured.</p>
            <p className="mt-1">To create users and edit roles, add the Supabase <b>service_role</b> key (Supabase Dashboard → Project Settings → API → <code>service_role</code>) to <code>karven-app/.env.local</code> as:</p>
            <pre className="mt-2 overflow-x-auto rounded bg-white/70 p-2 text-xs">SUPABASE_SERVICE_ROLE_KEY=eyJhbGciOi...</pre>
            <p className="mt-1">It is a <b>server-only secret</b> — do not prefix it with NEXT_PUBLIC. Restart the dev server after adding it.</p>
          </div>
        )}

        {result.isAdmin && result.serviceKey && (
          <>
            <section className="rounded-2xl border border-[#16a9c7]/40 bg-white p-5 shadow-sm">
              <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-[#0c6f84]">Create user</h2>
              <div className="flex flex-wrap items-end gap-3">
                <L label="Email"><input value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} className={inp + " w-52"} /></L>
                <L label="Password"><input value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} className={inp + " w-40"} /></L>
                <L label="Full name"><input value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} className={inp + " w-44"} /></L>
                <L label="Role"><select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })} className={inp + " w-32"}>{ROLES.map((r) => <option key={r}>{r}</option>)}</select></L>
                <L label="Office"><select value={f.officeId} onChange={(e) => setF({ ...f, officeId: e.target.value })} className={inp + " w-28"}>{offices.map((o) => <option key={o.id} value={o.id}>{o.code}</option>)}</select></L>
                <button onClick={create} disabled={busy || !f.email || !f.password} className="rounded-lg bg-[#16a9c7] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1391ab] disabled:opacity-50">Create</button>
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Team ({result.users.length})</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-600"><th className="py-2" scope="col">Email</th><th scope="col">Name</th><th scope="col">Role</th><th scope="col">Office</th><th scope="col">Status</th><th scope="col"></th></tr></thead>
                  <tbody>
                    {result.users.map((u) => (
                      <tr key={u.id} className={`border-t border-slate-100 ${u.active ? "text-slate-800" : "text-slate-400"}`}>
                        <td className="py-2">{u.email ?? "—"}</td>
                        <td>{u.full_name ?? "—"}</td>
                        <td><select defaultValue={u.role ?? "regular"} disabled={busy} onChange={(e) => wrap(() => setUserRoleOffice(u.id, e.target.value, u.office_id ?? offices[0]?.id ?? ""), "Updated ✓")} className={inp + " w-32"}>{ROLES.map((r) => <option key={r}>{r}</option>)}</select></td>
                        <td><select defaultValue={u.office_id ?? ""} disabled={busy} onChange={(e) => wrap(() => setUserRoleOffice(u.id, u.role ?? "regular", e.target.value), "Updated ✓")} className={inp + " w-28"}>{offices.map((o) => <option key={o.id} value={o.id}>{o.code}</option>)}</select></td>
                        {/* P1-B1 — auth-ban based status (D2); role/office stay editable while inactive (D6) */}
                        <td><span className={`rounded px-2 py-0.5 text-xs font-bold ${u.active ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600"}`}>{u.active ? "Active" : "Inactive"}</span></td>
                        <td className="text-right">
                          <button disabled={busy}
                            onClick={() => { if (window.confirm(u.active ? `Deactivate ${u.email ?? "this user"}? They will not be able to log in until reactivated. Nothing is deleted.` : `Reactivate ${u.email ?? "this user"}?`)) wrap(() => setUserActive(u.id, !u.active), u.active ? "User deactivated ✓" : "User reactivated ✓"); }}
                            className={`rounded-lg border px-2.5 py-1 text-xs font-semibold disabled:opacity-50 ${u.active ? "border-slate-300 bg-white text-slate-600 hover:border-red-400 hover:text-red-600" : "border-emerald-300 bg-white text-emerald-700 hover:bg-emerald-50"}`}>
                            {u.active ? "Deactivate" : "Reactivate"}
                          </button>
                        </td>
                      </tr>
                    ))}
                    {result.users.length === 0 && <tr><td colSpan={6} className="py-6 text-center text-slate-400">No users.</td></tr>}
                  </tbody>
                </table>
              </div>
            </section>

            {/* P1-B1 — role capability matrix (read-only; mirrors the live code rules, asserted by tests) */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="mb-1 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Role capabilities (read-only)</h2>
              <p className="mb-3 text-xs text-slate-500">Roles decide what a user can do; <b>offices decide whose records they see</b> (enforced server-side; AM is a virtual office under GE). This table mirrors the actual rules in the system.</p>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-600">
                    <th className="py-2 pr-2" scope="col">Capability</th>
                    {ALL_ROLES.map((r) => <th key={r} className="px-2 text-center capitalize" scope="col">{r}</th>)}
                  </tr></thead>
                  <tbody>
                    {CAPABILITIES.map((c) => (
                      <tr key={c.key} className="border-t border-slate-100">
                        <td className="py-1.5 pr-2 text-slate-700">{c.label}{c.note && <span className="ml-1 text-[11px] text-slate-400">({c.note})</span>}</td>
                        {ALL_ROLES.map((r) => (
                          <td key={r} className="px-2 text-center">{roleHas(c, r) ? <span className="font-bold text-emerald-600">✓</span> : <span className="text-slate-300">—</span>}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </div>
    </main>
  );
}

function L({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="text-sm text-slate-700"><div className="mb-1 text-xs font-semibold uppercase text-slate-500">{label}</div>{children}</label>;
}
