// PFR-FD1 — THE DIRECT DRAFT'S FINALIZE PATH, PINNED AT SOURCE.
//
// THE LAST RAW PATH ON THIS BAR, and the one PR #143 and PR #144 each named as the debt they were
// deliberately leaving. `finalizeDirectReservation` reported ALL of its decisions by throwing:
// eleven authored sentences plus two bare `error.message`s (from the pre-read and from the
// update). In a production build a sentence THROWN from a server action is replaced by Next with
// its generic page text plus a `digest`, so an operator whose draft was missing a partner did not
// read "A partner or company name is required — set it before finalizing." They read the digest.
//
// THE AUTHORED ONES WERE THE WORSE HALF, not the better half. A raw `error.message` losing its
// text costs nothing an operator wanted; a sentence written to tell them exactly what to fix,
// destroyed on every production build, is work thrown away.
//
// AND CHANGING THE ACTION WITHOUT THIS HANDLER WOULD HAVE BEEN A SILENT SUCCESS. Every refusal
// would have resolved normally, the catch would never have fired, and the bar would have refreshed
// as though a draft with no dates had just become a live reservation. Same trap PR #143 hit with
// `cancelDraft` and PR #144 with `discard`.
//
// Behaviour is EXECUTED in lib/reservation/finalizeDraftOutcome.test.ts. This file pins the two
// files no test can import — a "use server" module and a "use client" component.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
const RAW = (p: string) => readFileSync(join(SRC, p), "utf8");
/** Comments are prose about the code, never the code. Every header in this slice necessarily
 *  writes down the very shapes it forbids. */
const code = (s: string) =>
  s.split(/\r?\n/).filter((l) => !l.trim().startsWith("//")).join("\n")
    .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");

const ACT = () => code(RAW("app/reservations/directActions.ts"));
const BAR = () => code(RAW("app/reservations/[id]/DirectDraftBar.tsx"));
const MOD = () => code(RAW("lib/reservation/finalizeDraftOutcome.ts"));

/** One function's body, entered past its PARAMETER LIST so an inline object type in the parameters
 *  cannot be mistaken for the body, and closed by brace matching so an assertion about THIS
 *  function cannot be satisfied by the next one — the scope failure the PR #143 revisor caught. */
const body = (src: string, signature: string): string => {
  const at = src.indexOf(signature);
  expect(at, `signature present: ${signature}`).toBeGreaterThan(-1);
  let i = src.indexOf("(", at);
  let paren = 0;
  for (; i < src.length; i++) {
    if (src[i] === "(") paren++;
    else if (src[i] === ")") { paren--; if (paren === 0) { i++; break; } }
  }
  const open = src.indexOf("{", i);
  expect(open, `body brace found for ${signature}`).toBeGreaterThan(-1);
  let depth = 0;
  for (let k = open; k < src.length; k++) {
    if (src[k] === "{") depth++;
    else if (src[k] === "}") { depth--; if (depth === 0) return src.slice(open, k + 1); }
  }
  throw new Error(`unbalanced braces after ${signature}`);
};

const finalizeAction = () => body(ACT(), "export async function finalizeDirectReservation(");
const createAction = () => body(ACT(), "export async function createDirectReservation(");
const discardAction = () => body(ACT(), "export async function discardDirectDraft(");
const finalizeHandler = () => body(BAR(), "async function finalize(");
const discardHandler = () => body(BAR(), "async function discard(");
const cancelHandler = () => body(BAR(), "async function cancelDraft(");

describe("§0 the scans are not vacuous", () => {
  it("every file loads and every extracted region really is the function it claims", () => {
    expect(RAW("app/reservations/directActions.ts")).toMatch(/^\s*["']use server["']/);
    expect(RAW("app/reservations/[id]/DirectDraftBar.tsx")).toMatch(/^\s*["']use client["']/);
    expect(RAW("lib/reservation/finalizeDraftOutcome.ts"), "the module is pure — no directive")
      .not.toMatch(/^\s*["']use (server|client)["']/);
    expect(finalizeAction()).toContain('.update({ status: "option"');
    expect(finalizeHandler()).toContain("window.confirm");
    expect(code(finalizeAction()), "comment stripping really ran").not.toContain("PFR-FD1");
  });

  it("the three action bodies and the three handler bodies are pairwise disjoint", () => {
    for (const [src, parts] of [
      [ACT(), [finalizeAction(), createAction(), discardAction()]],
      [BAR(), [finalizeHandler(), discardHandler(), cancelHandler()]],
    ] as const) {
      const spans = parts.map((b) => [src.indexOf(b), src.indexOf(b) + b.length] as const);
      for (const [a] of spans) expect(a, "each region was found").toBeGreaterThan(-1);
      for (let i = 0; i < spans.length; i++)
        for (let j = i + 1; j < spans.length; j++)
          expect(spans[i][1] <= spans[j][0] || spans[j][1] <= spans[i][0],
            `regions ${i} and ${j} must not overlap`).toBe(true);
    }
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   1 · THE INVENTORY — every mutation the DRAFT BAR can trigger, classified
   ────────────────────────────────────────────────────────────────────────── */

/** `answers` = returns an outcome over a discriminated union that survives a production build.
 *  After this slice there is no `throws` row left on this bar. */
type BarMutation = { handler: string; action: string; transport: "answers" | "throws"; slice: string };
const BAR_MUTATIONS: readonly BarMutation[] = [
  { handler: "finalize", action: "finalizeDirectReservation", transport: "answers", slice: "PFR-FD1 — this one" },
  { handler: "discard", action: "discardDirectDraft", transport: "answers", slice: "PFR-DD1 / PR #144" },
  { handler: "cancelDraft", action: "setReservationStatus", transport: "answers", slice: "PFR-RS1 / PR #143" },
];

describe("§1 the inventory is complete and honest", () => {
  it("the bar triggers exactly these three writes, and every one of them ANSWERS", () => {
    const b = BAR();
    for (const m of BAR_MUTATIONS) expect(b, `${m.handler} calls ${m.action}`).toContain(m.action);
    expect(BAR_MUTATIONS.filter((m) => m.transport !== "answers"), "no raw path is left on this bar")
      .toHaveLength(0);
    const imported = [...b.matchAll(/import\s*\{([^}]*)\}\s*from\s*"(\.\.\/directActions|\.\.\/\.\.\/quote\/actions)"/g)]
      .flatMap((m) => m[1].split(",").map((s) => s.trim()).filter(Boolean));
    expect(imported.sort()).toEqual(["discardDirectDraft", "finalizeDirectReservation", "setReservationStatus"]);
  });

  it("NO raw-message debt is claimed fixed outside this slice", () => {
    // PFR-TPL1 INVERTED, with the reason named. This pin asserted POSITIVELY that `deleteTemplate`
    // was still throwing, precisely so that fixing it later would break the pin instead of leaving
    // a stale claim behind. That is what happened — the PFR-TPL1 slice converted it — so the pin
    // is inverted rather than deleted, and it still says what this file is entitled to say: the
    // Templates screen was not fixed HERE.
    const del = body(code(RAW("app/quote/actions.ts")), "export async function deleteTemplate(");
    expect(del, "deleteTemplate answers now, since PFR-TPL1").not.toContain("throw new Error");
    expect(del, "…over its OWN union").toContain("templateDeleteRefused(");
    expect(del, "…and never over one of the reservation unions").not.toMatch(/return (quotation|discard|reservation)/);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   2 · THE ACTION ANSWERS — no throw, no echoed driver text, same validation
   ────────────────────────────────────────────────────────────────────────── */
describe("§2 finalizeDirectReservation", () => {
  it("has NO throw left in it — every exit is a returned outcome", () => {
    const f = finalizeAction();
    expect(f, "the whole defect in one word").not.toContain("throw");
    expect(f, "and it never constructs an Error either").not.toMatch(/new Error\(/);
    expect(RAW("app/reservations/directActions.ts"), "its return type says so")
      .toContain("finalizeDirectReservation(reservationId: string): Promise<FinalizeDraftOutcome>");
    expect((f.match(/return reservationRefused\(/g) ?? []).length,
      "one refusal per validation the ticket enumerated").toBeGreaterThanOrEqual(11);
    // A bare `toContain("return reservationSaved();")` is NOT enough here, and a mutant proved it:
    // replacing the success at the END of the body with an `unconfirmed` survived, because the
    // idempotent early return higher up still contains the same string. Same failure family the
    // PR #143 revisor caught — an assertion satisfied by code other than the code it is about.
    expect((f.match(/return reservationSaved\(\);/g) ?? []).length,
      "exactly two: the idempotent shortcut, and the committed write").toBe(2);
    expect(f, "…and the committed write's success is the LAST thing the body does")
      .toMatch(/safeRevalidate\([^\n]*\);\s*return reservationSaved\(\);\s*\}$/);
  });

  it("never echoes the database's own words", () => {
    const f = finalizeAction();
    expect(f, "the pre-read's sentence is classified, not forwarded").not.toContain("error.message");
    expect(f).not.toContain("e2.message");
    expect(f, "the ONE unprovable branch defers to the pure rule").toContain("if (e2) return finalizeWriteFailure(e2);");
  });

  it("maps EVERY refusal the ticket enumerated, each to its own sentence", () => {
    const f = finalizeAction();
    const REQUIRED: ReadonlyArray<readonly [string, string]> = [
      ["not signed in / no profile / no office", "if (!ctx) return reservationRefused(FINALIZE_NOT_PERMITTED);"],
      ["finance read-only", 'if (role === "finance") return reservationRefused(FINALIZE_FINANCE_READ_ONLY);'],
      ["read failed", "if (error || !r) return reservationRefused(FINALIZE_READ_FAILED);"],
      ["not a direct draft", "if (!isDirectReservation(r)) return reservationRefused(FINALIZE_NOT_DIRECT);"],
      ["already cancelled", 'if (r.status === "cancelled") return reservationRefused(FINALIZE_ALREADY_CANCELLED);'],
      ["missing partner/company name", "return reservationRefused(FINALIZE_PARTNER_REQUIRED);"],
      ["partner not found/not visible", "if (!partner) return reservationRefused(FINALIZE_PARTNER_NOT_VISIBLE);"],
      ["missing start/end dates", "return reservationRefused(FINALIZE_DATES_REQUIRED);"],
      ["end date before start", "if (e < s) return reservationRefused(FINALIZE_DATES_ORDER);"],
      ["pax below 1", "return reservationRefused(FINALIZE_PAX_REQUIRED);"],
      ["invalid sale currency", 'if (sc !== "USD" && sc !== "EUR") return reservationRefused(FINALIZE_SALE_CURRENCY);'],
      ["not found / not permitted", "if (!upd?.length) return reservationRefused(FINALIZE_NOT_FOUND);"],
    ];
    expect(REQUIRED).toHaveLength(12);
    for (const [what, line] of REQUIRED) expect(f, `${what} is still mapped`).toContain(line);
  });

  it("THE VALIDATION ITSELF is untouched — same conditions, same order, same guard", () => {
    const f = finalizeAction();
    expect(f).toContain('if (!r.partner_id && !String(r.partner_name ?? "").trim())');
    expect(f).toContain("if (!ISO_DATE.test(s) || !ISO_DATE.test(e))");
    expect(f).toContain("if (!Number.isFinite(pax) || pax < 1)");
    expect(f).toContain("if (r.partner_id && canLinkPartner(role)) {");
    expect(f, "the optimistic guard that stops a discard racing a finalize")
      .toContain('.eq("id", reservationId).eq("status", "draft")');
    expect(f, "already-finalized is still idempotent, and still refreshes")
      .toContain('if (r.status !== "draft") return reservationSaved();');
    // order: identity → read → shape → status → partner → dates → pax → currency → write
    const order = ["FINALIZE_NOT_PERMITTED", "FINALIZE_FINANCE_READ_ONLY", "FINALIZE_READ_FAILED",
      "FINALIZE_NOT_DIRECT", "FINALIZE_ALREADY_CANCELLED", "FINALIZE_PARTNER_REQUIRED",
      "FINALIZE_PARTNER_NOT_VISIBLE", "FINALIZE_DATES_REQUIRED", "FINALIZE_DATES_ORDER",
      "FINALIZE_PAX_REQUIRED", "FINALIZE_SALE_CURRENCY", "FINALIZE_NOT_FOUND"];
    const at = order.map((k) => f.indexOf(k));
    for (let i = 1; i < at.length; i++)
      expect(at[i], `${order[i]} comes after ${order[i - 1]}`).toBeGreaterThan(at[i - 1]);
  });

  it("cannot throw on the way IN or on the way OUT either", () => {
    const f = finalizeAction();
    expect(f).toContain("const ctx = await safeActionContext();");
    expect(f, "actionContext must not be called bare here").not.toContain("await actionContext()");
    expect(f, "a cache hint that fails must not undo a committed finalize")
      .toContain('safeRevalidate("/reservations", `/reservations/${reservationId}`);');
    expect(f, "…and the bare form is gone from this action").not.toContain("revalidatePath(");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   3 · THE BAR READS THE ANSWER — and refreshes for exactly one of them
   ────────────────────────────────────────────────────────────────────────── */
describe("§3 the finalize handler", () => {
  it("reads the ANSWER through the pure reaction, and reads nothing else", () => {
    const h = finalizeHandler();
    expect(h).toContain("const r = finalizeDraftReaction(await finalizeDirectReservation(props.reservationId));");
    expect(h, "no error is bound at all — that is the door the digest came through")
      .not.toMatch(/catch\s*\(/);
    expect(h, "nothing reads .message off anything").not.toContain("e.message");
    expect(h, "and String(e) is gone with it").not.toContain("String(e)");
    expect(BAR(), "the reaction is imported from the pure module, not re-implemented here")
      .toContain('from "@/lib/reservation/finalizeDraftOutcome"');
  });

  it("refreshes ONLY on a real finalize — a refusal or a lost answer stays put", () => {
    const h = finalizeHandler();
    expect(h).toContain("if (r.done) { router.refresh(); return; }");
    expect((h.match(/router\.refresh/g) ?? []).length, "exactly one refresh").toBe(1);
    expect(h, "…and it does not navigate anywhere else").not.toContain("router.push");
    expect(h, "the message is set on every path that did NOT refresh")
      .toMatch(/if \(r\.done\)[\s\S]{0,80}setMsg\(r\.message\); setMsgTone\(r\.tone\);/);
    expect(h, "busy is still cleared on every path").toContain("finally { setBusy(false); }");
  });

  it("the browser's own last resort names no error, and is AMBER", () => {
    expect(finalizeHandler())
      .toContain('catch { setMsg(FINALIZE_ACTION_UNCONFIRMED); setMsgTone("warn"); }');
  });

  it("the confirmation is exactly what it was — native confirm is not part of this slice", () => {
    const h = finalizeHandler();
    expect(h).toContain("if (!window.confirm(q)) return;");
    expect(h).toContain("It becomes a normal reservation and cannot be returned to draft.");
    expect(h).toContain("This draft has no services yet. Finalize reservation ${props.code} anyway?");
    expect(h, "the past-dated money-lock warning still fires")
      .toContain("prices and costs will lock for editing right after finalizing");
    expect(h, "the operational day still comes from the server").toContain("const today = props.today;");
    expect(h, "and the double-submit guard still opens it").toContain("if (busy) return;");
    expect(BAR(), "no dialog, modal or portal was introduced").not.toMatch(/Dialog|Modal|createPortal/);
  });

  it("THE BOX still has a tone, and still has no green branch", () => {
    const b = BAR();
    expect(b).toContain('const [msgTone, setMsgTone] = useState<ScreenTone>("err");');
    expect(b, "amber for a lost answer").toContain('msgTone === "warn"');
    expect(b, "red for a decision").toContain("border-red-200 bg-red-50 text-red-700");
    expect(b, "both interrupt — the announcement was never downgraded").toContain('role="alert"');
    expect(b, "no success colour on this bar").not.toMatch(/bg-(green|emerald)-/);
    expect(b, "…because a successful finalize refreshes and a successful discard leaves")
      .not.toMatch(/msgTone === "ok"/);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   4 · NO RAW DATABASE OR FRAMEWORK TEXT CAN REACH THIS SCREEN
   ────────────────────────────────────────────────────────────────────────── */
describe("§4 nothing raw survives on the finalize path", () => {
  const BANNED = ["digest", "application error", "client-side exception", "server components",
    "omitted in production", "pgrst", "42501", "23505", "sqlstate", "row-level security",
    "permission denied"];

  it("neither the action nor the component authors any of it", () => {
    for (const [name, src] of [["directActions", ACT()], ["DirectDraftBar", BAR()]] as const) {
      const low = src.toLowerCase();
      for (const bad of BANNED) expect(low, `${name} must not author "${bad}"`).not.toContain(bad);
    }
  });

  it("the WHOLE component reads no error message on any path any more", () => {
    const b = BAR();
    expect(b, "the last `e.message` on this bar is gone").not.toMatch(/e instanceof Error \? e\.message/);
    expect([...b.matchAll(/catch\s*\(/g)], "no catch binds its error at all").toHaveLength(0);
    expect((b.match(/catch \{/g) ?? []).length, "all three handlers still HAVE a catch").toBe(3);
  });

  it("the module names those words nowhere — it has no detector to name them for", () => {
    const m = MOD();
    for (const bad of BANNED) expect(m.toLowerCase(), `the module must not carry "${bad}"`).not.toContain(bad);
    expect(m, "the answered/lost rule is imported, not restated").toContain("databaseAnswered(err?.code)");
    expect(m, "and the union is imported, not re-declared")
      .toContain('} from "./reservationWriteOutcome";');
    expect(m, "no fourth union was created").not.toMatch(/export type FinalizeDraftOutcome\s*=\s*\|/);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   5 · THE NEIGHBOURS DID NOT MOVE
   ────────────────────────────────────────────────────────────────────────── */
describe("§5 everything this slice was told to preserve", () => {
  it("PR #144's discard is exactly as PR #144 left it", () => {
    const h = discardHandler();
    expect(h).toContain("const r = discardDraftReaction(await discardDirectDraft(props.reservationId));");
    expect(h).toContain('if (r.done) { router.push("/reservations"); return; }');
    expect(h).toContain("if (r.offerCancel) setServerSaysData(true);");
    expect(h).toContain('catch {\n      setMsg(DISCARD_ACTION_UNCONFIRMED); setMsgTone("warn"); setBusy(false);');
    expect(h, "the strong confirmation naming the code is untouched")
      .toContain("Are you sure you want to permanently delete reservation ${props.code}? This cannot be undone.");
    const d = discardAction();
    expect(d).toContain('rpc("discard_direct_draft_reservation", { p_reservation_id: reservationId })');
    expect(d).toContain("return discardDraftFailure(error);");
    expect(d, "still no raw delete").not.toMatch(/\.delete\(/);
  });

  it("PR #143's cancel is exactly as PR #143 left it", () => {
    const c = cancelHandler();
    expect(c).toContain('const out = await setReservationStatus(props.reservationId, "cancelled");');
    expect(c).toContain('if (isReservationWriteOutcome(out) && out.kind !== "saved") { setMsg(out.message); setMsgTone("err"); return; }');
    expect(c).toContain('catch { setMsg(RESERVATION_ACTION_UNCONFIRMED); setMsgTone("err"); }');
    expect(c, "the terminality confirmation is untouched").toContain("cannot be reopened");
    // HONEST LIMIT, carried forward from PR #144 rather than quietly dropped: `cancelDraft` still
    // paints its `unconfirmed` red, a colour that claims a decision the server never made. PR #143's
    // ticket forbade touching this bar's tone and this ticket allows only a tiny tone correction
    // "if required" — it is not required for finalize, so it stays named debt rather than a
    // drive-by edit inside a slice that is about a different button.
    expect(c, "the cancel path's lost answer is still red — named debt")
      .not.toMatch(/setMsgTone\("warn"\)/);
  });

  it("createDirectReservation has since had its OWN slice, and did not borrow this one's", () => {
    // RESTATED BY PFR-CD1. This pin said "untouched — it still throws, and that is its own slice",
    // and it was right on both counts: create was out of PFR-FD1's scope, and it did get its own
    // slice. What this test is FOR is unchanged — the finalize vocabulary must not have leaked
    // into a neighbour — so that half is kept and the stale half is inverted.
    const c = createAction();
    expect(c, "it answers now, in its own vocabulary").toContain("return createDirectRefused(");
    expect(c, "and it must NOT have borrowed finalize's").not.toContain("reservationRefused");
    expect(c).not.toContain("FINALIZE_");
    expect(ACT(), "its contract carries the new id, not a bare string")
      .toContain("createDirectReservation(input: CreateDirectReservationInput): Promise<CreateDirectOutcome>");
  });

  it("no invoice, payment, document, email, partner, security, cost or hold semantics rode along", () => {
    const f = finalizeAction();
    for (const t of ["invoice", "payment", "guide_cash", "reservation_cost", "reservation_hold",
      "reservation_service_line", "document", "traveler", "audit_log"])
      expect(f, `the finalize action must not touch ${t}`).not.toContain(`from("${t}")`);
    expect(f, "the ONLY tables it reads are reservation and partner")
      .toMatch(/from\("reservation"\)[\s\S]*from\("partner"\)/);
    expect([...f.matchAll(/from\("([a-z_]+)"\)/g)].map((m) => m[1]).sort())
      .toEqual(["partner", "reservation", "reservation"]);
    expect(BAR(), "and the bar still triggers nothing else")
      .not.toMatch(/createInvoiceForReservation|recordPayment|sendEmail/);
  });

  it("the draft lifecycle in the database is not edited by this slice", () => {
    const m = readFileSync(
      resolve(SRC, "..", "supabase", "migrations", "0074_direct_draft_discard.sql"), "utf8");
    expect(m).toContain("check (status in ('draft','option','confirmed','in_operation','completed','cancelled','archived'))");
    expect(m).toContain("create or replace function public.discard_direct_draft_reservation(p_reservation_id uuid)");
    expect(m).toContain("revoke delete on public.reservation from public, authenticated, anon;");
  });
});
