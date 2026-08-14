// PFR-DD1 — THE DIRECT DRAFT'S DISCARD PATH, PINNED AT SOURCE.
//
// THE LIVE REPRO (production smoke on f6d6674, reservation R-260810-73AB, two tabs):
//   1. tab B presses "Discard draft", confirms, the draft is really deleted;
//   2. stale tab A presses "Discard draft" again;
//   3. Server Action HTTP 500, and a red box containing Next's own production text —
//      "An error occurred in the Server Components render… A digest property is included…".
// The bar never claimed a false success; what it printed was framework debugging text.
//
// THE CAUSE, in one line: `discardDirectDraft` ended `if (error) throw new Error(error.message)`,
// and in a PRODUCTION build a sentence THROWN from a server action is replaced by Next with its
// generic page text plus a `digest`. The 0074 RPC behaved perfectly — it raised
// `Not found or not permitted.` and deleted nothing. Only the transport was wrong. This is the
// same defect PR #137..#143 fixed elsewhere, on the last button that still had it.
//
// THE SECOND, HIDDEN DEFECT this slice had to fix to avoid causing one. The bar decided whether to
// offer the "Cancel draft" exit by sniffing the thrown text for the substring "Cancel it instead".
// Making the action ANSWER removes that text from the wire, so the sniff would have gone quiet and
// the guard's refusal would have become a dead end — the operator told they cannot discard, with
// no alternative on screen. The hint travels on the outcome now (`offerCancel`).
//
// Behaviour is EXECUTED in lib/reservation/discardDraftOutcome.test.ts. This file pins the two
// files no test can import — a "use server" module and a "use client" component.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
const RAW = (p: string) => readFileSync(join(SRC, p), "utf8");
/** Comments are prose about the code, never the code. Every header in this slice necessarily
 *  writes down the very shapes it forbids, so a pin that matched its own comment would pass
 *  while the defect was still there. */
const code = (s: string) =>
  s.split(/\r?\n/).filter((l) => !l.trim().startsWith("//")).join("\n")
    .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");

const ACT = () => code(RAW("app/reservations/directActions.ts"));
const BAR = () => code(RAW("app/reservations/[id]/DirectDraftBar.tsx"));
const MOD = () => code(RAW("lib/reservation/discardDraftOutcome.ts"));
const SAFE = () => code(RAW("lib/server/actionSafety.ts"));

/** One function's body, entered past its PARAMETER LIST so an inline object type in the parameters
 *  cannot be mistaken for the body (the trap PFR-AH4's first version fell into), and closed by
 *  brace matching so an assertion about THIS function cannot be satisfied by the next one — the
 *  scope failure the PR #143 revisor caught in a file-wide pin. */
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

const discardAction = () => body(ACT(), "export async function discardDirectDraft(");
const discardHandler = () => body(BAR(), "async function discard(");
const finalizeHandler = () => body(BAR(), "async function finalize(");
const cancelHandler = () => body(BAR(), "async function cancelDraft(");

describe("§0 the scans are not vacuous", () => {
  it("every file loads and every extracted region really is the function it claims", () => {
    expect(RAW("app/reservations/directActions.ts")).toMatch(/^\s*["']use server["']/);
    expect(RAW("app/reservations/[id]/DirectDraftBar.tsx")).toMatch(/^\s*["']use client["']/);
    expect(RAW("lib/reservation/discardDraftOutcome.ts"), "the module is pure — no directive")
      .not.toMatch(/^\s*["']use (server|client)["']/);
    expect(discardAction()).toContain('rpc("discard_direct_draft_reservation"');
    expect(discardHandler()).toContain("window.confirm");
    expect(finalizeHandler()).toContain("finalizeDirectReservation");
    expect(cancelHandler()).toContain("setReservationStatus");
    expect(code(discardAction()), "comment stripping really ran").not.toContain("PFR-DD1");
  });

  it("the four extracted regions are disjoint — no pin can be satisfied by a neighbour", () => {
    const bar = BAR();
    const spans = [discardHandler(), finalizeHandler(), cancelHandler()]
      .map((b) => [bar.indexOf(b), bar.indexOf(b) + b.length] as const);
    for (const [a] of spans) expect(a, "each handler was found exactly once").toBeGreaterThan(-1);
    for (let i = 0; i < spans.length; i++)
      for (let j = i + 1; j < spans.length; j++)
        expect(spans[i][1] <= spans[j][0] || spans[j][1] <= spans[i][0],
          `handlers ${i} and ${j} must not overlap`).toBe(true);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   1 · THE INVENTORY — every mutation the DRAFT BAR can trigger, classified
   ────────────────────────────────────────────────────────────────────────── */

/** `answers` = returns an outcome over a discriminated union that survives a production build.
 *  `throws` = still reports by throwing, and therefore still degrades to the framework digest in
 *  production.
 *
 *  When PFR-DD1 wrote this table, the `finalize` row said `throws` and the comment here said
 *  "exactly one row may say `throws`, and it is named, dated and out of scope". PFR-FD1 took that
 *  row. The column stays — it is what makes a future raw path visible the moment somebody adds
 *  one — but no row uses `throws` any more, and the pin below asserts that rather than implying
 *  it. */
type BarMutation = { handler: string; action: string; transport: "answers" | "throws"; slice: string };
const BAR_MUTATIONS: readonly BarMutation[] = [
  { handler: "discard", action: "discardDirectDraft", transport: "answers", slice: "PFR-DD1 / PR #144" },
  { handler: "cancelDraft", action: "setReservationStatus", transport: "answers", slice: "PFR-RS1 / PR #143" },
  { handler: "finalize", action: "finalizeDirectReservation", transport: "answers", slice: "PFR-FD1" },
];

describe("§1 the inventory is complete and honest", () => {
  it("the bar triggers exactly these three writes, and nothing else", () => {
    const b = BAR();
    for (const m of BAR_MUTATIONS) expect(b, `${m.handler} calls ${m.action}`).toContain(m.action);
    // Any OTHER server action reaching this component would be an unclassified path.
    const imported = [...b.matchAll(/import\s*\{([^}]*)\}\s*from\s*"(\.\.\/directActions|\.\.\/\.\.\/quote\/actions)"/g)]
      .flatMap((m) => m[1].split(",").map((s) => s.trim()).filter(Boolean));
    expect(imported.sort()).toEqual(["discardDirectDraft", "finalizeDirectReservation", "setReservationStatus"]);
  });

  it("the path this file named as unfixed HAS since been fixed — and the pin says so", () => {
    // RESTATED BY PFR-FD1, not deleted. This pin was written to say "finalize still prints whatever
    // it caught — known, unfixed, out of scope", and it was right and useful: it was written as a
    // POSITIVE assertion precisely so that fixing finalize later would break it rather than leave a
    // stale claim standing. It broke, exactly as intended, and this is the inversion.
    //
    // `finalizeDirectReservation` now returns over the same saved/refused/unconfirmed union, and
    // `BAR_MUTATIONS` above records it. Nothing on this bar throws any more.
    expect(BAR_MUTATIONS.filter((m) => m.transport === "throws"), "the row this pin used to name")
      .toHaveLength(0);
    expect(finalizeHandler(), "finalize no longer prints what it caught")
      .not.toMatch(/setMsg\(e instanceof Error \? e\.message/);
    expect(body(ACT(), "export async function finalizeDirectReservation("), "…because the action answers")
      .not.toContain("throw new Error");
    expect(finalizeHandler(), "it reads a typed answer instead")
      .toContain("finalizeDraftReaction(await finalizeDirectReservation(props.reservationId))");
  });

  it("and the OTHER same-class debts named by earlier slices are still named", () => {
    // PFR-TPL1 INVERTED, with the reason named. PR #142 named two debts; PR #143 took one, and
    // this pin recorded that the other — `deleteTemplate` on the Templates screen — was still
    // throwing. It was written to fail the moment somebody fixed it, and the PFR-TPL1 slice did.
    // Inverted rather than deleted, because "PFR-DD1 did not touch it" is still the claim this
    // file is entitled to make; what changed is who eventually did.
    const del = body(code(RAW("app/quote/actions.ts")), "export async function deleteTemplate(");
    expect(del, "deleteTemplate answers now, since PFR-TPL1")
      .not.toContain("throw new Error");
    expect(del, "…over its OWN union, not the discard one this slice owns")
      .toContain("templateDeleteRefused(");
    expect(del, "…and it never returns a discard outcome").not.toMatch(/return (quotation|discard)/);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   2 · THE ACTION ANSWERS — it cannot throw, and it never forwards what the database said
   ────────────────────────────────────────────────────────────────────────── */
describe("§2 discardDirectDraft", () => {
  it("has NO throw left in it — every exit is a returned outcome", () => {
    const d = discardAction();
    expect(d, "the whole defect in one line").not.toContain("throw");
    expect((d.match(/return /g) ?? []).length, "every path returns").toBeGreaterThanOrEqual(4);
    expect(d).toContain("return discardDiscarded();");
    expect(d).toContain("return discardDraftFailure(error);");
    expect(d).toContain("return discardRefused(DISCARD_NOT_PERMITTED, false);");
    expect(d).toContain("return discardRefused(DISCARD_FINANCE_READ_ONLY, false);");
    expect(RAW("app/reservations/directActions.ts"), "and its return type says so")
      .toContain("discardDirectDraft(reservationId: string): Promise<DiscardDraftOutcome>");
  });

  it("never echoes the database's own words, and never reads a message itself", () => {
    const d = discardAction();
    expect(d, "the driver's sentence is classified, not forwarded").not.toContain("error.message");
    expect(d).not.toMatch(/new Error\(/);
    // The classification lives in the pure module, where it is executed rather than read.
    expect(d).toContain("discardDraftFailure(error)");
  });

  it("cannot throw on the way IN or on the way OUT either", () => {
    const d = discardAction();
    expect(d, "a signed-out session refuses deterministically instead of throwing")
      .toContain("const ctx = await safeActionContext();");
    expect(d).toContain("if (!ctx) return discardRefused(DISCARD_NOT_PERMITTED, false);");
    expect(d, "actionContext must not be called bare here").not.toContain("await actionContext()");
    expect(d, "a cache hint that fails must not undo a committed delete").toContain('safeRevalidate("/reservations")');
    expect(d, "…and the bare form is gone from this action").not.toContain("revalidatePath(");
    // The SIGNATURES are not the guarantee — the swallowing is. A first version of this pin
    // asserted only that the two functions exist, and a mutant that deleted the `try`/`catch` out
    // of `safeActionContext` survived it: the wrapper still had its name, still had its type, and
    // threw exactly as `actionContext` does. Neither module can be imported by a node-environment
    // test (they reach `next/headers` and `next/cache`), so the bodies are pinned here instead.
    expect(SAFE(), "export async function safeActionContext(").toContain("export async function safeActionContext(");
    expect(SAFE(), "safeActionContext must SWALLOW — that is the whole of its job")
      .toMatch(/try \{\s*return await actionContext\(\);\s*\} catch \{\s*return null;\s*\}/);
    expect(SAFE()).toContain("export function safeRevalidate(");
    expect(SAFE(), "…and safeRevalidate must swallow PER PATH, so one bad path cannot skip the rest")
      .toMatch(/for \(const p of paths\) \{\s*try \{\s*revalidatePath\(p\);\s*\} catch \{[\s\S]{0,40}\}\s*\}/);
  });

  it("the RPC is still the ONLY delete path, and the guard order is untouched", () => {
    const d = discardAction();
    expect(d).toContain('rpc("discard_direct_draft_reservation", { p_reservation_id: reservationId })');
    expect(d, "no raw delete appeared").not.toMatch(/\.delete\(/);
    expect(d, "the pre-read is still only for revalidation").toContain('select("partner_id")');
    expect(d, "and the app-side finance block still runs before the RPC")
      .toMatch(/role === "finance"[\s\S]*rpc\("discard_direct_draft_reservation"/);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   3 · THE BAR READS THE ANSWER — and leaves the page for exactly one of them
   ────────────────────────────────────────────────────────────────────────── */
describe("§3 the discard handler", () => {
  it("reads the ANSWER through the pure reaction, and reads nothing else", () => {
    const h = discardHandler();
    expect(h).toContain("const r = discardDraftReaction(await discardDirectDraft(props.reservationId));");
    expect(h, "no error is bound at all — that is the door the digest came through")
      .not.toMatch(/catch\s*\(/);
    expect(h, "and nothing reads .message off anything").not.toContain("e.message");
    expect(h).not.toContain("String(e)");
    expect(BAR(), "the reaction is imported from the pure module, not re-implemented here")
      .toContain('from "@/lib/reservation/discardDraftOutcome"');
  });

  it("navigates ONLY on a real deletion — a refusal or a lost answer stays put", () => {
    const h = discardHandler();
    expect(h).toContain('if (r.done) { router.push("/reservations"); return; }');
    expect((h.match(/router\.push/g) ?? []).length, "exactly one navigation").toBe(1);
    expect(h, "the message is set on every path that did NOT navigate")
      .toMatch(/if \(r\.done\)[\s\S]{0,120}setMsg\(r\.message\); setMsgTone\(r\.tone\);/);
    expect(h, "the browser's own last resort names no error either")
      .toContain('setMsg(DISCARD_ACTION_UNCONFIRMED); setMsgTone("warn");');
  });

  it("the Cancel exit travels on the outcome — the substring sniff is GONE", () => {
    const h = discardHandler();
    expect(h).toContain("if (r.offerCancel) setServerSaysData(true);");
    expect(h, "the coupling to prose the server no longer sends")
      .not.toContain('includes("Cancel it instead")');
    expect(BAR(), "…and nowhere else in the component either").not.toContain('m.includes("Cancel it instead")');
    expect(BAR(), "the swap itself is unchanged").toContain("props.hasData || serverSaysData");
  });

  it("the native confirmation is exactly what it was — this is not a UI slice", () => {
    expect(discardHandler()).toContain(
      "if (!window.confirm(`Are you sure you want to permanently delete reservation ${props.code}? This cannot be undone.`)) return;");
    expect(discardHandler(), "and the double-submit guard still opens it").toContain("if (busy) return;");
    expect(BAR(), "no dialog, modal or portal was introduced").not.toMatch(/Dialog|Modal|createPortal/);
  });

  it("THE BOX HAS A TONE, and no branch of it is green", () => {
    const b = BAR();
    expect(b).toContain('const [msgTone, setMsgTone] = useState<ScreenTone>("err");');
    expect(b).toContain('import { type ScreenTone } from "@/lib/ui/saveOutcome";');
    expect(b, "amber only for a lost answer").toContain('msgTone === "warn"');
    expect(b, "red is still red for a decision").toContain("border-red-200 bg-red-50 text-red-700");
    expect(b, "both interrupt — the announcement was never downgraded").toContain('role="alert"');
    expect(b, "there is no success colour on this bar at all").not.toMatch(/bg-(green|emerald)-/);
    expect(b, "…because a successful discard leaves the page").not.toMatch(/msgTone === "ok"/);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   4 · NO RAW DATABASE OR FRAMEWORK TEXT CAN REACH THIS SCREEN
   ────────────────────────────────────────────────────────────────────────── */
describe("§4 nothing raw survives on the discard path", () => {
  const BANNED = ["digest", "application error", "client-side exception", "server components",
    "omitted in production", "pgrst", "42501", "23505", "sqlstate", "row-level security",
    "permission denied"];

  it("neither the action nor the component authors any of it", () => {
    for (const [name, src] of [["directActions", ACT()], ["DirectDraftBar", BAR()]] as const) {
      const low = src.toLowerCase();
      for (const bad of BANNED) expect(low, `${name} must not author "${bad}"`).not.toContain(bad);
    }
  });

  it("…and the module names those words ONLY as things to detect, never as things to print", () => {
    const m = MOD();
    // It must contain the six sentences 0074 raises — matching them is its whole job. What it must
    // never do is put one in front of an operator, which is asserted by EXECUTING every sentence
    // in lib/reservation/discardDraftOutcome.test.ts §5.
    expect(m).toContain('raised: "Not found or not permitted."');
    expect(m, "matched by exact equality, never by substring").toContain("RAISED.find((r) => r.raised === raised)");
    expect(m, "and the answer is always one of THIS file's constants")
      .toMatch(/return discardRefused\(known\.text, known\.offerCancel\);/);
    expect(m, "the driver's own string is never returned").not.toMatch(/discardRefused\(raised/);
    expect(m, "the answered/lost rule is imported, not restated").toContain("databaseAnswered(err?.code)");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   5 · NOTHING ELSE MOVED
   ────────────────────────────────────────────────────────────────────────── */
describe("§5 everything this slice was told to preserve", () => {
  it("finalize keeps the parts PFR-DD1 protected, and lost only its transport", () => {
    // RESTATED BY PFR-FD1. This pin read "finalize is byte-for-byte the behaviour it had, minus
    // nothing", and it was true of PFR-DD1: that slice touched finalize only to write the tone it
    // already rendered in. PFR-FD1 changed the TRANSPORT — the action answers, so the handler reads
    // the answer — and nothing else. What this pin protected is therefore split in two: the parts
    // that must not have moved (still asserted, unchanged), and the one part that had to
    // (asserted in its new form, so the change is visible rather than merely absent).
    const f = finalizeHandler();
    expect(f, "the past-dated money-lock warning still fires")
      .toContain("prices and costs will lock for editing right after finalizing");
    expect(f, "and the empty-draft confirmation is unchanged").toContain("This draft has no services yet.");
    expect(f, "the operational day still comes from the server prop").toContain("const today = props.today;");
    expect(f, "it still refreshes on success…").toContain("router.refresh();");
    expect(f, "…but only when the answer says so").toContain("if (r.done) { router.refresh(); return; }");
    expect(f, "and busy is still cleared on every path").toContain("finally { setBusy(false); }");
  });

  it("the cancel path is no longer the untoned one — PFR-DD2 paid the debt this pin named", () => {
    const c = cancelHandler();
    // PFR-DD2 INVERTED. The honest limit recorded here was: "`cancelDraft` renders its
    // `unconfirmed` in red — a colour that claims a decision the server never made. This slice
    // fixes the tone only on the path it owns and names the rest." It was written as
    // `not.toMatch(/setMsgTone\("warn"\)/)` precisely so that paying the debt would break it, and
    // the PFR-DD2 slice did. The pin is inverted rather than deleted: what it protected — that
    // PFR-DD1 did not quietly widen into a neighbour's handler — is still asserted below.
    expect(c, "the lost answer is amber now").toMatch(/setMsgTone\("warn"\)/);
    expect(c, "and it still refreshes only on a real success").toContain("if (r.done) { router.refresh(); return; }");
    expect(c, "cancel still calls the status action, not this slice's RPC")
      .toContain('setReservationStatus(props.reservationId, "cancelled")');
    expect(c, "and it never borrowed the DISCARD vocabulary this file owns").not.toContain("DISCARD_");
    expect(c).not.toContain("discardDraftReaction");
  });

  it("the OTHER actions in directActions.ts never grew a DISCARD outcome", () => {
    // RESTATED BY PFR-FD1. This pin looped over create AND finalize asserting that both still threw
    // and still revalidated the bare way. That was the right claim for PFR-DD1 — the point was that
    // the discard slice had not leaked into its neighbours — but half of it has since been overtaken
    // by PFR-FD1, which converted finalize on purpose. What was ALWAYS the load-bearing half is
    // kept and still applies to both: neither of them may quietly start speaking the DISCARD
    // vocabulary, because that would mean this slice's module had spread beyond its one button.
    const a = ACT();
    for (const sig of ["export async function createDirectReservation(",
      "export async function finalizeDirectReservation("]) {
      const f = body(a, sig);
      expect(f, `${sig} must not have grown a discard outcome`).not.toContain("discardRefused");
      expect(f, `${sig} must not reach the discard RPC`).not.toContain("discard_direct_draft_reservation");
      expect(f, `${sig} must not delete anything`).not.toMatch(/\.delete\(/);
    }
    // RESTATED AGAIN BY PFR-CD1. This line read "create is untouched by BOTH slices — it still
    // throws"; PFR-CD1 is the third slice and it took create. What this pin is FOR survives above:
    // neither neighbour may start speaking the discard vocabulary. The create-specific half now
    // records the truth instead of a stale claim.
    expect(body(a, "export async function createDirectReservation("),
      "create answers now — PFR-CD1, deliberately").not.toContain("throw new Error");
    expect(a, "createDirectReservation returns a typed outcome carrying the new id")
      .toContain("createDirectReservation(input: CreateDirectReservationInput): Promise<CreateDirectOutcome>");
    expect(a, "and finalize now answers — PFR-FD1, deliberately")
      .toContain("finalizeDirectReservation(reservationId: string): Promise<FinalizeDraftOutcome>");
  });

  it("no invoice, payment, document, hold or cost-line semantics rode along", () => {
    const d = discardAction();
    for (const t of ["invoice", "payment", "guide_cash", "reservation_cost", "reservation_hold",
      "reservation_service_line", "document", "traveler"])
      expect(d, `the discard action must not touch ${t}`).not.toContain(`from("${t}")`);
    expect(BAR(), "and the bar still triggers nothing else").not.toMatch(/createInvoiceForReservation|recordPayment/);
  });

  it("the draft lifecycle itself is unchanged — 0074 is not edited by this slice", () => {
    const m = readFileSync(
      resolve(SRC, "..", "supabase", "migrations", "0074_direct_draft_discard.sql"), "utf8");
    expect(m).toContain("create or replace function public.discard_direct_draft_reservation(p_reservation_id uuid)");
    expect(m).toContain("revoke delete on public.reservation from public, authenticated, anon;");
    expect(m).toContain("if private.reservation_has_children(p_reservation_id) then");
    expect(m, "the emptiness guard is still owner-eyed").toContain("security definer set search_path = public");
  });
});
