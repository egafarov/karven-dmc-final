// PCL-02 — LINKING A PARTNER RECORD TO A BOOKING THAT ONLY HAS A TYPED COMPANY NAME.
//
// THE DEAD END. PCL-01 made the catalogue Admin/Master only, so Supervisor and Regular author
// against free text and their reservations carry `partner_id = NULL`. At invoice time 0060's
// `set_invoice_number_v2` finds no partner, falls back to 0038's internal `INV-xxxxx`, and
// `invoice_block_generic_send` forbids an `INV-%` number from ever reaching 'sent'. The booking is
// real, the money is real, and the invoice cannot go to the client. Nothing in the product could
// repair it, because nothing anywhere assigned `partner_id` to a row that already existed.
//
// WHAT IS PROVED HERE, and how:
//   §1 the decision itself, EXECUTED — role first, then input, then binding, then invoices;
//   §2 that no refusal leaks database, framework or catalogue-probing information;
//   §3 the action's read ORDER — the role is answered before any row is read, and the partner is
//      read through the caller's own client so office scope is enforced by RLS rather than by a
//      hand-written comparison that could be forgotten;
//   §4 what a successful link actually writes, and what it deliberately does not touch;
//   §5 the invoice rules, against the REAL lifecycle constants from 0013/0038/0060;
//   §6 the UI — server-decided, guarded query, hidden control, no picker for locked-out roles;
//   §7 migration 0080: not SECURITY DEFINER, not `created_by`, and the one conversion escape;
//   §8 that PCL-01 and PR #127 are not regressed by any of it.
//
// Source pins are used where vitest's `environment: "node"` cannot import the module at all — a
// "use server" action, a "use client" component, a React server component. Everything that CAN be
// executed is executed: §1, §5 and part of §8 call real shipped functions.
//
// Relative imports throughout: the vitest config resolves no "@/" alias.

import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import {
  linkDecision, canLinkExistingBooking, showLinkControl, PARTNER_LINK_ROLES,
  LINK_NOT_PERMITTED, LINK_ALREADY_LINKED, LINK_NO_PARTNER_CHOSEN,
  LINK_INVOICE_SENT, LINK_INVOICE_DRAFT, LINK_PARTNER_NOT_AVAILABLE,
  LINK_PARTNER_OTHER_OFFICE, LINK_RACED, LINK_SAVED,
} from "../../lib/partner/linkPartner";
import { PARTNER_CATALOGUE_ROLES, canUsePartnerCatalogue } from "../../lib/partner/catalogueAccess";
import { normalizePaymentSnapshot } from "../../lib/partner/payment";

const read = (...p: string[]) => readFileSync(join(process.cwd(), "src", ...p), "utf8");
const readMig = (f: string) => readFileSync(join(process.cwd(), "supabase", "migrations", f), "utf8");

const action = read("app", "reservations", "linkPartnerActions.ts");
const headerUi = read("app", "reservations", "[id]", "ReservationHeader.tsx");
const detailPage = read("app", "reservations", "[id]", "page.tsx");
const mod = read("lib", "partner", "linkPartner.ts");
const mig0080 = readMig("0080_partner_binding_visibility.sql");
const mig0060 = readMig("0060_partner_invoice_numbering.sql");
const mig0038 = readMig("0038_invoice_cancel_reissue.sql");
const invoiceActions = read("app", "invoices", "actions.ts");

const ALL_ROLES = ["admin", "master", "supervisor", "regular", "finance"] as const;
const LOCKED_OUT = ["finance", "supervisor", "regular"] as const;

const AUTHORED = [
  LINK_NOT_PERMITTED, LINK_ALREADY_LINKED, LINK_NO_PARTNER_CHOSEN, LINK_INVOICE_SENT,
  LINK_INVOICE_DRAFT, LINK_PARTNER_NOT_AVAILABLE, LINK_PARTNER_OTHER_OFFICE, LINK_RACED, LINK_SAVED,
];

const at = (src: string, needle: string): number => {
  const i = src.indexOf(needle);
  if (i < 0) throw new Error(`marker not found: ${needle}`);
  return i;
};

/* Comments are not code — the PKGC-01/PCL-01 lesson. Every "this file does not do X" assertion
 * runs on stripped source, because the comment that EXPLAINS the rule necessarily contains the
 * very string the rule forbids. */
const stripTs = (src: string): string =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^[ \t]*\/\/.*$/gm, "");
const stripSql = (src: string): string =>
  src.replace(/^[ \t]*--.*$/gm, "").replace(/[ \t]--[^\n']*$/gm, "");

const ok = { role: "admin", partnerId: "p1", currentPartnerId: null, liveInvoice: null } as const;

/* ─────────────────────────────────────────────────────────────────────────────
   1 · THE DECISION, EXECUTED
   ────────────────────────────────────────────────────────────────────────── */
describe("PCL-02 §1 — linkDecision", () => {
  it("lets admin and master link an unlinked booking with no live invoice", () => {
    expect(linkDecision({ ...ok, role: "admin" })).toEqual({ ok: true });
    expect(linkDecision({ ...ok, role: "master" })).toEqual({ ok: true });
  });

  it.each(LOCKED_OUT)("refuses %s outright", (role) => {
    const d = linkDecision({ ...ok, role });
    expect(d.ok).toBe(false);
    if (!d.ok) { expect(d.code).toBe("NOT_PERMITTED"); expect(d.message).toBe(LINK_NOT_PERMITTED); }
  });

  it("denies by default on anything that is not exactly one of the two roles", () => {
    for (const bad of [null, undefined, "", "Admin", "MASTER", " admin", "owner", 1, {}, []]) {
      expect(canLinkExistingBooking(bad)).toBe(false);
      expect(linkDecision({ ...ok, role: bad }).ok).toBe(false);
    }
  });

  it("answers the ROLE before anything else — a refused caller learns nothing about the booking", () => {
    // Every other refusal condition is present at once. A permitted caller would be told about
    // the invoice; a locked-out one must be told only that they may not link.
    const d = linkDecision({
      role: "finance", partnerId: "", currentPartnerId: "already", liveInvoice: { status: "sent", number: "WGN-2706-03" },
    });
    expect(d.ok).toBe(false);
    if (!d.ok) expect(d.code).toBe("NOT_PERMITTED");
  });

  it("requires a partner to be chosen, and trims", () => {
    for (const empty of ["", "   ", null, undefined, 7]) {
      const d = linkDecision({ ...ok, partnerId: empty });
      expect(d.ok).toBe(false);
      if (!d.ok) expect(d.code).toBe("NO_PARTNER_CHOSEN");
    }
  });

  it("refuses a booking that is already linked rather than re-pointing it", () => {
    const d = linkDecision({ ...ok, currentPartnerId: "existing-partner" });
    expect(d.ok).toBe(false);
    if (!d.ok) { expect(d.code).toBe("ALREADY_LINKED"); expect(d.message).toBe(LINK_ALREADY_LINKED); }
  });

  it("treats a blank existing binding as unlinked, not as linked", () => {
    expect(linkDecision({ ...ok, currentPartnerId: "   " })).toEqual({ ok: true });
  });

  it("refuses when a DRAFT invoice exists, and names the path that really exists", () => {
    const d = linkDecision({ ...ok, liveInvoice: { status: "draft", number: "INV-00007" } });
    expect(d.ok).toBe(false);
    if (!d.ok) { expect(d.code).toBe("INVOICE_DRAFT"); expect(d.message).toBe(LINK_INVOICE_DRAFT); }
  });

  it("refuses when a sent or paid invoice exists, and never offers to rewrite it", () => {
    for (const status of ["sent", "paid"]) {
      const d = linkDecision({ ...ok, liveInvoice: { status, number: "WGN-2706-03" } });
      expect(d.ok).toBe(false);
      if (!d.ok) { expect(d.code).toBe("INVOICE_SENT"); expect(d.message).toBe(LINK_INVOICE_SENT); }
    }
  });

  it("treats an UNRECOGNISED invoice status as issued, never as a draft", () => {
    // Guessing "draft" would be the guess that rewrites a real document.
    for (const status of ["", "void", "SENT", "partially_paid", "future_status"]) {
      const d = linkDecision({ ...ok, liveInvoice: { status, number: "X" } });
      expect(d.ok).toBe(false);
      if (!d.ok) expect(d.code).toBe("INVOICE_SENT");
    }
  });

  it("orders binding before invoices — an already-linked booking says so first", () => {
    const d = linkDecision({ ...ok, currentPartnerId: "existing", liveInvoice: { status: "draft", number: "INV-1" } });
    expect(d.ok).toBe(false);
    if (!d.ok) expect(d.code).toBe("ALREADY_LINKED");
  });

  it("showLinkControl offers the control only where it could be used", () => {
    expect(showLinkControl("admin", null)).toBe(true);
    expect(showLinkControl("master", null)).toBe(true);
    expect(showLinkControl("admin", "already-linked")).toBe(false); // nothing to repair
    expect(showLinkControl("admin", "  ")).toBe(true);
    for (const role of LOCKED_OUT) {
      expect(showLinkControl(role, null)).toBe(false);
      expect(showLinkControl(role, "x")).toBe(false);
    }
  });

  it("the link role set is the SAME set as the catalogue role set", () => {
    // linkPartner.ts is import-free on purpose, so the two lists are physically separate. This is
    // what stops them drifting: widening one without the other fails here.
    expect([...PARTNER_LINK_ROLES]).toEqual([...PARTNER_CATALOGUE_ROLES]);
    expect(ALL_ROLES.filter(canLinkExistingBooking)).toEqual(ALL_ROLES.filter(canUsePartnerCatalogue));
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   2 · REFUSALS ARE AUTHORED AND LEAK NOTHING
   ────────────────────────────────────────────────────────────────────────── */
describe("PCL-02 §2 — the sentences", () => {
  const BANNED = [
    "row-level security", "row level security", "RLS", "policy", "postgres", "postgrest",
    "supabase", "SQLSTATE", "digest", "constraint", "relation", "column", "42501", "PGRST",
    "23505", "permission denied", "violates", "partner_id", "null",
  ];

  it.each(AUTHORED)("%s carries no database or framework vocabulary", (s) => {
    const lower = s.toLowerCase();
    for (const banned of BANNED) expect(lower).not.toContain(banned.toLowerCase());
  });

  it.each(AUTHORED)("%s is a finished sentence", (s) => {
    expect(s.trim()).toBe(s);
    expect(s.length).toBeGreaterThan(12);
    expect(/[.!]$/.test(s)).toBe(true);
  });

  it("an out-of-scope partner and a non-existent one read IDENTICALLY", () => {
    // Otherwise the refusal is an oracle: try ids until the wording changes and you have learned
    // which partners exist outside your offices.
    expect(LINK_PARTNER_NOT_AVAILABLE).toMatch(/not available in your offices/i);
    expect(LINK_PARTNER_NOT_AVAILABLE).not.toMatch(/does not exist|not found|unknown id/i);
    const uses = (stripTs(action).match(/LINK_PARTNER_NOT_AVAILABLE/g) ?? []).length;
    expect(uses, "the same sentence must serve every not-available path").toBeGreaterThanOrEqual(3);
  });

  it("the draft-invoice refusal names the real, tested operator path", () => {
    expect(LINK_INVOICE_DRAFT).toMatch(/cancel that draft invoice first/i);
    expect(LINK_INVOICE_DRAFT).toMatch(/reason is required/i);
    expect(LINK_INVOICE_DRAFT).toMatch(/issue the invoice again/i);
    // and that path really is what the code does: 0038 dropped the one-per-reservation unique so
    // a NEW invoice may follow a cancelled one, and the issue path only returns a LIVE invoice.
    expect(mig0038).toMatch(/drop the single-column unique on reservation_id/i);
    expect(invoiceActions).toContain('.neq("status", "cancelled")');
  });

  it("the sent-invoice refusal promises no rewrite", () => {
    expect(LINK_INVOICE_SENT).toMatch(/will not rewrite/i);
    expect(LINK_INVOICE_SENT).not.toMatch(/renumber(ed)? (it|the invoice) for you|we will fix/i);
  });

  it("the confirmation names the consequence the operator came for", () => {
    expect(LINK_SAVED).toMatch(/invoices issued from now on/i);
    expect(LINK_SAVED).toMatch(/partner'?s number/i);
  });

  it("no sentence promises anything about invoices already issued", () => {
    for (const s of AUTHORED) {
      expect(`${s}: ${/existing invoices? will|already[- ]issued invoices? will be/i.test(s)}`).toBe(`${s}: false`);
    }
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   3 · THE ACTION'S READ ORDER IS THE SECURITY PROPERTY
   ────────────────────────────────────────────────────────────────────────── */
describe("PCL-02 §3 — linkReservationPartner", () => {
  const code = () => stripTs(action);

  it("answers the role BEFORE any row is read", () => {
    const c = code();
    const guard = at(c, "const upfront = linkDecision({");
    expect(guard).toBeLessThan(at(c, 'from("reservation")'));
    expect(guard).toBeLessThan(at(c, 'from("invoice")'));
    expect(guard).toBeLessThan(at(c, 'from("partner")'));
    expect(c).toContain('return refused(upfront.code === "NOT_PERMITTED" ? "NOT_PERMITTED" : "INVALID_INPUT", upfront.message);');
  });

  it("RETURNS its refusals as data rather than throwing them", () => {
    // A thrown server-action error is replaced in production by a generic sentence plus a digest;
    // returned, the authored words survive (the saveResult.ts doctrine).
    const c = code();
    expect(c).not.toMatch(/throw new Error/);
    expect((c.match(/return refused\(/g) ?? []).length).toBeGreaterThanOrEqual(6);
    expect(c).toContain("return saved(LINK_SAVED);");
  });

  it("reads the partner through the CALLER'S client — scope is enforced by RLS, not by hand", () => {
    const c = code();
    expect(c).toContain('supabase\n    .from("partner")');
    // never a service role, never a definer helper, never an unscoped RPC
    for (const escape of ["service_role", "serviceRole", "createAdminClient", "SECURITY DEFINER", ".rpc("]) {
      expect(`${escape}: ${c.includes(escape)}`).toBe(`${escape}: false`);
    }
  });

  it("refuses a partner it cannot see, and one from another office, before writing", () => {
    const c = code();
    const notAvailable = at(c, "if (!p) return refused");
    const otherOffice = at(c, "if (p.office_id !== r.office_id) return refused");
    const write = at(c, 'from("reservation")\n    .update({');
    expect(notAvailable).toBeLessThan(write);
    expect(otherOffice).toBeLessThan(write);
    expect(c).toContain("LINK_PARTNER_OTHER_OFFICE");
  });

  it("checks the office against the BOOKING, not against the actor", () => {
    // An Admin is global; the booking is not. Comparing to the actor's office would refuse a
    // legitimate Admin repair and would silently allow the wrong thing for a Master.
    expect(code()).toContain("p.office_id !== r.office_id");
    expect(code()).not.toContain("p.office_id !== officeId");
  });

  it("a failed invoice probe stops the link — it is never read as 'no invoice'", () => {
    const c = code();
    expect(c).toContain("if (ei) return refused(");
    expect(at(c, "if (ei) return refused(")).toBeLessThan(at(c, 'from("reservation")\n    .update({'));
  });

  it("the UPDATE is optimistically guarded so ALREADY_LINKED cannot be raced", () => {
    const c = code();
    expect(c).toContain('.is("partner_id", null)');
    expect(c).toContain("if (!upd?.length) return refused(\"WRITE_REFUSED\", LINK_RACED);");
    // the guard must be on the same statement as the update
    const upd = c.slice(at(c, 'from("reservation")\n    .update({'), at(c, "if (eu) return refused"));
    expect(upd).toContain('.is("partner_id", null)');
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   4 · WHAT A LINK WRITES, AND WHAT IT LEAVES ALONE
   ────────────────────────────────────────────────────────────────────────── */
describe("PCL-02 §4 — the write", () => {
  it("sets the binding, the displayed name and the payment snapshot as ONE update", () => {
    const c = stripTs(action);
    // the FIRST `.eq("id", reservationId)` belongs to the reservation READ, far above the update.
    // Anchoring on it produced start > end and an empty slice that passed nothing while looking
    // like it asserted four things — so the end marker is searched from the update onwards.
    const start = at(c, 'from("reservation")\n    .update({');
    const upd = c.slice(start, c.indexOf('.eq("id", reservationId)', start));
    expect(upd).toContain("partner_id: p.id");
    expect(upd).toContain("partner_name:");
    expect(upd).toContain("...paymentSnapshot");
    expect(upd).toContain("updated_at:");
  });

  it("snapshots the payment policy by the SAME canonical rule conversion uses", () => {
    expect(action).toContain('import { normalizePaymentSnapshot } from "@/lib/partner/payment";');
    // executed: a canonical term is copied as one unit, a grandfathered partner contributes nothing
    expect(normalizePaymentSnapshot({
      payment_term_code: "credit", payment_method: "Bank", prepayment_days_before_arrival: null, credit_days: 30,
    })).toEqual({ payment_term_code: "credit", payment_method: "Bank", prepayment_days_before_arrival: null, credit_days: 30 });
    expect(normalizePaymentSnapshot({ payment_term_code: null, credit_days: 99 })).toEqual({});
    expect(normalizePaymentSnapshot(null)).toEqual({});
  });

  it("does NOT touch the document brand — 0079 resolves it at read time", () => {
    // `document_brand_id` walks reservation override → partner default → tenant default on every
    // read, so the partner's letterhead applies the moment the binding lands. Copying a brand id
    // here would freeze a value that is supposed to follow the partner.
    const c = stripTs(action);
    expect(c).not.toContain("brand");
  });

  it("does NOT touch any invoice — numbering is decided by the 0060 trigger at issue time", () => {
    const c = stripTs(action);
    expect(c).not.toContain('from("invoice").update');
    expect(c).not.toContain('from("invoice").insert');
    // "number" DOES appear — the live-invoice probe reads it to build the decision input. What
    // must not happen is a number being WRITTEN, so the assertion is scoped to the update block.
    const start = at(c, 'from("reservation")\n    .update({');
    const upd = c.slice(start, c.indexOf('.eq("id", reservationId)', start));
    expect(upd).not.toContain("number");
    expect(upd).not.toContain("invoice");
    // and the trigger really does read the reservation's partner at INSERT
    expect(mig0060).toContain("select partner_id into v_partner from public.reservation where id = new.reservation_id;");
    expect(mig0060).toContain("if new.number is null or new.number = '' then");
  });

  it("refreshes the screens whose contents just changed", () => {
    for (const p of ["`/reservations/${reservationId}`", '"/reservations"', "`/partners/${p.id}`"]) {
      expect(action).toContain(`revalidatePath(${p})`);
    }
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   5 · THE INVOICE LIFECYCLE THE RULES ARE BUILT ON
   ────────────────────────────────────────────────────────────────────────── */
describe("PCL-02 §5 — the lifecycle is real, not assumed", () => {
  it("an internal INV- number can never be sent — this is the whole reason the slice exists", () => {
    expect(mig0060).toContain("GENERIC_NUMBER_NOT_SENDABLE");
    expect(mig0060).toContain("new.number like 'INV-%'");
  });

  it("a partner-linked reservation gets the partner number instead", () => {
    expect(mig0060).toContain("new.number := private.next_partner_invoice_number(new.tenant_id, v_partner, new.issue_date);");
  });

  it("the action defines a LIVE invoice exactly as the issue path does", () => {
    expect(action).toContain('.neq("status", "cancelled")');
    expect(invoiceActions).toContain('.neq("status", "cancelled")');
  });

  it("'cancelled' is a real status and re-issue after cancellation is a real path", () => {
    const invoiceTable = readMig("0013_invoice.sql");
    expect(invoiceTable).toContain("check (status in ('draft','sent','paid','cancelled'))");
    expect(invoiceActions).toContain("export async function cancelInvoice");
    expect(invoiceActions).toContain("A cancellation reason is required.");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   6 · THE UI
   ────────────────────────────────────────────────────────────────────────── */
describe("PCL-02 §6 — the control is quiet, server-decided and guarded", () => {
  it("the page decides with showLinkControl BEFORE it queries the catalogue", () => {
    const p = stripTs(detailPage);
    const decide = at(p, "const canLinkPartner = showLinkControl(");
    const query = at(p, 'supabase.from("partner").select("id, name")');
    expect(decide).toBeLessThan(query);
    // GUARDED, not merely preceded — the query sits on the true branch
    const between = p.slice(decide, query);
    // `? await supabase.from(...)` — the ternary's true branch is awaited, so the tail between the
    // decision and the query is "canLinkPartner ⏎ ? await ". Matching only `?` here would have
    // been a pin on formatting rather than on the guard.
    expect(between).toMatch(/canLinkPartner\s*\r?\n?\s*\?\s*(await\s+)?$/);
    const after = p.slice(query);
    const elseAt = after.indexOf(": { data: [] as");
    expect(elseAt, "no empty-list else branch").toBeGreaterThan(-1);
    expect(after.slice(elseAt, after.indexOf("\n", elseAt))).not.toContain("supabase");
  });

  it("the page issues exactly ONE partner query, the guarded one", () => {
    expect((stripTs(detailPage).match(/from\("partner"\)/g) ?? []).length).toBe(1);
  });

  it("the catalogue slice is narrowed to the booking's own office and to active partners", () => {
    const p = stripTs(detailPage);
    const q = p.slice(at(p, 'supabase.from("partner").select("id, name")'));
    expect(q.slice(0, 200)).toContain('.eq("office_id", r.office_id as string)');
    expect(q.slice(0, 200)).toContain('.eq("status", "active")');
    // and it selects NOTHING commercial — no terms, credit, commission, tier or notes
    const cols = q.slice(at(q, 'select("id, name")'), at(q, 'select("id, name")') + 40);
    for (const leak of ["commission", "credit", "tier", "payment", "notes"]) {
      expect(cols.toLowerCase()).not.toContain(leak);
    }
  });

  it("the header renders the control only behind the server's flag", () => {
    expect(headerUi).toContain("{h.canLinkPartner && (");
    expect(headerUi).toContain("linkablePartners?: { id: string; name: string }[];");
    expect(headerUi).toContain("canLinkPartner?: boolean;");
  });

  it("the control is a repair tool, not a catalogue browser", () => {
    const ui = headerUi.slice(at(headerUi, "{h.canLinkPartner && ("), at(headerUi, "<span className=\"text-xs text-slate-500\">· {h.market}</span>"));
    // one select, one confirm, one cancel — and no route into the catalogue
    expect((ui.match(/<select/g) ?? []).length).toBe(1);
    expect(ui).not.toContain('href="/partners"');
    expect(ui).not.toContain("commission");
    expect(ui).toContain("Link partner record");
  });

  it("the client guards against double submission and never silently swallows a lost answer", () => {
    expect(headerUi).toContain("if (linking) return;");
    // an empty selection SAYS so rather than doing nothing — a dead button teaches distrust
    expect(headerUi).toContain('if (!linkId) { setLinkOk(false); setLinkMsg("Choose a partner to link."); return; }');
    expect(headerUi).toContain("could not confirm whether the partner was linked");
  });

  it("the control adds no `disabled` — PR #113's focus fix is not reopened", () => {
    // Disabling a control under the operator's cursor moves focus to the body and loses their
    // place. Two older suites guard this whole FILE in any spelling; this pins it from PCL-02's
    // side too, so the rule is stated where the control that could break it lives.
    expect(headerUi).not.toMatch(/disabled\s*=/);
    // and the protection that actually matters is still present, in the handler
    const handler = headerUi.slice(at(headerUi, "async function doLinkPartner()"), at(headerUi, "function save(field: HeaderField"));
    expect(handler).toContain("if (linking) return;");
    expect(handler).toContain("setLinking(true)");
    expect(handler).toContain("setLinking(false)");
  });

  it("the link handler sits BELOW the field-save path, which two older guards anchor to", () => {
    // Both `headerFieldPersistence` and `moneyFirstAmberLostAnswer` locate the field-save path by
    // the FIRST `} catch {` / `} finally {` in this file. A second try/catch placed above runSave
    // re-points them at the wrong function — they keep passing while asserting nothing. Order is
    // load-bearing, so it is pinned rather than left to whoever edits next.
    expect(at(headerUi, "async function runSave(")).toBeLessThan(at(headerUi, "async function doLinkPartner("));
    expect(headerUi.indexOf("} catch {")).toBeLessThan(at(headerUi, "async function doLinkPartner("));
  });

  it("the control never appears for a locked-out role, at any binding state", () => {
    // proved on the real predicate the page calls
    for (const role of LOCKED_OUT) {
      for (const binding of [null, "", "  ", "linked"]) {
        expect(`${role}/${binding}: ${showLinkControl(role, binding)}`).toBe(`${role}/${binding}: false`);
      }
    }
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   7 · MIGRATION 0080
   ────────────────────────────────────────────────────────────────────────── */
describe("PCL-02 §7 — you may not bind a partner you cannot see", () => {
  const code = () => stripSql(mig0080);

  it("is NOT security definer — running as the caller is the entire mechanism", () => {
    const body = code().slice(
      at(code(), "create or replace function private.assert_partner_binding_visible"),
      at(code(), "revoke all on function private.assert_partner_binding_visible"),
    );
    expect(body).not.toMatch(/security\s+definer/i);
    expect(body).toContain("set search_path to 'public'");
    // the visibility test itself
    expect(body).toContain("if exists (select 1 from public.partner p where p.id = new.partner_id) then");
  });

  it("does NOT rely on created_by, which is caller-supplied and proves nothing", () => {
    expect(code()).not.toContain("created_by");
  });

  it("fires on both tables, on insert and on a partner_id change only", () => {
    expect(code()).toContain("before insert or update of partner_id on public.reservation");
    expect(code()).toContain("before insert or update of partner_id on public.quotation");
    expect(code()).toContain("if tg_op = 'UPDATE' and old.partner_id is not distinct from new.partner_id then");
  });

  it("admits the conversion case for reservations ONLY, on provenance", () => {
    const c = code();
    expect(c).toContain("if tg_table_name = 'reservation'");
    expect(c).toContain("and new.quotation_id is not null");
    expect(c).toMatch(/and q\.partner_id = new\.partner_id/);
    expect(c).toMatch(/and q\.tenant_id = new\.tenant_id/);
    // the quotation side has NO escape — that is what stops the escape being laundered
    const escape = c.slice(at(c, "if tg_table_name = 'reservation'"));
    expect(escape).not.toContain("tg_table_name = 'quotation'");
  });

  it("refuses with an authored sentence and a real privilege errcode", () => {
    expect(code()).toContain("PARTNER_BINDING_NOT_VISIBLE");
    expect(code()).toContain("using errcode = 'insufficient_privilege'");
    expect(code()).toMatch(/a partner outside your offices cannot be attached to this record/);
  });

  it("is trigger-only — no client may execute the function", () => {
    expect(code()).toContain("revoke all on function private.assert_partner_binding_visible() from public, anon, authenticated;");
  });

  it("writes no data, drops no table, and is one transaction", () => {
    const c = code().toLowerCase();
    for (const forbidden of ["insert into public.", "update public.", "delete from public.", "drop table", "truncate", "alter table"]) {
      expect(`${forbidden}: ${c.includes(forbidden)}`).toBe(`${forbidden}: false`);
    }
    expect((mig0080.match(/^begin;$/gm) ?? []).length).toBe(1);
    expect((mig0080.match(/^commit;$/gm) ?? []).length).toBe(1);
  });

  it("carries a rollback block naming every object it creates", () => {
    const rb = mig0080.slice(at(mig0080, "ROLLBACK BLOCK"), at(mig0080, "begin;"));
    expect(rb).toContain("reservation_partner_binding_visible");
    expect(rb).toContain("quotation_partner_binding_visible");
    expect(rb).toContain("private.assert_partner_binding_visible()");
  });

  it("is the only migration this slice adds", () => {
    const files = readdirSync(join(process.cwd(), "supabase", "migrations")).filter((f) => f.endsWith(".sql"));
    expect(files.filter((f) => Number(f.slice(0, 4)) > 79).sort()).toEqual(["0080_partner_binding_visibility.sql"]);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   8 · NOTHING FROM PCL-01 OR PR #127 MOVED
   ────────────────────────────────────────────────────────────────────────── */
describe("PCL-02 §8 — the lockdown is intact", () => {
  it("the catalogue predicate still admits exactly admin and master", () => {
    expect(ALL_ROLES.filter(canUsePartnerCatalogue)).toEqual(["admin", "master"]);
  });

  it("this slice adds no partner picker for a locked-out role anywhere", () => {
    for (const [name, src] of [
      ["reservations/[id]/page.tsx", stripTs(detailPage)],
      ["ReservationHeader.tsx", stripTs(headerUi)],
      ["linkPartnerActions.ts", stripTs(action)],
    ] as const) {
      // every partner read in these files must be behind the link decision
      const reads = (src.match(/from\("partner"\)/g) ?? []).length;
      const guards = (src.match(/showLinkControl|canLinkPartner|linkDecision|canLinkExistingBooking/g) ?? []).length;
      expect(`${name}: reads=${reads} guarded=${guards > 0}`).toBe(`${name}: reads=${reads} guarded=true`);
    }
  });

  it("the partner catalogue routes and their guards are untouched by this slice", () => {
    const listPage = read("app", "partners", "page.tsx");
    expect(listPage).toContain("if (!canUsePartnerCatalogue(role)) return <CatalogueDenied />");
    expect(read("app", "partners", "[id]", "page.tsx")).toContain("if (!canUsePartnerCatalogue(role)) return <CatalogueDenied />");
  });

  it("PR #127's tenant-wide code retry is still wired in the create action", () => {
    const partnerActions = read("app", "partners", "actions.ts");
    expect(partnerActions).toContain("insertWithFreeCode<string>({");
    expect(partnerActions).toContain('if (outcome.kind === "typed_code_taken") return refused("INVALID_INPUT", PARTNER_CODE_TAKEN)');
  });

  it("the 0079 snapshot trigger keeps its provenance gate", () => {
    const mig0079 = readMig("0079_partner_catalogue_lockdown.sql");
    expect(stripSql(mig0079)).toContain("if new.quotation_id is null then");
    expect(stripSql(mig0079)).toMatch(/and q\.partner_id = new\.partner_id/);
  });

  it("nothing invisible was smuggled into the new files", () => {
    for (const [name, src] of [["linkPartner.ts", mod], ["linkPartnerActions.ts", action], ["0080", mig0080]] as const) {
      const offenders = [...src].filter((ch) =>
        /[\p{Cf}\p{Cc}\p{Co}\p{Cs}]/u.test(ch) && ch !== "\n" && ch !== "\r" && ch !== "\t");
      expect(`${name}: ${offenders.map((c) => c.codePointAt(0)?.toString(16)).join(",")}`).toBe(`${name}: `);
    }
  });

  it("the decision module stays pure", () => {
    const code = stripTs(mod);
    for (const banned of ["import ", "require(", "react", "window", "document.", "supabase", "process."]) {
      expect(`${banned}: ${code.toLowerCase().includes(banned.toLowerCase())}`).toBe(`${banned}: false`);
    }
  });
});
