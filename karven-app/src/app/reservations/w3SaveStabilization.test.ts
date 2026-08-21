// W3-002 / W3-004-A — source pins for the false-failure stabilization.
//
// The bug in one line: the write COMMITTED, the response died on the way back, the screen said
// "failed", and the operator pressed save again. These pins exist so nobody can quietly restore
// any of the three ingredients — the heavy revalidate inside the response, the two-tone message
// box that has no word for "we do not know", or a raw database sentence in an operator's face.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (rel: string) => readFileSync(resolve(HERE, rel), "utf8");
const stripComments = (src: string) => src.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, "");

const lineActions = stripComments(read("./serviceLineActions.ts"));
const panel = stripComments(read("./[id]/DirectServicesPanel.tsx"));
const quoteActions = stripComments(read("../quote/actions.ts"));
const quoteClient = stripComments(read("../quote/QuoteClient.tsx"));
const multiQuote = stripComments(read("../quote/multi/MultiQuoteClient.tsx"));
const detailPage = stripComments(read("./[id]/page.tsx"));

describe("W3-004-A — the heavy revalidate is gone from the service-line write path", () => {
  it("neither service-line action calls revalidatePath any more", () => {
    // This is the 503: the RPC commits, then Next re-renders the entire reservation detail page
    // INSIDE the action response. That page is the heaviest read in the app.
    expect(lineActions).not.toContain("revalidatePath");
    expect(lineActions).not.toContain('from "next/cache"');
  });

  it("the RPC calls themselves are untouched — this slice changes no SQL contract", () => {
    // A-008 MONEY-02 RESTATED. `rpcParams` can now REFUSE (a zero per-person quantity, an unknown
    // category, a partial update payload), so it hands back a checked result instead of throwing,
    // and the call site spreads its params. Same RPC, same arguments, same builder — what changed
    // is that the builder's refusal is a value the action returns rather than an exception.
    expect(lineActions).toContain("const built = rpcParams(reservationId, id, input);");
    expect(lineActions).toContain("if (!built.ok) return built;");
    expect(lineActions).toContain('supabase.rpc("upsert_reservation_service_line", built.params)');
    expect(lineActions).toContain('supabase.rpc("cancel_reservation_service_line", { p_id: id, p_reservation_id: reservationId })');
  });

  it("A-008 MONEY-02 INVERTED — the write actions now RETURN their outcome, and this records it", () => {
    // The claim here used to be "the actions still return identifiers only — no payload was
    // widened", and it was true when a refusal travelled as a throw. It is false now, on purpose:
    // a thrown server-action message is replaced by Next in a production build with a generic
    // sentence plus a digest, so the authored refusal never reached the operator and the panel
    // painted every one of them amber. The old claim is replaced by its opposite rather than
    // quietly dropped. What is still true — the payload carries no extra DATA — is asserted below.
    expect(lineActions).toContain("export async function upsertServiceLine(");
    expect(lineActions).toContain("): Promise<SaveResult<string>> {");
    expect(lineActions).toContain("return saved(data as string);");
    expect(lineActions).toContain("export async function cancelServiceLine(reservationId: string, id: string): Promise<SaveResult> {");
    expect(lineActions).toContain("return saved(undefined);");
    // the READ is untouched — it is not a save path and has no outcome to describe
    expect(lineActions).toContain("export async function listServiceLines(reservationId: string): Promise<ServiceLineRow[]>");
    // and the success payload is still the identifier alone: no row, no snapshot, no money echo
    expect(lineActions).not.toMatch(/return saved\(\{/);
  });

  it("the client still refreshes, so the screen is not left stale", () => {
    expect(panel).toContain("router.refresh();");
  });
});

describe("A-008 MONEY-02 — decided refusals are RETURNED, lost answers are thrown unmarked", () => {
  it("INVERTED — no guard in the service-line actions throws a marked refusal any more", () => {
    // The claim here used to be "every throw in this file must be marked". Marking was right and
    // the transport was not: Next replaces a THROWN server-action message in production with a
    // generic sentence plus a digest, so the marker never survived the trip and every guard the
    // operator hit was painted amber — "this may already be on the record" over checks that ran
    // before the RPC was called. The opposite is now asserted: nothing here is marked at all.
    expect(lineActions).not.toMatch(/\brefuse\(/);
    expect(lineActions).not.toContain("asRefusal");
    // Exactly one plain throw remains — the READ in `listServiceLines`. The two lost-answer
    // throws go through `lostAnswer()`, which builds its Error away from the throw site.
    expect((lineActions.match(/throw new Error\(/g) ?? []).length).toBe(1);
    expect((lineActions.match(/throw lostAnswer\(\);/g) ?? []).length).toBe(2);
    // and every guard now RETURNS its decision
    expect((lineActions.match(/return deny\(/g) ?? []).length).toBeGreaterThanOrEqual(4);
  });

  it("guards raised by SHARED code are decided at the call site, not at their definition", () => {
    // actionContext's "Not signed in." / "…no office assigned…" write nothing, so amber
    // "the save may have completed" would be false AND would hide a fixable cause. Reading it
    // where it is defined would put this handling in front of every other screen in the app.
    expect(lineActions).toContain("return { ok: true, ctx: await actionContext() };");
    expect(lineActions).toContain('return deny("NOT_PERMITTED", contextRefusalText(e));');
    // both WRITE paths go through it; `listServiceLines` is a read and keeps the plain call
    expect((lineActions.match(/await saveContext\(\)/g) ?? []).length).toBe(2);
    expect((lineActions.match(/await actionContext\(\);/g) ?? []).length).toBe(1);
  });

  it("a CODED rpc error is a refusal; a CODELESS one is a lost answer, and they part here", () => {
    // The load-bearing half of this slice. Before it, EVERY rpc error was a refusal claiming the
    // transaction rolled back — including a dropped socket, which postgrest-js returns in the very
    // same field and never retries. `upsert_reservation_service_line` writes a service line AND its
    // supplier cost row, so a false "nothing was written" is an invitation to enter both twice.
    expect((lineActions.match(/const decided = classifyServiceLineRpcError\(error\);/g) ?? []).length).toBe(2);
    expect((lineActions.match(/if \(decided\) return decided;/g) ?? []).length).toBe(2);
    // and the raw message never goes out bare
    expect(lineActions).not.toContain("throw new Error(error.message)");
  });
});

describe("W3-004-A — the panel has three tones, not two", () => {
  it("carries a refusal tone and an unconfirmed tone as state, never sniffed from the text", () => {
    expect(panel).toContain("const [msgErr, setMsgErr] = useState(false);");
    expect(panel).toContain("const [msgWarn, setMsgWarn] = useState(false);");
    // A-008 MONEY-02 RESTATED — the import gained `asRefusal`, so pinning the whole line as one
    // string now fails for a reason that has nothing to do with the guarantee. The guarantee is
    // that the tone comes from the shared vocabulary rather than from sniffing the message text,
    // so each member is named individually and the source of all of them is pinned once.
    for (const named of ["classifySaveError", "refusalMessage", "safeDatabaseMessage",
                         "UNCONFIRMED_SERVICE_LINE", "SAVED_BUT_VERIFY_LIST"])
      expect(panel, `${named} must come from the shared outcome vocabulary`)
        .toMatch(new RegExp(`import \\{[^}]*\\b${named}\\b[^}]*\\} from "@/lib/ui/saveOutcome";`));
    // …and the tone is still never inferred from the words: no message-text matching in the panel
    expect(panel).not.toMatch(/\.(startsWith|includes|indexOf)\(\s*["'`]KARVEN_REFUSED/);
  });

  it("a refusal is red and does NOT refresh; an unconfirmed save is amber and DOES", () => {
    expect(panel).toContain("const refused = outcome === \"refused\";");
    expect(panel).toContain("setMsg(refused ? refusalMessage(e) : UNCONFIRMED_SERVICE_LINE);");
    expect(panel).toContain("setMsgErr(refused);");
    expect(panel).toContain("setMsgWarn(!refused);");
    expect(panel).toContain("if (!refused) router.refresh();");
    // three tones, and the amber one is actually consulted — not inferred from "not red"
    expect(panel).toContain("const MSG_TONE = (isErr: boolean, isWarn: boolean) =>");
    expect(panel).toContain('"border-red-300 bg-red-50 text-red-800"');
    expect(panel).toContain('"border-amber-300 bg-amber-50 text-amber-800"');
    // A11Y-DIRECT-SERVICE-MSG-TONE folded the two duplicated message boxes into ONE `msgBox`
    // element that is rendered into whichever live region its tone belongs to, so the tone is now
    // applied in a single place instead of two. The guarantee is unchanged — every visible message
    // still takes its colour from MSG_TONE and nothing hardcodes red or amber; the channel rules
    // are pinned in a11yDirectServiceMsgTone.test.ts.
    expect((panel.match(/MSG_TONE\(msgErr, msgWarn\)/g) ?? []).length).toBe(1); // the one shared box
    // tone is not carried by colour alone — a colour-blind operator gets the same signal
    expect(panel).toContain('const MSG_GLYPH = (isErr: boolean, isWarn: boolean) => (isErr ? "⛔ " : isWarn ? "⚠️ " : "");');
    expect((panel.match(/MSG_GLYPH\(msgErr, msgWarn\)/g) ?? []).length).toBe(1); // same single box
  });

  it("cancel follows the same rule as save", () => {
    expect(panel).toContain('const refused = classifySaveError(e) === "refused";');
    expect((panel.match(/UNCONFIRMED_SERVICE_LINE/g) ?? []).length).toBeGreaterThanOrEqual(3); // import + save + cancel
  });

  it("a validation problem the screen decided itself is red — the server was never called", () => {
    expect(panel).toContain("if (problem) { setMsg(problem); setMsgErr(true); setMsgWarn(false); return; }");
  });

  it("every entry point clears the previous tone, so no box keeps a stale colour", () => {
    expect((panel.match(/setMsgErr\(false\)/g) ?? []).length).toBeGreaterThanOrEqual(5);
    expect((panel.match(/setMsgWarn\(false\)/g) ?? []).length).toBeGreaterThanOrEqual(4);
  });

  it("no raw thrown text is printed any more — including the optional catalogue copy", () => {
    expect(panel).not.toContain("setMsg(e instanceof Error ? e.message : String(e));");
    // `saveExtra` still throws raw Postgres text, so the panel sanitises it before display.
    expect(panel).toContain("catalogProblem = `Catalog save failed: ${safeDatabaseMessage(e instanceof Error ? e.message : String(e))}`;");
  });

  it("a SUCCESS no longer implies the list below it is proof", () => {
    // The documented production repro is a false CONFIRMATION: the action resolved, the green
    // line appeared, and the refresh that should have shown the row failed on its own leg.
    // router.refresh() reports nothing, so the panel says what to do instead of pretending.
    expect(panel).toContain("SAVED_BUT_VERIFY_LIST");
    expect(panel).toContain('<span className="mt-1 block font-normal text-emerald-900">{SAVED_BUT_VERIFY_LIST}</span>');
  });
});

describe("W3-002-A — the quotation builder stops calling a landed save a failure", () => {
  it("states the outcome instead of sniffing the word 'failed' out of its own message", () => {
    expect(quoteClient).toContain('const [savedTone, setSavedTone] = useState<"ok" | "warn" | "err">("ok");');
    expect(quoteClient).not.toContain('savedMsg.includes("failed")');
    // PFR-AH4 RESTATED — the import gained two names, and the pin asserts the parts rather than
    // the whole line so a later addition to the same import cannot break it again. What it owns is
    // unchanged: the builder reads its outcome vocabulary from the ONE shared module.
    // The two additions are the amber sentence for the partner-default-tiers save (the last place
    // on this screen that printed `e.message` raw) and the shared tone type it now renders with.
    for (const name of ["classifySaveError", "refusalMessage", "UNCONFIRMED_QUOTATION_SAVE",
      "UNCONFIRMED_TEMPLATE_SAVE", "UNCONFIRMED_PARTNER_TIERS", "type ScreenTone"]) {
      expect(quoteClient, `${name} comes from the shared module`)
        .toMatch(new RegExp(`import \\{[^}]*\\b${name.replace(" ", "\\s")}\\b[^}]*\\} from "@/lib/ui/saveOutcome";`));
    }
  });

  it("an unconfirmed save shows the amber sentence, a refusal shows the server's own", () => {
    expect(quoteClient).toContain('setSavedTone(refused ? "err" : "warn");');
    expect(quoteClient).toContain("setSavedMsg(refused ? `Save failed: ${refusalMessage(e)}` : UNCONFIRMED_QUOTATION_SAVE);");
  });

  it("an unconfirmed save does NOT navigate away from the builder", () => {
    // The push lives inside the try, AFTER the awaited save resolved. Nothing in the catch
    // navigates, so an unanswered save leaves the operator on their work.
    const catchStart = quoteClient.indexOf("} catch (e) {", quoteClient.indexOf("async function onSave()"));
    const catchEnd = quoteClient.indexOf("} finally {", catchStart);
    const catchBody = quoteClient.slice(catchStart, catchEnd);
    expect(catchBody).not.toContain("router.push");
    expect(catchBody).toContain("UNCONFIRMED_QUOTATION_SAVE");
    // …and the success path still does navigate
    expect(quoteClient).toContain('router.push("/quotations");');
  });

  it("the three tones render as three colours AND three glyphs, in a durable live region", () => {
    expect(quoteClient).toContain('savedTone === "err"');
    expect(quoteClient).toContain('savedTone === "warn"');
    expect(quoteClient).toContain("border-amber-300 bg-amber-50 text-amber-800");
    // colour alone is not a channel: red-800 and amber-800 on near-white are the same hue family
    expect(quoteClient).toContain('{savedTone === "err" ? "⛔ " : savedTone === "warn" ? "⚠️ " : ""}');
    // the region is mounted always and starts empty, or the announcement is swallowed
    expect(quoteClient).toContain('<div className="w-full" role="status" aria-live="polite" aria-atomic="true">');
  });

  it("the OTHER caller of saveQuotation cannot print the internal marker", () => {
    // /quote/multi calls the same action, so it sees the same refusals the builder does.
    // A-008 QUOTE-01 RESTATED — the import line gained `asRefusal`, because the action now RETURNS
    // its refusal and this screen re-throws it locally. Pinned member by member instead of as one
    // string, so the guarantee (the tone comes from the shared vocabulary, never from the text)
    // survives the next member somebody adds.
    for (const named of ["classifySaveError", "refusalMessage", "UNCONFIRMED_QUOTATION_SAVE"])
      expect(multiQuote, `${named} comes from the shared vocabulary`)
        .toMatch(new RegExp(`import \\{[^}]*\\b${named}\\b[^}]*\\} from "@/lib/ui/saveOutcome";`));
    expect(multiQuote).toContain('const refused = classifySaveError(e) === "refused";');
    expect(multiQuote).toContain("setMsg(refused ? refusalMessage(e) : UNCONFIRMED_QUOTATION_SAVE);");
    expect(multiQuote).not.toContain('setMsg(e instanceof Error ? e.message : "Error")');
  });

  it("A-008 QUOTE-01 INVERTED — quote save refusals are RETURNED, not marked server-side", () => {
    // W3-002-A marked them so the builder could show a decision red. The intent was right and the
    // transport was not: Next replaces a THROWN server-action message in a production build with
    // generic page text plus a digest, so the marker never arrived and every one of these was
    // painted amber instead. The old claim is replaced by its opposite rather than deleted.
    expect(quoteActions).toContain('import { type SaveResult, saved, deny } from "@/lib/ui/saveResult";');
    expect(quoteActions).toContain('return deny("NOT_PERMITTED", QUOTATION_PARTNER_OTHER_OFFICE);');
    expect(quoteActions).toContain("const decided = classifyQuotationSaveError(error);");
    // Scoped to the two quotation saves on purpose: `saveTemplate` still carries that exact line,
    // byte for byte, because it is QUOTE-02's and this slice did not touch it. A file-wide ban
    // would have been a claim about the templates that is not true yet.
    const saveBody = (fn: string) => {
      const from = quoteActions.indexOf(`export async function ${fn}(`);
      const next = quoteActions.indexOf("\nexport async function ", from + 1);
      return quoteActions.slice(from, next < 0 ? quoteActions.length : next);
    };
    for (const fn of ["saveQuotation", "saveQuotationVersion", "saveTemplate", "recalcTemplate"])
      expect(saveBody(fn), `${fn}: the marked insert-refusal is gone`)
        .not.toContain("throw new Error(refuse(safeDatabaseMessage(error.message)));");
    // A-008 QUOTE-02 INVERTED — this used to add "…and saveTemplate still has it, untouched", and
    // to require the old import. QUOTE-02 converted the template paths, so the whole vocabulary is
    // gone from the file. Stated as the stronger fact rather than dropped.
    expect(quoteActions, "the marked-refusal import is gone")
      .not.toContain('import { refuse, asRefusal, safeDatabaseMessage } from "@/lib/ui/saveOutcome";');
    expect(quoteActions).not.toMatch(/\brefuse\(|asRefusal|safeDatabaseMessage/);
  });

  it("A-008 QUOTE-01 INVERTED — the shared preamble RETURNS both of its decisions", () => {
    // `assertCanApproveSaleRanges` is reachable from the normal UI: the payload carries saleRanges
    // for any role, so a Supervisor pressing "Save new version" on an approved quotation hits it.
    // Unmarked it read as amber "may already be saved" — false, and it hid the actual reason.
    // Marking it did not fix that; RETURNING it does.
    expect(quoteActions).toContain("async function quotationSaveContext(snapshot: unknown): Promise<{ ok: true; ctx: QuoteCtx } | QuotationSaveRefusal> {");
    expect(quoteActions).toContain('return deny("NOT_PERMITTED", quotationContextRefusalText(e));');
    expect(quoteActions).toContain("assertCanApproveSaleRanges(ctx.role, snapshot);");
    expect(quoteActions, "the Finance gate is asked, not thrown").toContain("const author = checkQuotationAuthor(ctx.role);");
    // both save paths go through it
    expect((quoteActions.match(/await quotationSaveContext\(input\.snapshot\)/g) ?? []).length).toBe(2);
    // A-008 QUOTE-02 INVERTED — `asRefusal` survived for the two TEMPLATE paths; they now have
    // their own returning preamble, so it survives nowhere in this file.
    expect(quoteActions).not.toContain("throw asRefusal(e);");
    expect(quoteActions).toContain("async function templateSaveContext(): Promise<{ ok: true; ctx: QuoteCtx } | TemplateSaveRefusal> {");
    expect(quoteActions).toContain('return deny("NOT_PERMITTED", templateContextRefusalText(e));');
  });

  it("A-008 QUOTE-02 — template saves ANSWER, and the history-insert failure is STILL not a refusal", () => {
    // The second half of this pin is the one that matters, and it is unchanged in substance: `e2`
    // runs AFTER the template row is updated, so calling it a refusal would claim, falsely, that
    // nothing was written — and send the operator to recalculate a third time. QUOTE-02 converted
    // the two refusals above it and deliberately left this one an unmarked throw, which the
    // builder still reads as amber. What changed is only that its Error no longer carries the
    // driver's own sentence.
    expect(quoteActions).toContain("const named = checkTemplateName(input.name);");
    expect(quoteActions).toContain("if (named) return named;");
    expect(quoteActions).toContain('return deny("NOT_PERMITTED", TEMPLATE_NOT_FOUND_OR_PERMITTED);');
    expect(quoteActions).toContain("if (e2) throw templateHistoryUnconfirmed();");
    expect(quoteActions, "and it is never classified by code")
      .not.toMatch(/classifyTemplateSaveError\(e2\)/);
  });

  it("a template failure names Templates, never the quotations list", () => {
    expect(quoteClient).toContain("UNCONFIRMED_TEMPLATE_SAVE");
    expect(quoteClient).toContain("setSavedMsg(refused ? `Template save failed: ${refusalMessage(e)}` : UNCONFIRMED_TEMPLATE_SAVE);");
  });

  it("revalidatePath('/quotations') is deliberately KEPT in this slice", () => {
    // Removing it is not provably safe for the quotations list here; the honest classification is
    // the fix. Pinned so a later slice removes it on purpose, with its own evidence.
    expect(quoteActions).toContain('revalidatePath("/quotations");');
  });

  it("changes no pricing arithmetic and no snapshot content", () => {
    // The snapshot is still assembled from the same fields, and this slice adds no money math.
    expect(quoteClient).toContain("savedAt: new Date().toISOString(),");
    expect(quoteActions).toContain("stampSaleRangesApproval(withQuoteNumber(normalizeSnapshotDuration(input.snapshot, duration.tourDuration), numbering.quotation)");
    expect(quoteActions).toContain("const version = nextVersion((chain ?? []).map((r) => Number(r.version)));");
  });
});

describe("W3-002/004-A — nothing outside the save path moved", () => {
  it("the reservation detail page keeps its direct-only guard, so quote pages still issue no extra query", () => {
    // W3-002/004-A cares that the quote path stays query-free, not that the batch has exactly two
    // entries. The typical-meal quick-add added a third read INSIDE the same guard; the title and
    // the pin now say that, rather than claiming the page is untouched when it is not.
    expect(detailPage).toContain("const [{ data: directSuppliers }, { data: directCatalog }, { data: directMealLabels }] = direct");
    expect(detailPage).toContain(": [{ data: null }, { data: null }, { data: null }];");
  });

  it("the PR #77 supplier picker survives unchanged", () => {
    expect(panel).toContain("props.suppliers.filter((s) => s.active || s.id === d.supplierId)");
    expect(panel).toContain("supplierPool.filter((s) => s.category === cat || s.id === d.supplierId)");
    expect(panel).toContain('aria-describedby={pickerEmpty ? "direct-supplier-empty" : undefined}');
    expect(panel).toContain("No payable suppliers registered for ${supplierBucketLabel(d.category)} yet.");
    expect(panel).toContain('<Link href="/suppliers"');
    expect(panel).toContain('const hotelBucket = supplierFilterCategory(d.category) === "hotel";');
  });

  it("no migration is referenced, and the reserved numbers are not claimed", () => {
    for (const src of [lineActions, panel, quoteActions, quoteClient]) {
      expect(src).not.toContain("supabase/migrations");
      expect(src).not.toContain("0079");
      expect(src).not.toContain("0080");
    }
  });

  it("no security drift and no admin client", () => {
    for (const src of [lineActions, panel, quoteActions, quoteClient]) {
      const low = src.toLowerCase();
      for (const banned of ["create policy", "alter policy", "drop policy", "alter table", "grant ", "revoke ", "service_role", "createadminclient"]) {
        expect(low, banned).not.toContain(banned);
      }
    }
  });
});
