// INVOICE ACTIONS — operator-safe failure text.
//
// The rule: no Postgres, PostgREST or Supabase machine text may leave invoices/actions.ts, in any
// Error, on any path. Unlike the optionals panel this is not hypothetical — InvoiceClient and
// ReservationsClient both do `setMsg(e instanceof Error ? e.message : String(e))`, so every raw
// sentence this module threw was already on screen, on the one screen where money is entered.
//
// It is NOT deny-everything, and that is the difference from optionalActionsSanitized. Three
// migrations that this module's writes actually reach raise KARVEN's OWN operator sentences —
// 0038's cancel_invoice, 0037's archived financial lock and 0060's send guard — and those say the
// only thing that tells an operator what to do next. So the sanitiser is deny-by-default on the
// SQLSTATE and the tests below read those migrations rather than trusting this paragraph.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
// Relative, not "@/…": vitest.config.ts sets no path alias, and this file is a test, not app code.
import { safeDatabaseMessage, isDatabaseInternalMessage, DB_REFUSAL_TEXT } from "../../lib/ui/saveOutcome";
// PFR-RS1 — the reservations list's boundary for THIS module's sentences. Imported so the pin
// below runs it, rather than asserting from a distance that the authored words still get through.
import { invoiceOpenFailureText } from "../../lib/reservation/reservationWriteOutcome";

const SRC = join(process.cwd(), "src");
const actions = readFileSync(join(SRC, "app", "invoices", "actions.ts"), "utf8");
const mig = (f: string) => readFileSync(join(process.cwd(), "supabase", "migrations", f), "utf8");

/** invoices/actions.ts with its comments removed. The forbidden-shape scans must read CODE, not
 *  prose: the module's own header necessarily writes down `error.message`, which is the shape it
 *  exists to forbid. A guard that punishes a file for explaining its own rule teaches people to
 *  delete the explanation. */
const code = actions
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .split(/\r?\n/)
  .filter((l) => !l.trim().startsWith("//"))
  .join("\n");

/** Self-test for the stripper, on a synthetic sample rather than on this module's real comments —
 *  coupling it to wording that may legitimately be edited is how a stripper test starts passing
 *  for the wrong reason. */
it("the comment stripper removes prose and keeps code", () => {
  const sample = ['/* block error.message */', '// line error.message', 'const kept = "error.message";'].join("\n");
  const stripped = sample
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split(/\r?\n/)
    .filter((l) => !l.trim().startsWith("//"))
    .join("\n");
  expect(stripped).toContain('const kept = "error.message";');
  expect(stripped).not.toContain("block error.message");
  expect(stripped).not.toContain("line error.message");
});

/** A module-local string constant, read out of the source. They cannot be exported: this is a
 *  "use server" file and such a file may only export async functions. */
function constant(name: string): string {
  const m = actions.match(new RegExp(`const ${name} =\\s*((?:\\s*"[^"]*"\\s*\\+?)+);`));
  expect(m, `${name} must exist as a string literal in invoices/actions.ts`).toBeTruthy();
  return (m![1].match(/"[^"]*"/g) ?? []).map((s) => s.slice(1, -1)).join("");
}

const LOST = {
  LOST_ISSUE_INVOICE: constant("LOST_ISSUE_INVOICE"),
  LOST_CANCEL_INVOICE: constant("LOST_CANCEL_INVOICE"),
  LOST_EDIT_INVOICE: constant("LOST_EDIT_INVOICE"),
  LOST_ADD_PAYMENT: constant("LOST_ADD_PAYMENT"),
  LOST_VOID_PAYMENT: constant("LOST_VOID_PAYMENT"),
  LOST_INVOICE_STATUS: constant("LOST_INVOICE_STATUS"),
};

/** The sentences this module authors inline and must keep authoring. */
const AUTHORED = [
  "Finalize the reservation before issuing an invoice.",
  "A cancellation reason is required.",
  "This invoice is locked — only draft invoices can be edited.",
  "Not found or not permitted.",
  "Payment amount must be greater than 0.",
];

/** PCL-01 moved this ONE sentence out of the module and into lib/invoice/partnerNumber.ts, because
 *  it is now raised in response to the 0060 trigger rather than to an app-side pre-check. It is
 *  still authored, still word-for-word what it was, and still the thing an operator reads — so it
 *  is asserted here at its new address rather than dropped from the list. */
const RELOCATED_AUTHORED = "Cannot issue the invoice: the linked partner's code is not valid as an invoice prefix. ";

describe("invoice actions — no database error reaches an Error message any more", () => {
  it("every driver-error branch goes through one of the two sanitisers", () => {
    // `if (<err>) throw …;` — one per checked Supabase call in the module.
    const branches = code.match(/if \((?:er|ep|esl|ce|ei|rr|e1|elive|error)\) throw [^;]+;/g) ?? [];
    // 14 → 12 at PCL-01, for two reasons that are both removals, not weakenings:
    //   · the `ep` branch went with the partner pre-check the catalogue lockdown deleted — the
    //     0060 DEFINER trigger was always the real authority on the invoice prefix;
    //   · the issue INSERT's `if (error) throw …;` became a BLOCK, so this one-liner regex no
    //     longer sees it. It is asserted explicitly below instead, which is stricter: the regex
    //     only ever proved the branch was sanitised, and the block must ALSO put the authored
    //     partner-code sentence ahead of the sanitiser.
    expect(branches.length, "expected every checked driver error to still be checked").toBe(12);
    const issueBranch = code.slice(
      code.indexOf("}).select(\"id\").single();", code.indexOf('await supabase.from("invoice").insert({')),
    ).slice(0, 600);
    expect(issueBranch, "the issue INSERT still ends in the sanitiser").toContain("throw writeFailure(error, LOST_ISSUE_INVOICE);");
    expect(
      issueBranch.indexOf("invoicePartnerCodeRefusal(error)"),
      "the authored partner-code sentence must be offered BEFORE the generic sanitiser",
    ).toBeLessThan(issueBranch.indexOf("throw writeFailure(error, LOST_ISSUE_INVOICE);"));
    for (const b of branches)
      expect(
        /throw (?:preCheckFailure|writeFailure)\(/.test(b),
        `unsanitised branch: ${b}`,
      ).toBe(true);
  });

  it("no thrown Error is built from a driver error object", () => {
    for (const raw of [
      "er.message", "ep.message", "esl.message", "ce.message", "ei.message", "rr.message", "e1.message",
      "elive.message",
      "new Error(er", "new Error(ep", "new Error(esl", "new Error(ce", "new Error(ei", "new Error(rr",
      "new Error(e1", "new Error(elive", "new Error(error",
      ".details", ".hint", "error.code",
    ]) expect(code, `invoices/actions.ts must not throw ${raw}`).not.toContain(raw);
  });

  it("the driver's message is read in exactly ONE place — the sanitiser", () => {
    // Deny-by-default only works if there is a single funnel. Two would mean one of them can drift.
    const reads = code.match(/\.message\b/g) ?? [];
    expect(reads.length, "the error message must be read once, inside authoredOrNeutral").toBe(1);
    expect(code).toContain(
      'AUTHORED_DB_CODES.has(String(err?.code ?? "")) ? safeDatabaseMessage(err?.message) : DB_REFUSAL_TEXT;',
    );
  });

  it("the two sanitisers differ in exactly the way the module claims", () => {
    // A pre-write read: no code test at all, because "nothing was written" is unconditionally true.
    expect(code).toContain("const preCheckFailure = (err: DbErr): Error => new Error(authoredOrNeutral(err));");
    // A write: the SQLSTATE decides whether we may claim a rollback.
    expect(code).toContain("const writeFailure = (err: DbErr, lostAnswer: string): Error =>");
    expect(code).toContain('String(err?.code ?? "") ? new Error(authoredOrNeutral(err)) : new Error(lostAnswer);');
  });

  it("the pre-write sanitiser is only ever used after a READ", () => {
    // The claim "nothing was written" is only true because every preCheckFailure sits under a
    // .select(). If one of these ever moves below an insert/update/rpc, this fails.
    const lines = code.split(/\r?\n/);
    const sites = lines
      .map((l, i) => [l, i] as const)
      .filter(([l]) => l.includes("throw preCheckFailure("));
    // eight reads run before a write on their path: the reservation, the live-invoice probe, the
    // the direct service lines (issue), the current status (edit), the invoice and the
    // reservation (payment), and the current status again (status change).
    // PCL-01 removed the eighth — the partner read whose only job was a friendlier sentence than
    // the 0060 trigger's. 7 + 6 writes = 13, of which the regex above still sees 12 (the issue
    // INSERT's block is asserted separately).
    expect(sites.length, "seven pre-write reads").toBe(7);
    expect(code, "the partner pre-check must not come back").not.toContain("throw preCheckFailure(ep)");
    for (const [line, i] of sites) {
      const context = lines.slice(Math.max(0, i - 4), i + 1).join("\n");
      expect(context, `no .select() above ${line.trim()}`).toContain(".select(");
      for (const write of [".insert(", ".rpc(", ".update("])
        expect(context, `${write} above a preCheckFailure — that read is no longer pre-write`).not.toContain(write);
    }
  });

  it("each write failure names its own place to look", () => {
    const args = (code.match(/writeFailure\(error, (LOST_[A-Z_]+)\)/g) ?? []).map((m) => m.replace(/.*, (LOST_[A-Z_]+)\)/, "$1"));
    expect(args.length, "six writes: issue, cancel, edit, add payment, void payment, status").toBe(6);
    expect(new Set(args).size, "two writes sharing a sentence would send an operator to the wrong list").toBe(6);
    expect(new Set(args)).toEqual(new Set(Object.keys(LOST)));
  });
});

describe("invoice actions — the allow-list is read out of the migrations, not assumed", () => {
  it("only the two codes under which KARVEN raises its own sentences are allowed", () => {
    expect(code).toContain('const AUTHORED_DB_CODES: ReadonlySet<string> = new Set(["P0001", "23514"]);');
    // Deny-by-default: the codes an operator can do nothing about must NOT be in the set.
    for (const machine of ["42501", "23505", "23503", "PGRST116", "22P02", "40001"])
      expect(code, `${machine} carries machine text and must not be allow-listed`)
        .not.toContain(`"${machine}"`);
  });

  it("0038's cancel_invoice raises BOTH of its sentences bare — so they arrive as P0001", () => {
    const m = mig("0038_invoice_cancel_reissue.sql");
    expect(m).toContain("raise exception 'A cancellation reason is required.';");
    expect(m).toContain(
      "raise exception 'Invoice not found, not permitted, or not cancellable (must be draft or sent).';",
    );
    // A bare `raise exception` is P0001. If a future migration adds `using errcode` to either of
    // these, they stop being P0001 and this allow-list has to be revisited on purpose.
    const rpc = m.slice(m.indexOf("function public.cancel_invoice"));
    expect(rpc, "cancel_invoice must keep raising bare, or 'P0001' no longer covers it")
      .not.toContain("using errcode");
  });

  it("0037's archived lock raises with check_violation AND its trigger is on the invoice table", () => {
    const m = mig("0037_archived_financial_lock.sql");
    expect(m).toContain("using errcode = 'check_violation'");
    // 23514 is only load-bearing HERE because the trigger is installed on public.invoice — which
    // is what makes it reachable from updateInvoice, setInvoiceStatus and the cancel RPC.
    expect(m).toContain("'invoice'");
    expect(m.toLowerCase()).toContain("its financial values are locked");
  });

  it("0060's send guard raises bare too — the DB half of assertSendableInvoiceNumber", () => {
    const m = mig("0060_partner_invoice_numbering.sql");
    expect(m).toContain("GENERIC_NUMBER_NOT_SENDABLE");
    const fn = m.slice(m.indexOf("function private.block_generic_invoice_send"));
    expect(fn).toContain("raise exception 'GENERIC_NUMBER_NOT_SENDABLE:");
    expect(fn.slice(0, fn.indexOf("end $$")), "bare raise → P0001").not.toContain("using errcode");
  });

  it("0060's NUMBER GENERATOR raises two more — reached through the BEFORE INSERT trigger", () => {
    // Review finding: the first pass named only the send guard, so the "read from the migrations"
    // claim was incomplete. Nothing in invoices/actions.ts calls next_partner_invoice_number, which
    // is exactly why it is easy to miss — set_invoice_number_v2 calls it from a BEFORE INSERT
    // trigger on public.invoice, so both sentences surface on createInvoiceForReservation's INSERT.
    const m = mig("0060_partner_invoice_numbering.sql");
    const gen = m.slice(
      m.indexOf("function private.next_partner_invoice_number"),
      m.indexOf("function private.set_invoice_number_v2"),
    );
    expect(gen.length, "the generator must still be in this migration").toBeGreaterThan(200);
    expect(gen).toContain("raise exception 'PARTNER_NOT_FOUND: partner does not exist in this tenant';");
    expect(gen).toContain(
      "raise exception 'INVALID_PARTNER_CODE: partner code must be 2-5 characters A-Z/0-9 to be used as the invoice prefix';",
    );
    expect(gen, "both raise bare, which is what makes them P0001").not.toContain("using errcode");
    // Non-vacuity: these pins read a migration this slice may not edit, so they cannot be proven by
    // mutation. Instead show the matcher discriminates — a near-miss must NOT satisfy it, so a
    // future reword of either sentence fails here rather than passing silently.
    expect(gen).not.toContain("raise exception 'PARTNER_NOT_FOUND: partner does not exist in this office';");
    expect(gen).not.toContain("raise exception 'INVALID_PARTNER_CODE: partner code must be 2-6 characters");
    // …and the path that carries them to the INSERT.
    const filler = m.slice(m.indexOf("function private.set_invoice_number_v2"));
    expect(filler).toContain("private.next_partner_invoice_number(new.tenant_id, v_partner, new.issue_date)");
    expect(m).toContain("create trigger invoice_set_number before insert on public.invoice");
  });

  it("PARTNER_NOT_FOUND survives — the sentence saveOutcome names as its reason for a narrow sign list", () => {
    // saveOutcome deliberately keeps bare "does not exist" OUT of DB_INTERNAL_SIGNS, citing this
    // exact sentence. That is a claim about behaviour, so assert the behaviour rather than the
    // comment: if a future sign were added broadly enough to catch it, this fails.
    const s = "PARTNER_NOT_FOUND: partner does not exist in this tenant";
    expect(isDatabaseInternalMessage(s)).toBe(false);
    expect(safeDatabaseMessage(s)).toBe(s);
  });

  it("those authored sentences really do survive the sanitiser…", () => {
    for (const s of [
      "A cancellation reason is required.",
      "Invoice not found, not permitted, or not cancellable (must be draft or sent).",
      "Reservation is archived — its financial values are locked. Add an adjustment/correction entry instead of editing.",
      "GENERIC_NUMBER_NOT_SENDABLE: internal INV- numbers cannot be sent; link a partner with a valid 2-5 character code and re-issue the invoice",
      "PARTNER_NOT_FOUND: partner does not exist in this tenant",
      "INVALID_PARTNER_CODE: partner code must be 2-5 characters A-Z/0-9 to be used as the invoice prefix",
    ]) expect(safeDatabaseMessage(s), `the operator must still read: ${s}`).toBe(s);
  });

  it("…and the machine text an operator can do nothing with does not", () => {
    for (const s of [
      'new row violates row-level security policy for table "payment"',
      'null value in column "tenant_id" of relation "invoice" violates not-null constraint',
      "duplicate key value violates unique constraint \"invoice_number_key\"",
      "invalid input syntax for type date: \"not-a-date\"",
      "permission denied for table invoice",
      "JSON object requested, multiple (or no) rows returned",
    ]) expect(safeDatabaseMessage(s), `still leaking: ${s}`).toBe(DB_REFUSAL_TEXT);
  });
});

describe("invoice actions — the sentences an operator can end up reading", () => {
  const ALL = [...Object.values(LOST), ...AUTHORED, DB_REFUSAL_TEXT];

  it("none of them contains database internals", () => {
    for (const s of ALL) {
      expect(isDatabaseInternalMessage(s), `internal-looking sentence: ${s}`).toBe(false);
      for (const leak of [
        "invoice_counter", "partner_invoice_counter", "reservation_service_line", "tenant_id",
        "office_id", "reservation_id", "public.", "private.", "policy", "constraint", "relation",
        "PGRST", "pgrst", "SQLSTATE", "P0001", "23514", "supabase", "postgres", "Postgres",
      ]) expect(s, `"${leak}" must not appear in an operator sentence`).not.toContain(leak);
    }
  });

  it("no LOST_ sentence claims the write failed — that is the one thing it cannot know", () => {
    // Same discipline as CC-26's LOST_ANSWER_TEXT and the optionals amber sentence. A lost answer
    // is precisely the case where the write MAY already have landed; "it failed" invites the retry
    // that puts a second payment on the invoice.
    for (const [name, s] of Object.entries(LOST)) {
      const low = s.toLowerCase();
      for (const lie of [
        "nothing was written", "nothing was saved", "was not saved", "was not recorded",
        "did not save", "failed to save", "could not save", "could not complete", "was not completed",
      ]) expect(low, `${name} reports a failure it cannot prove: ${s}`).not.toContain(lie);
      expect(low, `${name} must say what it actually knows`).toContain("cannot confirm");
      // Uncertainty is only useful with the instruction that follows it. WHICH record to reload
      // differs per action, so this asserts the instruction, and the two tests below assert that
      // each sentence names the record its own caller actually has on screen.
      expect(low, `${name} must send the operator to look`).toMatch(/reload the (invoice|reservation)\b/);
    }
  });

  it("the five sentences whose action can duplicate say to look BEFORE repeating it", () => {
    // LOST_ISSUE_INVOICE is excluded on purpose and only here: its action IS idempotent, so
    // "check before you retry" would be a caution it does not need. Every other one needs it.
    for (const [name, s] of Object.entries(LOST)) {
      if (name === "LOST_ISSUE_INVOICE") continue;
      expect(s.toLowerCase(), `${name} must say to look BEFORE repeating the action`).toContain("before ");
    }
  });

  it("…and the issue-invoice one names the reservation, because no invoice is on screen yet", () => {
    // It is thrown from BOTH the invoice screen's Re-issue button and the reservations list's
    // "open invoice" — and neither has an invoice on screen to reload when it fires.
    const s = LOST.LOST_ISSUE_INVOICE.toLowerCase();
    expect(s).toContain("reload the reservation");
    expect(s).not.toContain("reload the invoice");
  });

  it("the payment sentence is the one that WARNS, because a payment has no idempotent probe", () => {
    const s = LOST.LOST_ADD_PAYMENT.toLowerCase();
    expect(s, "it must name the list to check").toContain("payments list");
    expect(s, "and say why pressing again is not free").toContain("records the money twice");
  });

  it("the issue-invoice sentence is the one that REASSURES, because that path IS idempotent", () => {
    // True only because createInvoiceForReservation opens with a live-invoice probe that returns
    // the existing row. If that probe is ever removed, this sentence becomes a lie — so pin it.
    expect(code, "the idempotent probe this sentence depends on")
      .toContain('.neq("status", "cancelled").maybeSingle();');
    expect(code).toContain("if (live) return live.id as string;");
    expect(LOST.LOST_ISSUE_INVOICE.toLowerCase()).toContain("rather than creating a second one");
  });

  it("…and the probe cannot fail SILENTLY, which is what the reassurance really rests on", () => {
    // Review finding. A probe that drops its own error is not idempotency, it is idempotency most
    // of the time: `live` comes back undefined, execution falls through, and the INSERT mints a
    // SECOND invoice for a reservation that already has one — which is precisely the outcome the
    // sentence promises cannot happen. maybeSingle() errors exactly when more than one row exists,
    // i.e. in the state where falling through is most damaging.
    expect(code, "the probe must capture its error, not discard it")
      .toContain("const { data: live, error: elive } = await supabase");
    expect(code, "…and act on it").toContain("if (elive) throw preCheckFailure(elive);");
    expect(code, "a discarded probe error is the regression this test exists for")
      .not.toContain("const { data: live } = await supabase");
  });

  it("the probe's refusal happens BEFORE anything can be created", () => {
    // Position, not just presence: "nothing was written" and the reassurance both depend on the
    // stop coming above the INSERT. Asserting the branch exists somewhere would not prove that.
    const iProbe = code.indexOf("if (elive) throw preCheckFailure(elive);");
    const iReturn = code.indexOf("if (live) return live.id as string;");
    const iInsert = code.indexOf('await supabase.from("invoice").insert({');
    for (const [name, i] of [["probe error branch", iProbe], ["idempotent return", iReturn], ["invoice INSERT", iInsert]] as const)
      expect(i, `${name} not found`).toBeGreaterThan(-1);
    expect(iProbe, "the error branch must come before the idempotent return").toBeLessThan(iReturn);
    expect(iReturn, "and both must come before the INSERT").toBeLessThan(iInsert);
    // Nothing may be written between the probe and its own error check.
    for (const write of [".insert(", ".rpc(", ".update("])
      expect(code.slice(0, iProbe), `${write} runs before the probe is even checked`).not.toContain(write);
  });

  it("every sentence stays short enough to be read on a money screen", () => {
    for (const [name, s] of Object.entries(LOST))
      expect(s.length, `${name} is too long to be read: ${s.length} chars`).toBeLessThan(320);
  });

  it("all six authored sentences are still authored — five inline, one at its new address", () => {
    for (const s of AUTHORED) expect(code, `authored sentence lost: ${s}`).toContain(s);
    const partnerNumber = readFileSync(join(process.cwd(), "src", "lib", "invoice", "partnerNumber.ts"), "utf8");
    expect(partnerNumber, `authored sentence lost: ${RELOCATED_AUTHORED}`).toContain(RELOCATED_AUTHORED);
    // and the module still REACHES it — a relocated sentence nobody calls is a deleted sentence
    expect(code).toContain("invoicePartnerCodeRefusal");
    // The transition refusal is built from app-level status names, never database text.
    expect(code).toContain("throw new Error(`Invalid invoice transition ${from} → ${to}`)");
  });

  it("the refusal marker stays out — this screen has no decoder for it", () => {
    expect(actions, "a marked sentence would print with the marker still on it")
      .not.toContain("KARVEN_REFUSED");
    for (const helper of ["refuse(", "asRefusal("])
      expect(code, `${helper} marks a refusal nothing here can unmark`).not.toContain(helper);
  });
});

describe("invoice actions — the premise for having no marker: the callers print raw", () => {
  const invoiceUi = readFileSync(join(SRC, "app", "invoices", "[id]", "InvoiceClient.tsx"), "utf8");
  const listUi = readFileSync(join(SRC, "app", "reservations", "ReservationsClient.tsx"), "utf8");

  // PFR-RS1 — THE PREDICTION IN THIS PIN CAME TRUE, so it is restated rather than deleted. It read
  // "if a decoder ever appears here, this fails and the module may adopt the red/amber vocabulary
  // on purpose", and that is exactly what happened to ONE of the two callers.
  //
  // The invoice screen is unchanged: it still prints the sentence verbatim, which is still why
  // this module sanitises server-side and carries no marker.
  //
  // The reservations LIST grew the tone vocabulary. It still has NO marker decoder — the invoice
  // module's premise is intact — but it no longer prints the sentence blind: the text passes
  // through `invoiceOpenFailureText`, which forwards it only when it looks authored and swaps in a
  // neutral sentence for anything carrying a database or framework fingerprint. That is strictly
  // more protection for this module's words, not less, and the authored ones still arrive.
  it("the invoice screen still shows e.message verbatim, with no marker decoding", () => {
    expect(invoiceUi).toContain("setMsg(e instanceof Error ? e.message : String(e))");
    expect(invoiceUi, "a decoder here would change the rule this module follows").not.toContain("classifySaveError");
    expect(invoiceUi).not.toContain("refusalMessage");
  });

  it("the reservations list decodes no marker either — it re-checks the TEXT instead", () => {
    expect(listUi, "still no marker decoder, so the no-marker premise holds").not.toContain("classifySaveError");
    expect(listUi).not.toContain("refusalMessage");
    expect(listUi, "and it no longer prints the sentence blind")
      .not.toContain("setMsg(e instanceof Error ? e.message : String(e))");
    expect(listUi, "the boundary that re-checks it").toContain("invoiceOpenFailureMessage(e)");
  });

  it("an AUTHORED invoice sentence still survives the reservations-list boundary", () => {
    // The four sentences an operator can act on must not be swallowed by the new guard — losing
    // them would make this module's whole no-marker design pointless.
    expect(invoiceOpenFailureText(new Error("Finalize the reservation before issuing an invoice.")))
      .toBe("Finalize the reservation before issuing an invoice.");
    for (const s of Object.values(LOST)) {
      expect(invoiceOpenFailureText(new Error(s)), s.slice(0, 40)).toBe(s);
    }
  });

  it("no server sentence is duplicated into the client, where it would drift", () => {
    for (const s of Object.values(LOST)) {
      expect(invoiceUi).not.toContain(s);
      expect(listUi).not.toContain(s);
    }
  });
});

describe("invoice actions — this slice changed WORDS, and nothing else", () => {
  it("the money maths is untouched", () => {
    expect(code).toContain("if (!(Number(input.amount) > 0)) throw new Error");
    expect(code).toContain("kind: \"client\", amount: Number(input.amount), currency: inv.currency,");
    // totals still come from the shared builders, not from anything recomputed here
    for (const helper of ["buildDefaultInvoiceLines", "buildDirectInvoiceLines", "invoiceCurrencyFromSnapshot", "invoiceTotal", "sumPayments"])
      expect(code, `${helper} must still do the arithmetic`).toContain(helper);
  });

  it("the permission gates are untouched", () => {
    for (const gate of [
      'assertMoneyPrivileged(role, "issue invoices");',
      'assertMoneyPrivileged(role, "cancel invoices");',
      'assertMoneyPrivileged(role, "edit invoices");',
      'assertMoneyPrivileged(role, "void payments");',
      'assertMoneyPrivileged(role, "change invoice status");',
      "assertPaymentInsertAllowed(role, res.status as string, res.start_date as string | null, operationalToday());",
      'if (to === "sent") assertSendableInvoiceNumber(String(cur.number ?? ""));',
    ]) expect(code, `gate changed: ${gate}`).toContain(gate);
  });

  it("the RPC name and payload are untouched", () => {
    expect(code).toContain(
      'await supabase.rpc("cancel_invoice", { p_invoice_id: invoiceId, p_reason: reason.trim().slice(0, 500) });',
    );
  });

  it("the invoice state machine is untouched", () => {
    expect(code).toContain(
      'const NEXT: Record<string, string[]> = { draft: ["sent"], sent: ["paid"], paid: [], cancelled: [] };',
    );
  });

  it("PR #103's date semantics survive: the two business DAYS stay Baku…", () => {
    expect(code).toContain("issue_date: bakuTodayISO(),");
    expect(code).toContain("paid_on: input.paidOn || operationalToday(),");
    expect(code).toContain("import { operationalToday } from \"@/lib/time/operationalDay\";");
  });

  it("…and the four full INSTANTS stay UTC, because an instant is not a day", () => {
    // The central distinction of the whole date programme. A sanitation slice must not narrow one.
    const instants = code.match(/updated_at: new Date\(\)\.toISOString\(\)/g) ?? [];
    expect(instants.length, "four updated_at instants: updateInvoice, sync ×2, setInvoiceStatus").toBe(4);
    expect(code, "an instant must never be narrowed to a day here").not.toContain("updated_at: operationalToday()");
    expect(code).not.toContain("updated_at: bakuTodayISO()");
  });

  it("no revalidatePath was added or dropped", () => {
    // CC-26 removed these from the cost path; this slice is not that slice and must not drift into it.
    const calls = (code.match(/revalidatePath\(/g) ?? []).length;
    expect(calls, "the eight revalidate calls this module shipped with").toBe(8);
  });

  it("the module still exports exactly its six server actions", () => {
    const exported = (actions.match(/export async function (\w+)/g) ?? []).map((m) => m.replace("export async function ", ""));
    expect(exported).toEqual([
      "createInvoiceForReservation", "cancelInvoice", "updateInvoice", "addPayment", "voidPayment", "setInvoiceStatus",
    ]);
    // "use server" allows only async function exports — the new helpers must stay module-local.
    for (const local of ["AUTHORED_DB_CODES", "authoredOrNeutral", "preCheckFailure", "writeFailure", "LOST_ADD_PAYMENT"])
      expect(actions, `${local} must not be exported from a "use server" file`).not.toContain(`export const ${local}`);
  });
});
