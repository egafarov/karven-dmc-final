// INVOICE PAID-STATUS SYNC — a landed payment is never reported as a failure.
//
// PR #108 sanitised what the invoice actions SAY. This slice fixes the one place they said
// nothing at all: syncInvoicePaidStatus discarded all four of its errors, so a payment could be
// recorded while the invoice stayed 'sent' with a balance still showing — and no message anywhere.
//
// The shape matters more than the wording. Both callers reach the sync AFTER their own money write
// has COMMITTED (server actions are not transactional), so the sync's failure must never travel as
// a thrown Error: the operator would read "failed", press Record payment again, and the same money
// would land twice. There is no unique constraint to catch that. So the warning is RETURNED, the
// success path keeps every effect it had, and the screen adds a tone rather than a red box.
//
// These tests read source rather than executing it: actions.ts is "use server" and imports
// @/lib/supabase/*, which vitest's node environment cannot load (and there is no "@/" alias here).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isDatabaseInternalMessage } from "../../lib/ui/saveOutcome";
// The real helpers the sync uses, so the malformed-lines regression can be EXECUTED rather than
// only pinned. Both are pure — importing them costs nothing and proves far more.
import { invoiceTotal, type InvoiceLine } from "../../lib/invoice/lines";
import { sumPayments } from "../../lib/payment/balance";

const SRC = join(process.cwd(), "src");
const RAW_ACTIONS = readFileSync(join(SRC, "app", "invoices", "actions.ts"), "utf8");
const RAW_UI = readFileSync(join(SRC, "app", "invoices", "[id]", "InvoiceClient.tsx"), "utf8");

/** Comments stripped: the forbidden-shape scans must read CODE, not the prose explaining it. */
const strip = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").split(/\r?\n/).filter((l) => !l.trim().startsWith("//")).join("\n");
const actions = strip(RAW_ACTIONS);
const ui = strip(RAW_UI);

it("the comment stripper removes prose and keeps code", () => {
  const sample = ['/* block throw x */', '// line throw x', 'const kept = "throw x";'].join("\n");
  const out = strip(sample);
  expect(out).toContain('const kept = "throw x";');
  expect(out).not.toContain("block throw x");
  expect(out).not.toContain("line throw x");
});

function constant(name: string): string {
  const m = RAW_ACTIONS.match(new RegExp(`const ${name} =\\s*((?:\\s*"[^"]*"\\s*\\+?)+);`));
  expect(m, `${name} must exist as a string literal in invoices/actions.ts`).toBeTruthy();
  return (m![1].match(/"[^"]*"/g) ?? []).map((s) => s.slice(1, -1)).join("");
}
const WARNING = constant("PAID_STATUS_UNCONFIRMED");

/** The body of a named function, from its signature to the next top-level `}` at column 0. */
function body(name: string): string {
  const i = actions.indexOf(name);
  expect(i, `${name} not found`).toBeGreaterThan(-1);
  const rest = actions.slice(i);
  const end = rest.indexOf("\n}");
  return rest.slice(0, end === -1 ? rest.length : end + 2);
}

describe("the sync no longer swallows anything", () => {
  const sync = body("async function syncInvoicePaidStatus(");

  it("all four round trips capture their error", () => {
    // The exact shapes the old version used — `{ data: inv }` and `{ data: pays }` with no error
    // binding, and two bare awaited updates — are the defect. None may come back.
    for (const swallowed of [
      "const { data: inv } = await supabase",
      "const { data: pays } = await supabase",
      '    await supabase.from("invoice").update({ status: "paid"',
      '    await supabase.from("invoice").update({ status: "sent"',
    ]) expect(sync, `a discarded error is back: ${swallowed}`).not.toContain(swallowed);

    expect(sync).toContain("const { data: inv, error: einv } = await supabase");
    expect(sync).toContain("const { data: pays, error: epay } = await supabase");
    // both writes bind and test their own error
    expect((sync.match(/const \{ error \} = await supabase\.from\("invoice"\)\.update\(/g) ?? []).length).toBe(2);
    expect((sync.match(/if \(error\) return PAID_STATUS_UNCONFIRMED;/g) ?? []).length).toBe(2);
  });

  it("every failure path returns the warning, and none of them throws", () => {
    const returns = (sync.match(/return PAID_STATUS_UNCONFIRMED;/g) ?? []).length;
    expect(returns, "missing read, payments read, and the two updates").toBe(4);
    expect(sync, "throwing here would abort a caller whose money write already committed")
      .not.toContain("throw");
  });

  it("a missing row and a failed read are treated alike", () => {
    // The old code returned on `!inv` alone and could not tell "no such invoice" from "the read
    // failed" — both leave the status unjudgeable, so both must warn.
    expect(sync).toContain("if (einv || !inv) return PAID_STATUS_UNCONFIRMED;");
  });

  it("a cancelled invoice is still a deliberate no-op, not a warning", () => {
    // Nothing to sync is not the same as could-not-sync. Warning here would cry wolf on every
    // payment touching a cancelled invoice.
    expect(sync).toContain('if (inv.status === "cancelled") return null;');
  });

  it("the signature says it reports", () => {
    expect(actions).toContain("): Promise<string | null> {");
    expect(sync, "and the success path is explicit about having nothing to say").toContain("return null;");
  });
});

describe("the decision rule itself is untouched", () => {
  const sync = body("async function syncInvoicePaidStatus(");

  it("same thresholds, same two transitions", () => {
    expect(sync).toContain('if (paid >= total && total > 0 && inv.status !== "paid") {');
    expect(sync).toContain('} else if (paid < total && inv.status === "paid") {');
    expect(sync).toContain('.update({ status: "paid", updated_at: new Date().toISOString() })');
    expect(sync).toContain('.update({ status: "sent", updated_at: new Date().toISOString() })');
  });

  it("the totals still come from the shared builders, not from anything recomputed here", () => {
    expect(sync).toContain("const total = invoiceTotal(lines);");
    expect(sync).toContain("const paid = sumPayments((pays ?? []) as { amount: number; voided: boolean }[]);");
  });

  it("the two instants stay full UTC instants — an instant is not a day", () => {
    const instants = actions.match(/updated_at: new Date\(\)\.toISOString\(\)/g) ?? [];
    expect(instants.length, "updateInvoice, sync x2, setInvoiceStatus").toBe(4);
    for (const narrowed of ["updated_at: operationalToday()", "updated_at: bakuTodayISO()"])
      expect(actions, `${narrowed} would narrow an instant`).not.toContain(narrowed);
  });
});

describe("MALFORMED lines cannot throw below a committed money write", () => {
  // Review finding. The function has no `throw`, but it had a line that could raise one anyway:
  // `invoiceTotal((inv.lines as InvoiceLine[]) ?? [])`. `lines` is JSONB — the TS cast is a promise
  // the database does not keep — and `?? []` only covers null and undefined before .reduce.
  // A legacy or hand-edited row holding an object or a string threw a TypeError right there,
  // AFTER the payment had committed: exactly the failure this whole slice exists to prevent.

  it("the guard is an Array.isArray check, and the unsafe cast is gone", () => {
    const sync = body("async function syncInvoicePaidStatus(");
    expect(sync).toContain("const lines = Array.isArray(inv.lines) ? (inv.lines as InvoiceLine[]) : [];");
    expect(sync, "the shape that could reach .reduce with a non-array")
      .not.toContain("invoiceTotal((inv.lines as InvoiceLine[]) ?? [])");
    expect(sync, "and nothing else may cast lines straight through").not.toMatch(/invoiceTotal\((?!lines\))/);
  });

  /** The exact expression the sync now runs, extracted so the cases below execute the real rule. */
  const totalOf = (raw: unknown) => invoiceTotal(Array.isArray(raw) ? (raw as InvoiceLine[]) : []);

  it("the OLD expression really did throw — the defect is real, not theoretical", () => {
    // Non-vacuity: without this, every assertion below could pass against code that was never broken.
    const old = (raw: unknown) => invoiceTotal((raw as InvoiceLine[]) ?? []);
    for (const malformed of [{}, "totals", 42, true, { lines: [] }])
      expect(() => old(malformed), `old expression survived ${JSON.stringify(malformed)}`).toThrow();
    // …and it was fine for exactly the two cases `?? []` was written for.
    expect(old(null)).toBe(0);
    expect(old(undefined)).toBe(0);
  });

  it("the NEW expression cannot throw on anything a JSONB column can hold", () => {
    for (const malformed of [{}, "totals", 42, true, { lines: [] }, { 0: { qty: 1, unitPrice: 5 } }])
      expect(() => totalOf(malformed), `threw on ${JSON.stringify(malformed)}`).not.toThrow();
  });

  it("malformed lines read as EMPTY, which parks the status instead of moving it", () => {
    // total 0 fails `total > 0`, and `paid < 0` is impossible, so NEITHER transition fires and the
    // sync returns null. A malformed row must not be reported as a sync failure either — warning
    // would fire on every payment against that invoice, forever, over data the operator cannot see.
    for (const malformed of [{}, "totals", 42, true]) {
      const total = totalOf(malformed);
      expect(total).toBe(0);
      for (const paid of [0, 250, 10_000]) {
        expect(paid >= total && total > 0, "the paid transition must not fire").toBe(false);
        expect(paid < total, "nor the revert").toBe(false);
      }
    }
  });

  it("null and undefined behave exactly as they did before — no behaviour change", () => {
    for (const empty of [null, undefined, []]) expect(totalOf(empty)).toBe(0);
  });

  it("a real array still drives the same thresholds, to the cent", () => {
    const rows: InvoiceLine[] = [
      { description: "Tour package", qty: 12, unitPrice: 850.5 },
      { description: "Airport transfer", qty: 2, unitPrice: 75 },
    ];
    const total = totalOf(rows);
    expect(total, "12 x 850.50 + 2 x 75").toBe(10_356);
    expect(total, "the guard must be transparent for valid arrays").toBe(invoiceTotal(rows));

    const paidFull = sumPayments([{ amount: 10_356, voided: false }]);
    expect(paidFull >= total && total > 0, "fully paid still transitions to paid").toBe(true);

    const paidShort = sumPayments([{ amount: 10_355.99, voided: false }]);
    expect(paidShort >= total && total > 0, "one cent short does not").toBe(false);
    expect(paidShort < total, "and it is the case that reverts a 'paid' invoice").toBe(true);

    // a voided payment stops counting — the reason the revert branch exists at all
    const afterVoid = sumPayments([{ amount: 10_356, voided: true }]);
    expect(afterVoid).toBe(0);
    expect(afterVoid < total).toBe(true);
  });

  it("the client already guarded this column the same way — the server now agrees", () => {
    // The defect was a disagreement between the two halves, not an oversight in one of them.
    expect(ui).toContain("Array.isArray(invoice.lines) ? invoice.lines : []");
  });
});

describe("ORDERING — the warning only ever describes a write that already landed", () => {
  it("both callers reach the sync strictly AFTER their own money write", () => {
    // Requirement 9: a sync failure before a money write could be a confident failure, but there
    // is no such caller — so this proves the position rather than assuming it.
    const add = body("export async function addPayment(");
    const iInsert = add.indexOf('await supabase.from("payment").insert({');
    const iGuard = add.indexOf("if (error) throw writeFailure(error, LOST_ADD_PAYMENT);");
    const iSync = add.indexOf("await syncInvoicePaidStatus(supabase, invoiceId);");
    for (const [n, i] of [["insert", iInsert], ["insert guard", iGuard], ["sync", iSync]] as const)
      expect(i, `${n} not found in addPayment`).toBeGreaterThan(-1);
    expect(iInsert).toBeLessThan(iGuard);
    expect(iGuard, "the sync must run only once the INSERT is known to have succeeded").toBeLessThan(iSync);

    const vd = body("export async function voidPayment(");
    const iUpd = vd.indexOf('await supabase.from("payment").update({ voided: true })');
    const iRows = vd.indexOf('if (!data?.length) throw new Error("Not found or not permitted.");');
    const iSync2 = vd.indexOf("await syncInvoicePaidStatus(supabase, invoiceId);");
    for (const [n, i] of [["update", iUpd], ["zero-row guard", iRows], ["sync", iSync2]] as const)
      expect(i, `${n} not found in voidPayment`).toBeGreaterThan(-1);
    expect(iUpd).toBeLessThan(iRows);
    expect(iRows).toBeLessThan(iSync2);
  });

  it("the sync has exactly two callers, and no third appeared", () => {
    const calls = actions.match(/syncInvoicePaidStatus\(supabase, invoiceId\)/g) ?? [];
    expect(calls.length, "addPayment and voidPayment").toBe(2);
    expect(actions, "it stays module-local — a \"use server\" file may only export async functions")
      .not.toContain("export async function syncInvoicePaidStatus");
  });

  it("nothing throws after the money has landed", () => {
    // The rule this whole slice rests on, asserted as a property of the source: in each action,
    // everything after the write-success guard is throw-free.
    const add = body("export async function addPayment(");
    const afterAdd = add.slice(add.indexOf("if (error) throw writeFailure(error, LOST_ADD_PAYMENT);") + 60);
    expect(afterAdd, "a throw here can double-record money").not.toContain("throw");

    const vd = body("export async function voidPayment(");
    const afterVoid = vd.slice(vd.indexOf('if (!data?.length) throw new Error("Not found or not permitted.");') + 70);
    expect(afterVoid, "a throw here strands a completed void behind a failure message").not.toContain("throw");
  });

  it("both actions return the warning instead of discarding it", () => {
    for (const fn of ["export async function addPayment(", "export async function voidPayment("]) {
      const b = body(fn);
      expect(b, `${fn} must keep the warning`).toContain("const warning = await syncInvoicePaidStatus(supabase, invoiceId);");
      expect(b).toContain("return warning;");
      const iSync = b.indexOf("const warning = await syncInvoicePaidStatus");
      const iRevalidate = b.indexOf("revalidatePath(`/invoices/${invoiceId}`);");
      const iReturn = b.indexOf("return warning;");
      expect(iSync).toBeLessThan(iRevalidate);
      expect(iRevalidate, "the refresh must still be requested before returning").toBeLessThan(iReturn);
    }
  });

  it("the widened return type is additive, not a new framework", () => {
    // string | null, not an ActionResult object. A caller that ignores the value still compiles.
    expect(actions).toContain("export async function addPayment(invoiceId: string, input: AddPaymentInput): Promise<string | null> {");
    expect(actions).toContain("export async function voidPayment(paymentId: string, invoiceId: string): Promise<string | null> {");
    for (const framework of ["ActionResult", "interface Result", "type Result", "{ ok:", "success:"])
      expect(actions, `${framework} would be the broad shape this slice must not introduce`).not.toContain(framework);
  });
});

describe("the sentence an operator reads", () => {
  it("says the money change LANDED — the opposite of every other message on this screen", () => {
    const low = WARNING.toLowerCase();
    expect(low).toContain("was recorded");
    for (const denial of [
      "was not recorded", "could not be recorded", "nothing was written", "failed",
      "was not saved", "did not save", "may have", "might have",
    ]) expect(low, `"${denial}" contradicts the one fact this path is sure of: ${WARNING}`).not.toContain(denial);
  });

  it("says exactly what is unknown, and it is the STATUS, not the payment", () => {
    expect(WARNING.toLowerCase()).toContain("could not confirm the invoice status");
  });

  it("sends the operator to look, and does not invite a blind retry", () => {
    const low = WARNING.toLowerCase();
    expect(low).toContain("reload the invoice");
    expect(low, "it must name what to check").toContain("balance");
    expect(low, "…before acting, which is the whole point").toContain("before doing anything again");
    // "try again" on a landed payment is the instruction that duplicates the money.
    for (const invite of ["try again", "please retry", "press again", "submit again"])
      expect(low, `"${invite}" is how the same money lands twice: ${WARNING}`).not.toContain(invite);
  });

  it("exposes no database internals — PR #108's rule still holds here", () => {
    expect(isDatabaseInternalMessage(WARNING)).toBe(false);
    // NOT a ban on domain nouns. "payment" and "invoice" are what the operator calls these things;
    // the fact that two tables share those names does not make the English words a leak. What must
    // never appear is an IDENTIFIER: a schema prefix, a column, a driver name, a SQLSTATE, or the
    // quoted-relation form Postgres uses when it names an object.
    for (const leak of [
      "supabase", "postgres", "Postgres", "PGRST", "pgrst", "SQLSTATE", "P0001", "23514",
      "policy", "constraint", "relation", "tenant_id", "office_id", "invoice_id", "paid_on",
      "updated_at", "public.", "private.", "select(", ".update(", '"',
    ]) expect(WARNING, `"${leak}" must not appear in an operator sentence`).not.toContain(leak);
  });

  it("is short enough to be read on a money screen", () => {
    expect(WARNING.length).toBeGreaterThan(80);   // non-vacuity: it is a real sentence, not ""
    expect(WARNING.length).toBeLessThan(220);
  });

  it("PR #108's six lost-answer sentences are untouched", () => {
    // This slice adds a seventh kind of message; it must not have edited the other six.
    for (const name of [
      "LOST_ISSUE_INVOICE", "LOST_CANCEL_INVOICE", "LOST_EDIT_INVOICE",
      "LOST_ADD_PAYMENT", "LOST_VOID_PAYMENT", "LOST_INVOICE_STATUS",
    ]) expect(RAW_ACTIONS, `${name} lost`).toContain(`const ${name} =`);
    expect(constant("LOST_ADD_PAYMENT").toLowerCase(), "still the warning about pressing twice")
      .toContain("records the money twice");
  });
});

describe("the UI seam — one boolean and a tone the file already owned", () => {
  it("the warning gets its own tone instead of sharing the refusal box", () => {
    expect(ui).toContain("const [msgWarn, setMsgWarn] = useState(false);");
    expect(ui).toContain('${msgWarn ? "border-amber-200 bg-amber-50 font-medium text-amber-800" : "border-slate-200 bg-white text-slate-700"}');
    // The amber is the one this screen already uses for the internal-draft banner — not a new colour.
    expect(ui, "the palette must stay the file's own").toContain("border-amber-200 bg-amber-50");
  });

  it("the payment success path keeps EVERY effect it had", () => {
    // The regression this guards: moving the warning back into a catch would skip the form reset
    // and the refresh, leaving the operator's amount still typed in — the state that invites a
    // second press. The order matters too: reset, then message, then refresh.
    const fn = ui.slice(ui.indexOf("async function recordPayment()"), ui.indexOf("async function void_("));
    const iCall = fn.indexOf("const warning = await addPayment(");
    const iReset = fn.indexOf('setPay({ amount: "", paidOn: today, method: "bank", reference: "", note: "" });');
    const iWarn = fn.indexOf("if (warning) { setMsg(warning); setMsgWarn(true); }");
    const iRefresh = fn.indexOf("router.refresh();");
    const iCatch = fn.indexOf("catch (e)");
    for (const [n, i] of [["call", iCall], ["reset", iReset], ["warn", iWarn], ["refresh", iRefresh], ["catch", iCatch]] as const)
      expect(i, `${n} not found in recordPayment`).toBeGreaterThan(-1);
    expect(iCall).toBeLessThan(iReset);
    expect(iReset).toBeLessThan(iWarn);
    expect(iWarn).toBeLessThan(iRefresh);
    expect(iRefresh, "all of it must sit in the TRY, not the catch").toBeLessThan(iCatch);
  });

  it("the void path surfaces it too", () => {
    expect(ui).toContain("const warning = await voidPayment(id, invoice.id); if (warning) { setMsg(warning); setMsgWarn(true); }");
  });

  it("every handler clears the tone, so an old amber cannot outlive its message", () => {
    const resets = (ui.match(/setMsg\(null\); setMsgWarn\(false\);/g) ?? []).length;
    expect(resets, "recordPayment, void_, save, status, cancel_, reissue").toBe(6);
    const bare = (ui.match(/setBusy\(true\); setMsg\(null\);(?! setMsgWarn)/g) ?? []).length;
    expect(bare, "a handler that clears the text but not the tone would show amber over a refusal").toBe(0);
    // …including the one early return that never reaches setBusy.
    expect(ui).toContain('if (!reason.trim()) { setMsg("A cancellation reason is required."); setMsgWarn(false); return; }');
  });

  it("only a real warning turns the box amber", () => {
    expect((ui.match(/setMsgWarn\(true\)/g) ?? []).length, "the payment and the void paths, and nothing else").toBe(2);
    // A refusal must never be able to reach the amber branch.
    const catches = ui.match(/catch \(e\) \{[^}]*\}/g) ?? [];
    expect(catches.length).toBeGreaterThan(0);
    for (const c of catches) expect(c, `a catch must not set the warning tone: ${c}`).not.toContain("setMsgWarn(true)");
  });

  it("the client still prints what the server sent, with no decoder and no duplicated sentence", () => {
    // PR #108's premise: this screen has no refusal-marker vocabulary, and the wording lives on
    // the server so the two cannot drift.
    expect(ui).toContain("setMsg(e instanceof Error ? e.message : String(e))");
    for (const decoder of ["classifySaveError", "refusalMessage", "KARVEN_REFUSED"])
      expect(RAW_UI, `${decoder} would change the rule invoices/actions.ts follows`).not.toContain(decoder);
    expect(RAW_UI, "the warning text must not be copied into the client").not.toContain(WARNING);
  });

  it("the client still reads no clock — S3e-4 stays closed", () => {
    expect(ui, "bare new Date()").not.toMatch(/new Date\(\s*\)/);
    expect(ui).not.toMatch(/Date\.now\s*\(/);
    expect((ui.match(/paidOn: today/g) ?? []).length, "the seed and the post-save reset").toBe(2);
  });
});

describe("the invariants this slice must not have touched", () => {
  it("money maths, permissions, RPC payload and the state machine are unchanged", () => {
    expect(actions).toContain("if (!(Number(input.amount) > 0)) throw new Error");
    expect(actions).toContain('kind: "client", amount: Number(input.amount), currency: inv.currency,');
    for (const gate of [
      'assertMoneyPrivileged(role, "issue invoices");',
      'assertMoneyPrivileged(role, "cancel invoices");',
      'assertMoneyPrivileged(role, "edit invoices");',
      'assertMoneyPrivileged(role, "void payments");',
      'assertMoneyPrivileged(role, "change invoice status");',
      "assertPaymentInsertAllowed(role, res.status as string, res.start_date as string | null, operationalToday());",
    ]) expect(actions, `gate changed: ${gate}`).toContain(gate);
    expect(actions).toContain(
      'await supabase.rpc("cancel_invoice", { p_invoice_id: invoiceId, p_reason: reason.trim().slice(0, 500) });',
    );
    expect(actions).toContain(
      'const NEXT: Record<string, string[]> = { draft: ["sent"], sent: ["paid"], paid: [], cancelled: [] };',
    );
  });

  it("PR #103's two business DAYS are still the Baku day", () => {
    expect(actions).toContain("issue_date: bakuTodayISO(),");
    expect(actions).toContain("paid_on: input.paidOn || operationalToday(),");
  });

  it("PR #108's sanitisers still cover every driver-error branch", () => {
    const branches = actions.match(/if \((?:er|ep|esl|ce|ei|rr|e1|elive|error)\) throw [^;]+;/g) ?? [];
    // 14 → 12 at PCL-01: the partner pre-check branch was deleted with the read it guarded (the
    // 0060 DEFINER trigger owns the invoice prefix), and the issue INSERT's branch became a block
    // this one-liner regex no longer matches. Both are covered in invoiceActionsSanitized.test.ts,
    // which is where that module's branch accounting lives; this slice only ever cared that
    // whatever branches DO exist are sanitised — the loop below, which is unchanged.
    expect(branches.length, "the branches PR #108 left behind, less the two PCL-01 removed").toBe(12);
    for (const b of branches)
      expect(/throw (?:preCheckFailure|writeFailure)\(/.test(b), `unsanitised branch: ${b}`).toBe(true);
    // and no raw driver message came back with this slice's new error bindings
    for (const raw of ["einv.message", "epay.message", "new Error(einv", "new Error(epay", "new Error(error"])
      expect(actions, `raw leak: ${raw}`).not.toContain(raw);
    expect((actions.match(/\.message\b/g) ?? []).length, "still read once, inside authoredOrNeutral").toBe(1);
  });

  it("no revalidatePath was added or dropped", () => {
    expect((actions.match(/revalidatePath\(/g) ?? []).length).toBe(8);
  });

  it("the module still exports exactly its six server actions", () => {
    const exported = (RAW_ACTIONS.match(/export async function (\w+)/g) ?? [])
      .map((m) => m.replace("export async function ", ""));
    expect(exported).toEqual([
      "createInvoiceForReservation", "cancelInvoice", "updateInvoice", "addPayment", "voidPayment", "setInvoiceStatus",
    ]);
    expect(RAW_ACTIONS, "the warning constant stays module-local").not.toContain("export const PAID_STATUS_UNCONFIRMED");
  });
});
