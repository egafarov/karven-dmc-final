"use client";

import { Fragment, useState } from "react";
import PageHeader from "@/components/nav/PageHeader";
import { useRouter } from "next/navigation";
import type { UsersResult, UserRow } from "@/lib/users/list";
import { createUser, setUserRoleOffice, setUserActive, setUserFullName, setUserPassword } from "./actions";
import { CAPABILITIES, ALL_ROLES, roleHas } from "@/lib/auth/capabilities";
import { inp } from "@/components/ui";
import ScreenMessageBox from "@/components/ui/ScreenMessageBox";
// A-008 TEAM-01 — `classifySaveError` / `refusalMessage` are gone from this screen. They were
// imported for one helper, `wrap()`, which classified the three older actions' THROWN refusals —
// a question a production build cannot answer, because it replaces the sentence and the marker
// with a digest. All five Team writes answer now, so nothing here reads a thrown message.
import { type ScreenMessage, type ScreenTone } from "@/lib/ui/saveOutcome";
import {
  type TeamWriteResult, type TeamWriteSubject, TEAM_WRITE_SUBJECTS,
  teamWriteScreenMessage, teamUnconfirmedMessage, PASSWORD_MIN_LEN, NAME_MAX_LEN,
  checkNewPassword,
} from "@/lib/users/teamWriteOutcome";

type Office = { id: string; code: string; name: string };
const ROLES = ["admin", "master", "supervisor", "regular", "finance"];

export default function UsersClient({ result, offices }: { result: UsersResult; offices: Office[] }) {
  const router = useRouter();
  const officeCode = Object.fromEntries(offices.map((o) => [o.id, o.code]));
  const [busy, setBusy] = useState(false);
  // TEAM-UX-01 — the sentence and its colour are ONE value. `msg` was a bare string in a neutral
  // slate box, so a refusal, a lost answer and a save all looked the same; worse, the box printed
  // whatever `e.message` held, which in a production build is Next's digest and nothing else.
  const [msg, setMsg] = useState<ScreenMessage | null>(null);
  // TEAM-PASS-02 — `confirm` joins the create form. It is state like any other field, and it is
  // deliberately part of `f` so the whole form clears together on a confirmed create.
  const [f, setF] = useState({ email: "", password: "", confirm: "", fullName: "", role: "regular", officeId: offices[0]?.id ?? "" });
  // TEAM-UX-01 — the per-row maintenance panel. One row at a time, opened explicitly, so a
  // password field is never sitting open on a screen the administrator is not looking at.
  const [editing, setEditing] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState("");
  const [pw, setPw] = useState({ a: "", b: "" });
  // TEAM-UX-01 ADDENDUM — Admin only. Decided on the SERVER, by `canMaintainUser` in
  // lib/users/teamWriteOutcome, and carried here as a fact rather than recomputed from a role
  // string in the browser: a value a client works out for itself is a value a client can be
  // made to work out differently. It is NOT `result.isAdmin`, which is the wider Admin-or-Master
  // set that may reach this screen at all. A Master keeps every older control below and is
  // simply not offered the two maintenance ones — and the server refuses them independently,
  // so hiding the button is the courtesy, not the protection.
  const canMaintain = result.canMaintain;

  /** A-008 TEAM-01 — HISTORICAL, INVERTED. `wrap()` lived here, for "the three OLDER actions,
   *  which still throw": it caught the rejection and asked `classifySaveError` whether the server
   *  had MARKED a refusal. That question has no answer in a production build — Next replaces a
   *  thrown server-action message with generic page text plus a digest, marker and all — so every
   *  refusal on those three buttons classified "unconfirmed" and rendered AMBER, including the
   *  Admin/Master gate, which ran before any read.
   *
   *  All five Team writes answer now, so there is ONE helper, and `classifySaveError` and
   *  `refusalMessage` have left this screen entirely.
   *
   *  `after` runs only on a confirmed save, so nothing an administrator typed is cleared on the
   *  strength of an answer that never came back. It RETURNS the tone, because two of the controls
   *  are selects that must be rolled back when the answer is anything but ok. */
  async function run(
    subject: TeamWriteSubject, call: () => Promise<TeamWriteResult>, after?: () => void,
  ): Promise<ScreenTone> {
    setBusy(true); setMsg(null);
    try {
      const shown = teamWriteScreenMessage(await call(), subject);
      setMsg(shown);
      if (shown.tone === "ok") { after?.(); router.refresh(); }
      return shown.tone;
    } catch {
      setMsg(teamUnconfirmedMessage(subject));
      return "warn";
    } finally { setBusy(false); }
  }

  /** A-008 TEAM-01 — the role and office selects were UNCONTROLLED (`defaultValue`), so a pick
   *  the server refused stayed on screen looking chosen. That is not preserved input — these two
   *  boxes report a STORED FACT, which role this person has and which office they belong to, and
   *  a box still showing a refused value is a false statement about the record. Worse, a select
   *  fires no `change` when the same option is re-picked, so the operator could not even retry.
   *
   *  Exactly the defect PR #161 corrected on the partner brand picker, and corrected the same
   *  way: the value is state, an optimistic pick is applied immediately so the control feels
   *  live, and anything that is not a confirmed save puts it back. */
  const [pick, setPick] = useState<Record<string, { role?: string; office?: string }>>({});
  const revert = (id: string, key: "role" | "office") =>
    setPick((p) => { const next = { ...(p[id] ?? {}) }; delete next[key]; return { ...p, [id]: next }; });
  const pickRole = (u: UserRow, role: string) => {
    setPick((p) => ({ ...p, [u.id]: { ...(p[u.id] ?? {}), role } }));
    void run(TEAM_WRITE_SUBJECTS.setRoleOffice, () => setUserRoleOffice(u.id, role, u.office_id ?? offices[0]?.id ?? ""))
      .then((tone) => { if (tone !== "ok") revert(u.id, "role"); });
  };
  const pickOffice = (u: UserRow, office: string) => {
    setPick((p) => ({ ...p, [u.id]: { ...(p[u.id] ?? {}), office } }));
    void run(TEAM_WRITE_SUBJECTS.setRoleOffice, () => setUserRoleOffice(u.id, u.role ?? "regular", office))
      .then((tone) => { if (tone !== "ok") revert(u.id, "office"); });
  };

  /** TEAM-PASS-02 — the create form's password pair is judged HERE, by the same pure rule the
   *  server will apply, before any call goes out. Two reasons, and only the first is speed: a
   *  typo in a masked box is the likeliest failure on this form, and it should cost nothing.
   *  The second is honesty about what the message means — a refusal returned locally is a
   *  DECISION, and it must not be dressed up as a round trip that failed.
   *
   *  It returns EARLY. Nothing is called, nothing is written, and — this is the part that
   *  matters — nothing is cleared, so the administrator corrects one box instead of retyping
   *  four. The form is emptied only by `run`'s `after`, which a confirmed save alone reaches. */
  const create = () => {
    const checked = checkNewPassword(f.password, f.confirm);
    if (!checked.ok) { setMsg({ text: checked.message, tone: "err" }); return; }
    // TEAM-WRITE-02 — `run`, not `wrap`. `createUser` answers now, so its refusals arrive as
    // outcomes to be shown in red rather than as rejections to be shrugged at in amber. The
    // clear is threaded as `after`, which `run` calls ONLY when the tone is ok — so a duplicate
    // email leaves every field exactly as typed, ready for one edit and another press.
    void run(TEAM_WRITE_SUBJECTS.createUser, () => createUser(f),
      () => setF({ email: "", password: "", confirm: "", fullName: "", role: "regular", officeId: offices[0]?.id ?? "" }));
  };

  const openEdit = (u: UserRow) => { setEditing(u.id); setNameDraft(u.full_name ?? ""); setPw({ a: "", b: "" }); setMsg(null); };
  const closeEdit = () => { setEditing(null); setPw({ a: "", b: "" }); };

  return (
    <main className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-4xl space-y-5">
        <PageHeader
          breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Users" }]}
          title="Users & roles"
          description="Admin/Master only. Roles drive data access; office sets visibility."
        />

        <ScreenMessageBox message={msg} />

        {!result.isAdmin && (
          <div className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-800">Only Admin/Master can manage users.</div>
        )}

        {/* ADDENDUM — a Master who used to expect an Edit button should be told where it went,
            once, in a quiet note, rather than by earning a refusal through clicking. */}
        {result.isAdmin && !canMaintain && (
          <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-[13px] leading-relaxed text-slate-600">
            Roles, offices, access and new accounts below are yours to manage as usual. Correcting
            someone&apos;s display name and setting a new password for an existing account are
            Admin-only — ask an Admin for those two.
          </div>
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
                {/* TEAM-PASS-01 — the initial password an Admin types for a NEW colleague is a
                    credential from the moment it is typed, exactly like the one the reset panel
                    below sets. This input carried no `type` at all, so it defaulted to text and
                    sat readable on screen — in a room, on a shared display, in any screenshot,
                    and in a browser's own form-restore. Masked with the same two attributes the
                    reset fields use. `new-password` also stops the manager offering a SAVED
                    credential here: this box is where an Admin invents one for somebody else,
                    and an autofilled personal password would be the worst possible default.
                    That slice changed nothing else about creation; TEAM-PASS-02 then added the
                    repeat box below and moved this path onto the shared eight-character rule. */}
                <L label="Password"><input type="password" autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} className={inp + " w-40"} /></L>
                {/* TEAM-PASS-02 — the repeat box. PR #163 masked the field above, which closed a
                    real exposure and opened a smaller one: an Admin can no longer read back what
                    they typed, so a typo becomes an account nobody can log into and a support
                    conversation nobody enjoys. Typing it twice is the check that masking removed,
                    and it is exactly what the reset panel below already does. */}
                <L label="Repeat password"><input type="password" autoComplete="new-password" value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} className={inp + " w-40"} /></L>
                <L label="Full name"><input value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} className={inp + " w-44"} /></L>
                <L label="Role"><select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })} className={inp + " w-32"}>{ROLES.map((r) => <option key={r}>{r}</option>)}</select></L>
                <L label="Office"><select value={f.officeId} onChange={(e) => setF({ ...f, officeId: e.target.value })} className={inp + " w-28"}>{offices.map((o) => <option key={o.id} value={o.id}>{o.code}</option>)}</select></L>
                <button onClick={create} disabled={busy || !f.email || !f.password} className="rounded-lg bg-[#16a9c7] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1391ab] disabled:opacity-50">Create</button>
              </div>
              {/* ADDENDUM — the rule, said once, before it is broken rather than after. The
                  number comes from the shared constant, so the sentence cannot drift from what
                  the code enforces. */}
              <p className="mt-3 text-[11px] leading-snug text-slate-500">
                At least {PASSWORD_MIN_LEN} characters, typed twice. Both boxes are masked, so the
                repeat is the only check against a typo. KARVEN never shows this password again —
                give it to them outside KARVEN.
              </p>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Team ({result.users.length})</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-600"><th className="py-2" scope="col">Email</th><th scope="col">Name</th><th scope="col">Role</th><th scope="col">Office</th><th scope="col">Status</th><th scope="col"></th></tr></thead>
                  <tbody>
                    {result.users.map((u) => (
                      <Fragment key={u.id}>
                      <tr className={`border-t border-slate-100 ${u.active ? "text-slate-800" : "text-slate-400"}`}>
                        <td className="py-2">{u.email ?? "—"}</td>
                        <td>{u.full_name ?? "—"}</td>
                        {/* A-008 TEAM-01 — same action, same arguments. What changed is that both
                            boxes are CONTROLLED and roll back: a refused pick no longer sits on
                            screen claiming to be this person's role or office. */}
                        <td><select value={pick[u.id]?.role ?? u.role ?? "regular"} disabled={busy} onChange={(e) => pickRole(u, e.target.value)} className={inp + " w-32"}>{ROLES.map((r) => <option key={r}>{r}</option>)}</select></td>
                        <td><select value={pick[u.id]?.office ?? u.office_id ?? ""} disabled={busy} onChange={(e) => pickOffice(u, e.target.value)} className={inp + " w-28"}>{offices.map((o) => <option key={o.id} value={o.id}>{o.code}</option>)}</select></td>
                        {/* P1-B1 — auth-ban based status (D2); role/office stay editable while inactive (D6) */}
                        <td><span className={`rounded px-2 py-0.5 text-xs font-bold ${u.active ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600"}`}>{u.active ? "Active" : "Inactive"}</span></td>
                        <td className="whitespace-nowrap text-right">
                          {/* ADDENDUM — offered to an Admin only. A Master still reaches this
                              screen and keeps the role, office and Deactivate controls beside
                              this cell; the Edit opener is simply not rendered for them, so
                              there is no button here that would answer with a refusal. */}
                          {canMaintain && (
                          <button type="button" disabled={busy} onClick={() => (editing === u.id ? closeEdit() : openEdit(u))}
                            aria-expanded={editing === u.id} aria-label={`Edit ${u.email ?? "this user"}`}
                            className="mr-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 hover:border-[#16a9c7] hover:text-[#0c6f84] disabled:opacity-50">
                            {editing === u.id ? "Close" : "Edit"}
                          </button>
                          )}
                          <button disabled={busy}
                            onClick={() => { if (window.confirm(u.active ? `Deactivate ${u.email ?? "this user"}? They will not be able to log in until reactivated. Nothing is deleted.` : `Reactivate ${u.email ?? "this user"}?`)) void run(TEAM_WRITE_SUBJECTS.setActive, () => setUserActive(u.id, !u.active)); }}
                            className={`rounded-lg border px-2.5 py-1 text-xs font-semibold disabled:opacity-50 ${u.active ? "border-slate-300 bg-white text-slate-600 hover:border-red-400 hover:text-red-600" : "border-emerald-300 bg-white text-emerald-700 hover:bg-emerald-50"}`}>
                            {u.active ? "Deactivate" : "Reactivate"}
                          </button>
                        </td>
                      </tr>
                      {/* ADDENDUM — the SECOND guard, and not a redundant one: `editing` is a
                          plain string in component state, so gating only the opener would leave
                          a stale id able to draw a password field. The panel itself asks the
                          same question the opener asked. */}
                      {canMaintain && editing === u.id && (
                        <tr className="border-t border-slate-100 bg-slate-50/70">
                          <td colSpan={6} className="px-3 py-4">
                            <div className="grid gap-5 sm:grid-cols-2">
                              {/* ── DISPLAY NAME ─────────────────────────────────────────── */}
                              <div>
                                <h3 className="mb-1 text-xs font-bold uppercase tracking-wide text-[#1b2c46]">Display name</h3>
                                <p className="mb-2 text-[11px] leading-snug text-slate-500">Shown in the team list, the dashboard greeting and on partner screens. Changing it does not affect their login.</p>
                                <div className="flex flex-wrap items-end gap-2">
                                  <L label="Full name">
                                    <input value={nameDraft} maxLength={NAME_MAX_LEN} disabled={busy}
                                      onChange={(e) => setNameDraft(e.target.value)}
                                      aria-label="Display name" className={inp + " w-56"} />
                                  </L>
                                  {/* Nothing clears `nameDraft` — a refusal leaves what was typed
                                      exactly where it is, so the correction can be made in place. */}
                                  <button type="button" disabled={busy}
                                    onClick={() => run(TEAM_WRITE_SUBJECTS.saveName, () => setUserFullName(u.id, nameDraft))}
                                    className="rounded-lg bg-[#16a9c7] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#1391ab] disabled:opacity-50">
                                    {busy ? "Saving…" : "Save name"}
                                  </button>
                                </div>
                              </div>

                              {/* ── PASSWORD ─────────────────────────────────────────────── */}
                              <div className="sm:border-l sm:border-slate-200 sm:pl-5">
                                <h3 className="mb-1 text-xs font-bold uppercase tracking-wide text-[#1b2c46]">Reset password</h3>
                                <p className="mb-2 text-[11px] leading-snug text-slate-500">
                                  The current password is never shown — KARVEN cannot read it. Share the new password outside KARVEN;
                                  it is not displayed again after you set it. This is a separate button on purpose: saving the name never touches the password.
                                </p>
                                <div className="flex flex-wrap items-end gap-2">
                                  <L label="New password">
                                    <input type="password" autoComplete="new-password" value={pw.a} disabled={busy}
                                      onChange={(e) => setPw({ ...pw, a: e.target.value })}
                                      aria-label="New password" className={inp + " w-40"} />
                                  </L>
                                  <L label="Repeat">
                                    <input type="password" autoComplete="new-password" value={pw.b} disabled={busy}
                                      onChange={(e) => setPw({ ...pw, b: e.target.value })}
                                      aria-label="Repeat new password" className={inp + " w-40"} />
                                  </L>
                                  {/* Cleared ONLY on a confirmed save — a mismatch or a refusal
                                      leaves both fields so the typo can be fixed, and a lost
                                      answer leaves them because we do not know what happened. */}
                                  <button type="button" disabled={busy || !pw.a || !pw.b}
                                    onClick={() => run(TEAM_WRITE_SUBJECTS.setPassword, () => setUserPassword(u.id, pw.a, pw.b), () => setPw({ a: "", b: "" }))}
                                    className="rounded-lg border border-red-300 bg-white px-3 py-1.5 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50">
                                    {busy ? "Working…" : "Set password"}
                                  </button>
                                </div>
                                <p className="mt-1 text-[11px] text-slate-400">At least {PASSWORD_MIN_LEN} characters. Type it twice.</p>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                      </Fragment>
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
