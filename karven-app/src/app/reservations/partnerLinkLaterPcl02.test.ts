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
  LINK_BOOKING_UNAVAILABLE, LINK_INVOICE_CHECK_FAILED, LINK_WRITE_FAILED,
  linkConfirmPrompt, LINK_CONFIRM_TITLE, LINK_CONFIRM_ACTION, LINK_CONFIRM_CANCEL,
} from "../../lib/partner/linkPartner";
import { PARTNER_CATALOGUE_ROLES, canUsePartnerCatalogue } from "../../lib/partner/catalogueAccess";
import { normalizePaymentSnapshot } from "../../lib/partner/payment";

/* REC-1 — LINE ENDINGS ARE NOT PART OF WHAT THIS FILE IS TESTING.
 *
 * Every source pin below reads a PRODUCT file as raw text and searches it, and several of those
 * needles span more than one line — `from("reservation")\n    .update({`, `supabase\n    .from(
 * "partner")`. A needle written with LF cannot be found in text that arrives with CRLF, so on a
 * Windows working tree checked out with `core.autocrlf=true` this file reported seven failures
 * while CI, which checks out LF, was green. The product was never wrong; the reader was.
 *
 * The normalisation lives INSIDE the two readers rather than at each call site. There are thirteen
 * reads in this file, four of them inside individual tests, and "remember to wrap every one" is
 * the kind of rule that holds until the next person adds the fourteenth. Nothing downstream can
 * now see a `\r` at all.
 *
 * It changes no assertion. `\r\n` → `\n` is the only substitution; a pin that passed before this
 * change passes after it, and a pin that would catch a real product change still catches it —
 * §0 below proves both halves rather than asserting them.
 *
 * The repository-level half of this fix is the new root `.gitattributes` (`* text=auto eol=lf`),
 * which makes future checkouts agree with CI. This function is what makes TODAY's already-CRLF
 * working trees agree too, without rewriting a single tracked file. */
export const normalizeSource = (s: string): string => s.split(/\r?\n/).join("\n");

const read = (...p: string[]) => normalizeSource(readFileSync(join(process.cwd(), "src", ...p), "utf8"));
const readMig = (f: string) => normalizeSource(readFileSync(join(process.cwd(), "supabase", "migrations", f), "utf8"));
/** The same bytes WITHOUT the normalisation — used only by §0, to prove the normalisation is
 *  doing work rather than decorating a file that never had a `\r` in it. */
const readRaw = (...p: string[]) => readFileSync(join(process.cwd(), "src", ...p), "utf8");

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
  LINK_BOOKING_UNAVAILABLE, LINK_INVOICE_CHECK_FAILED, LINK_WRITE_FAILED,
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
   0 · REC-1 — THE READER IS LINE-ENDING BLIND, AND THAT FACT IS NOT VACUOUS
   ────────────────────────────────────────────────────────────────────────── */

/** The multi-line needles that made this file platform-dependent. Every one of them is asserted
 *  for real further down; they are listed here so §0 can prove that the normalisation is what
 *  makes them findable, rather than proving it against a needle nobody uses. */
const CRLF_SENSITIVE_NEEDLES: ReadonlyArray<readonly [string, () => string]> = [
  ['supabase\n    .from("partner")', () => action],
  ['from("reservation")\n    .update({', () => action],
];

describe("§0 REC-1 — source reads are normalised, and the normalisation earns its place", () => {
  it("normalizeSource removes every carriage return and changes nothing else", () => {
    expect(normalizeSource("a\r\nb\r\nc")).toBe("a\nb\nc");
    expect(normalizeSource("a\nb\nc"), "already-LF text is returned untouched").toBe("a\nb\nc");
    expect(normalizeSource(""), "and it is total").toBe("");
    expect(normalizeSource("no newlines at all")).toBe("no newlines at all");
    // Only the line ENDING moves. A lone \r inside a line would be a different problem and this
    // helper deliberately does not invent an opinion about it beyond dropping it as a separator.
    expect(normalizeSource("a\r\n\r\nb")).toBe("a\n\nb");
  });

  it("every file this suite reads arrives without a single carriage return", () => {
    const all: ReadonlyArray<readonly [string, string]> = [
      ["linkPartnerActions.ts", action], ["ReservationHeader.tsx", headerUi],
      ["[id]/page.tsx", detailPage], ["lib/partner/linkPartner.ts", mod],
      ["0080", mig0080], ["0060", mig0060], ["0038", mig0038],
      ["invoices/actions.ts", invoiceActions],
    ];
    for (const [name, src] of all) {
      expect(src.length, `${name} really was read`).toBeGreaterThan(200);
      expect(src.includes("\r"), `${name} carries no \\r`).toBe(false);
    }
  });

  it("NON-VACUOUS: the needles this file searches for really are CRLF-sensitive", () => {
    // The point of the whole change. Take a needle that is asserted for real below, put the source
    // back into CRLF, and show that the search FAILS on the un-normalised text and SUCCEEDS once
    // normalised. If the normalisation is ever removed, the first of these two expectations is
    // what the suite starts reporting — with this sentence attached to it.
    const toCrlf = (s: string): string => s.split("\n").join("\r\n");
    expect(CRLF_SENSITIVE_NEEDLES.length, "at least two, both used in real assertions below")
      .toBeGreaterThanOrEqual(2);
    for (const [needle, get] of CRLF_SENSITIVE_NEEDLES) {
      const lf = get();
      expect(lf.includes(needle), `the needle is genuinely present: ${needle}`).toBe(true);
      expect(needle.includes("\n"), "…and it genuinely spans lines").toBe(true);
      const crlf = toCrlf(lf);
      expect(crlf.includes(needle),
        `WITHOUT normalisation this needle is unfindable in CRLF text: ${needle}`).toBe(false);
      expect(normalizeSource(crlf).includes(needle),
        `WITH normalisation it is found again: ${needle}`).toBe(true);
      expect(normalizeSource(crlf), "and normalising CRLF returns exactly the LF text").toBe(lf);
    }
  });

  it("BOTH readers apply it — and this pin holds even on an all-LF checkout", () => {
    // Why a source pin and not only a behavioural check: the behavioural one above ("no \r
    // anywhere") is silent on a working tree that is already LF, which is exactly what CI has. So
    // on CI, deleting the normalisation would go unnoticed by everything except this. Reading this
    // file's own text is the only way to assert the reader's SHAPE rather than one machine's luck.
    //
    // It also closes the half-fix: normalising the module-scope reads but not `readMig`, or the
    // other way round, leaves four in-test reads un-normalised and would pass every other check
    // here. Both definitions are named explicitly.
    const self = normalizeSource(readRaw("app", "reservations", "partnerLinkLaterPcl02.test.ts"));
    expect(self).toContain(
      'const read = (...p: string[]) => normalizeSource(readFileSync(join(process.cwd(), "src", ...p), "utf8"));');
    expect(self).toContain(
      'const readMig = (f: string) => normalizeSource(readFileSync(join(process.cwd(), "supabase", "migrations", f), "utf8"));');
    expect(self).toContain('export const normalizeSource = (s: string): string => s.split(/\\r?\\n/).join("\\n");');
    // Every read in this file goes through one of those two, so nothing can be missed by adding a
    // fourteenth. `readRaw` is the single deliberate exception and it is used only inside §0.
    const rawUses = [...self.matchAll(/readRaw\(/g)].length;
    expect(rawUses, "readRaw is used only by §0, and only twice").toBe(2);
    const bypasses = [...self.matchAll(/=>\s*readFileSync\(join\(process\.cwd\(\)/g)].length;
    expect(bypasses, "exactly one reader goes straight to the bytes, and it is readRaw").toBe(1);
  });

  it("the raw bytes on THIS machine are whatever they are — and it no longer matters", () => {
    // Deliberately not an assertion about the working tree's line endings: that is precisely the
    // thing REC-1 stops this file from caring about. What is asserted is the equivalence — the
    // reader's output is the normalised form of the raw bytes, whichever form those bytes take.
    const raw = readRaw("app", "reservations", "linkPartnerActions.ts");
    expect(normalizeSource(raw)).toBe(action);
    expect(action.includes("\r")).toBe(false);
  });
});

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

  /* REVISOR MINOR-1 — ANTI-ENUMERATION. The behaviour was already right; nothing pinned it, so a
   * later "let's be more helpful" edit could have split the two cases apart without a red test.
   * These four make the property load-bearing. */

  it("the ONE not-available path is `!p`, and it returns LINK_PARTNER_NOT_AVAILABLE", () => {
    const c = stripTs(action);
    // `p` is the result of the caller-scoped partner read. Out-of-scope and invented both arrive
    // here as a null row, and there is exactly one branch, so they cannot diverge.
    expect(c).toContain('if (!p) return refused("NOT_PERMITTED", LINK_PARTNER_NOT_AVAILABLE);');
    // counted at the RETURN sites, not across the file — the import naturally mentions it once
    const uses = (c.match(/refused\([^)]*LINK_PARTNER_NOT_AVAILABLE\)/g) ?? []).length;
    expect(uses, "exactly one site, so there is nothing to diverge from").toBe(1);
    // and it must not be reached through a second, differently-worded branch on the same read
    const between = c.slice(at(c, 'from("partner")'), at(c, "if (p.office_id !== r.office_id)"));
    expect((between.match(/return refused\(/g) ?? []).length).toBe(1);
  });

  it("the partner read cannot distinguish absent from out-of-scope in the first place", () => {
    const c = stripTs(action);
    // `.maybeSingle()` yields null for both; `.single()` would produce a DIFFERENT error object
    // for "no rows" than for a policy miss, which is exactly the oracle this must not have.
    expect(c).toContain('.eq("id", partnerId).maybeSingle();');
    expect(c).not.toContain('.eq("id", partnerId).single();');
    // and the read's own error is never inspected — inspecting it would reintroduce the split
    expect(c).not.toMatch(/const \{ data: p, error: [a-z]+ \}/);
  });

  it("NO authored sentence anywhere says a partner does not exist", () => {
    // Asserted across EVERY sentence this slice can show, not just the one — a new message that
    // leaks existence is the regression being prevented, and it would not be added to the old one.
    const EXISTENCE_LEAKS = [
      /does not exist/i, /doesn'?t exist/i, /not found/i, /no such partner/i, /unknown partner/i,
      /invalid partner/i, /no partner with/i, /never existed/i, /wrong id/i, /bad id/i,
    ];
    for (const s of AUTHORED) {
      for (const leak of EXISTENCE_LEAKS) {
        expect(`${leak} in "${s}": ${leak.test(s)}`).toBe(`${leak} in "${s}": false`);
      }
    }
  });

  it("the not-available sentence points at SCOPE, and offers the list as the way forward", () => {
    expect(LINK_PARTNER_NOT_AVAILABLE).toMatch(/not available in your offices/i);
    expect(LINK_PARTNER_NOT_AVAILABLE).toMatch(/pick one from the list/i);
    // it must not hint at the id at all — echoing it back is its own small oracle
    expect(LINK_PARTNER_NOT_AVAILABLE).not.toMatch(/\bid\b/i);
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
   2b · THE ADDENDUM — MINOR-2 (confirm), MINOR-3 (right failure), NIT-1 (no false remedy)
   ────────────────────────────────────────────────────────────────────────── */
describe("PCL-02 addendum §2b — confirmation, correct failures, honest wording", () => {
  /* MINOR-2 — an irreversible write behind an explicit confirmation. */

  it("the confirm prompt names the partner the operator actually picked", () => {
    const p = linkConfirmPrompt("Wagon Travel Ltd");
    expect(p).toContain("Wagon Travel Ltd");
    // the point of the step is catching the wrong row in a list of similar names, so the name is
    // quoted verbatim rather than paraphrased
    expect(p).toMatch(/“Wagon Travel Ltd”/);
  });

  it("the confirm prompt states what changes downstream, and that it cannot be undone here", () => {
    const p = linkConfirmPrompt("ACME");
    expect(p).toMatch(/invoices issued from now on/i);
    expect(p).toMatch(/number and details/i);
    expect(p).toMatch(/cannot change or remove the link/i);
  });

  it("the confirm prompt stays true when the name is missing, rather than rendering an empty quote", () => {
    for (const blank of ["", "   ", null, undefined, 42, {}]) {
      const p = linkConfirmPrompt(blank);
      expect(p).not.toMatch(/““|””|to “”/);
      expect(p).toMatch(/the partner you selected/i);
      expect(p).toMatch(/that partner’s number and details/i);
      expect(p).toMatch(/cannot change or remove the link/i);
    }
  });

  it("the write is reachable ONLY from the confirm step", () => {
    const ui = stripTs(headerUi);
    // step one opens the confirm panel and writes nothing
    expect(ui).toContain("function askLinkConfirm()");
    expect(ui).toContain("setLinkConfirming(true);");
    const ask = ui.slice(at(ui, "function askLinkConfirm()"), at(ui, "async function doLinkPartner()"));
    expect(ask, "the first step must not call the action").not.toContain("linkReservationPartner");
    // the picker's Link button goes to the confirm step, never straight to the write
    expect(ui).toContain("onClick={askLinkConfirm}");
    // and the only onClick that performs the write lives in the confirm panel
    const confirmPanel = ui.slice(at(ui, "linkConfirming ? ("), at(ui, "            ) : ("));
    expect(confirmPanel).toContain("onClick={doLinkPartner}");
    expect(confirmPanel).toContain("LINK_CONFIRM_ACTION");
    expect(confirmPanel).toContain("linkConfirmPrompt(");
  });

  it("the confirm step still adds no `disabled`, and keeps the handler's double-submit guard", () => {
    expect(headerUi).not.toMatch(/disabled\s*=/);
    const handler = headerUi.slice(at(headerUi, "async function doLinkPartner()"), at(headerUi, "function save(field: HeaderField"));
    expect(handler).toContain("if (linking) return;");
    // and the confirm-step opener is guarded too, so a mid-flight click cannot reopen it
    const ask = headerUi.slice(at(headerUi, "function askLinkConfirm()"), at(headerUi, "async function doLinkPartner()"));
    expect(ask).toContain("if (linking) return;");
  });

  it("the confirm panel offers a way out that does not write", () => {
    const ui = stripTs(headerUi);
    const confirmPanel = ui.slice(at(ui, "linkConfirming ? ("), at(ui, "            ) : ("));
    expect(confirmPanel).toContain("onClick={() => setLinkConfirming(false)}");
    expect(confirmPanel).toContain("LINK_CONFIRM_CANCEL");
    expect(LINK_CONFIRM_CANCEL).toMatch(/keep the typed name/i);
    expect(LINK_CONFIRM_TITLE).toMatch(/link this partner\?/i);
    expect(LINK_CONFIRM_ACTION).toMatch(/yes, link this partner/i);
  });

  it("this slice still implements no unlink and no change-partner", () => {
    // MINOR-2 asks the copy to SAY the link cannot be changed here; that claim is only honest
    // while it is true, so the absence is asserted rather than assumed.
    for (const [name, src] of [
      ["linkPartnerActions.ts", stripTs(action)],
      ["ReservationHeader.tsx", stripTs(headerUi)],
    ] as const) {
      for (const forbidden of ["unlink", "Unlink", "changePartner", "partner_id: null"]) {
        expect(`${name}/${forbidden}: ${src.includes(forbidden)}`).toBe(`${name}/${forbidden}: false`);
      }
    }
  });

  /* MINOR-3 — each failure names the step that actually failed. */

  it("a reservation read failure does NOT blame the partner", () => {
    const c = stripTs(action);
    expect(c).toContain('if (er) return refused("READ_FAILED", LINK_BOOKING_UNAVAILABLE);');
    expect(LINK_BOOKING_UNAVAILABLE).toMatch(/could not open this booking/i);
    expect(LINK_BOOKING_UNAVAILABLE).not.toMatch(/partner/i);
  });

  it("an invoice-probe failure does NOT blame the partner, and stays fail-closed", () => {
    const c = stripTs(action);
    expect(c).toContain('if (ei) return refused("READ_FAILED", LINK_INVOICE_CHECK_FAILED);');
    expect(LINK_INVOICE_CHECK_FAILED).toMatch(/could not check whether this booking already has an invoice/i);
    expect(LINK_INVOICE_CHECK_FAILED).toMatch(/did not link the partner/i);
    expect(LINK_INVOICE_CHECK_FAILED).toMatch(/nothing was changed/i);
    // fail-closed in code, not just in prose: the refusal precedes the write
    expect(at(c, "if (ei) return refused")).toBeLessThan(at(c, 'from("reservation")\n    .update({'));
  });

  it("a write failure does NOT blame the partner either", () => {
    const c = stripTs(action);
    expect(c).toContain('if (eu) return refused("WRITE_REFUSED", LINK_WRITE_FAILED);');
    expect(LINK_WRITE_FAILED).toMatch(/could not link the partner/i);
    expect(LINK_WRITE_FAILED).toMatch(/nothing was changed/i);
  });

  it("the three failure sentences are distinct from each other and from the scope refusal", () => {
    const four = [LINK_BOOKING_UNAVAILABLE, LINK_INVOICE_CHECK_FAILED, LINK_WRITE_FAILED, LINK_PARTNER_NOT_AVAILABLE];
    expect(new Set(four).size, "a shared sentence is what MINOR-3 was about").toBe(4);
  });

  it("the 0080 trigger's own raise text can never reach the operator", () => {
    // It names offices and a record type; the action answers with its own neutral sentence.
    const c = stripTs(action);
    expect(c).not.toContain("PARTNER_BINDING_NOT_VISIBLE");
    // `upfront.message` / `decision.message` are the module's OWN authored sentences, so a blanket
    // ".message" ban would forbid the right thing. What must never be read is a DRIVER error's
    // message — the three error bindings in this file.
    for (const driverErr of ["er.message", "ei.message", "eu.message", "error.message"]) {
      expect(`${driverErr}: ${c.includes(driverErr)}`).toBe(`${driverErr}: false`);
    }
    expect(c).not.toMatch(/new Error\(\s*e[a-z]*\./);
    for (const s of AUTHORED) expect(s).not.toContain("PARTNER_BINDING_NOT_VISIBLE");
  });

  /* NIT-1 — no sentence offers a remedy the product cannot perform. */

  it("the already-linked refusal no longer sends the reader to someone who also cannot help", () => {
    expect(LINK_ALREADY_LINKED).not.toMatch(/ask your admin/i);
    expect(LINK_ALREADY_LINKED).toMatch(/cannot yet change or remove that link/i);
  });

  it("no sentence promises an unlink or a partner change", () => {
    const FALSE_REMEDIES = [
      /ask (?:your )?admin to (?:change|unlink|relink)/i,
      /can be (?:changed|unlinked|relinked)/i,
      /(?:change|unlink) it later/i,
      /an admin can (?:change|unlink|remove)/i,
    ];
    for (const s of AUTHORED.concat([linkConfirmPrompt("ACME")])) {
      for (const bad of FALSE_REMEDIES) {
        expect(`${bad} in "${s}": ${bad.test(s)}`).toBe(`${bad} in "${s}": false`);
      }
    }
    // LINK_NOT_PERMITTED may still name Admin/Master: for THAT refusal they really can act.
    expect(LINK_NOT_PERMITTED).toMatch(/ask your admin or office master/i);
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
    // Was the bare "nothing above 0079 but 0080". SEC-01 legitimately took 0081, so this becomes
    // a REGISTER in the same style as the other slice guards: every file above 0079 is named with
    // its owning slice. A SECOND migration from PCL-02 would still be unnamed here and still fail,
    // which is the entire claim this test makes.
    expect(files.filter((f) => Number(f.slice(0, 4)) > 79).sort()).toEqual([
      "0080_partner_binding_visibility.sql", // PCL-02 — this slice's one and only migration.
      "0081_itinerary_readview_anon_revoke.sql", // SEC-01 — anon EXECUTE revoke. NOT PCL-02.
      "0082_old_write_rpcs_anon_revoke.sql", // SEC-02 — anon revoke, four write RPCs. NOT PCL-02.
      "0083_hotel_catalogue_role_write.sql", // HOTEL-RLS-01 — hotel catalogue write RLS. NOT PCL-02.
      "0084_hotel_catalogue_audit.sql", // HOTEL-AUDIT-01 — hotel catalogue audit trail. NOT PCL-02.
    ]);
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
