// A11Y-DIRECT-SERVICE-MSG-TONE — the direct-services message box speaks in three tones (red
// refusal / amber unconfirmed / neutral hint). A screen-reader user gets neither the colour nor the
// glyph, so the tone must also choose the ANNOUNCEMENT CHANNEL. Before this slice every message —
// including a catalog prefill note about a currency — went out through one hardcoded
// `role="alert"`, which meant a benign hint interrupted like a failure and wore the amber that this
// panel reserves for "your save may already be on the reservation".
//
// Source-pinned, per the repo's structural-guard convention: this is render-shape and channel
// wiring, and the pins name the failure each one prevents.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (...p: string[]) => readFileSync(join(process.cwd(), "src", ...p), "utf8");
const PANEL = read("app", "reservations", "[id]", "DirectServicesPanel.tsx");

/** The panel body from the shared message element down to the end — every live region lives here. */
const RENDER = PANEL.slice(PANEL.indexOf("const msgAssertive ="));

describe("A11Y — the tone chooses the channel, not one channel for everything", () => {
  it("isolates a real region to inspect (the slice can never go vacuous)", () => {
    expect(PANEL.indexOf("const msgAssertive =")).toBeGreaterThan(-1);
    expect(RENDER.length).toBeGreaterThan(400);
  });

  it("derives assertiveness from the tone, and says WHY amber is assertive too", () => {
    expect(PANEL).toContain("const MSG_ASSERTIVE = (isErr: boolean, isWarn: boolean) => isErr || isWarn;");
    expect(PANEL).toContain("const msgAssertive = MSG_ASSERTIVE(msgErr, msgWarn);");
    // NB deliberately no assertions on comment prose here: the sibling suite strips comments before
    // pinning, and a guard that fails on a reworded sentence is a guard someone deletes.
  });

  it("no message box is hardcoded to alert any more — the old fixed channel is gone", () => {
    expect(PANEL).not.toContain('{msg && <div role="alert"');
    expect(PANEL).not.toContain('{msg && editingId === null && <div role="alert"');
  });

  it("routes the SAME visible box into an assertive or a polite region by tone", () => {
    // one element, so the box can never drift between the two channels
    expect(PANEL).toContain("const msgBox = msg ? (");
    // editor location
    expect(RENDER).toContain('<div role="alert" aria-live="assertive" aria-atomic="true">{msgAssertive ? msgBox : null}</div>');
    expect(RENDER).toContain('<div role="status" aria-live="polite" aria-atomic="true">{msgAssertive ? null : msgBox}</div>');
    // below-table location — the exact complement of the editor, so every state renders somewhere
    expect(RENDER).toContain('<div role="alert" aria-live="assertive" aria-atomic="true">{!editorOpen && msgAssertive ? msgBox : null}</div>');
    expect(RENDER).toContain('<div role="status" aria-live="polite" aria-atomic="true">{!editorOpen && !msgAssertive ? msgBox : null}</div>');
  });

  it("mounts the section-level live regions up-front and empty, so none announces its own arrival", () => {
    // Every live region in the panel, enumerated so this can never decay into a magic number:
    //   assertive (2) - the editor message slot, and the below-table message slot.
    //   polite    (6) - those same two slots, the Pack C success region, and the three added by
    //                   A11Y round 2: the locked notice, the empty supplier picker, and the
    //                   sr-only in-flight "working" region.
    // The character class after `aria-atomic` deliberately also matches a region that carries a
    // className: a pin that silently stopped counting a region because someone appended an
    // attribute would be worse than no pin at all.
    // NB the pair INSIDE the editor is mounted with the editor, not always - that limitation is
    // recorded in the panel beside the section-level pair and is not closed by this slice.
    const alertRegions = PANEL.match(/<div role="alert" aria-live="assertive" aria-atomic="true"[ >]/g) ?? [];
    const politeRegions = PANEL.match(/<div role="status" aria-live="polite" aria-atomic="true"[ >]/g) ?? [];
    expect(alertRegions).toHaveLength(2);
    expect(politeRegions).toHaveLength(6);
    // the region wrapper must NOT itself be behind `msg &&` — that is the trap being closed
    expect(PANEL).not.toMatch(/\{msg && <div role="(alert|status)"/);
  });

  it("keeps the two channels mutually exclusive, so nothing is announced twice", () => {
    // the assertive slot takes `msgAssertive`, the polite slot takes its exact negation
    expect(RENDER).toContain("{msgAssertive ? msgBox : null}");
    expect(RENDER).toContain("{msgAssertive ? null : msgBox}");
    expect(RENDER).toContain("{!editorOpen && msgAssertive ? msgBox : null}");
    expect(RENDER).toContain("{!editorOpen && !msgAssertive ? msgBox : null}");
  });
});

describe("A11Y — a catalog prefill hint is neutral and polite, not a warning", () => {
  it("the quick-pick hints clear BOTH loud tones", () => {
    // CRLF-tolerant: the two lines must sit together, in this order, in applyPick
    expect(PANEL).toMatch(/setMsgErr\(false\); setMsgWarn\(false\);\s*\r?\n\s*setMsg\(hints\.length \? hints\.join\(" "\) : null\);/);
  });

  it("the old amber-for-hints wiring is gone", () => {
    expect(PANEL).not.toContain("setMsgWarn(hints.length > 0)");
    expect(PANEL).not.toContain("setMsgWarn(hints.length");
  });

  it("still never inherits the red of a refusal left in the box", () => {
    const pick = PANEL.slice(PANEL.indexOf("function applyPick("), PANEL.indexOf("async function save()"));
    expect(pick).toContain("setMsgErr(false)");
    expect(pick).not.toContain("setMsgErr(true)");
  });

  it("the neutral slate tone is a REACHED state, not a dead default", () => {
    expect(PANEL).toContain('"border-slate-300 bg-slate-50 text-slate-700"');
    // reached because applyPick is the one caller that sets neither loud flag
    const pick = PANEL.slice(PANEL.indexOf("function applyPick("), PANEL.indexOf("async function save()"));
    expect(pick).toContain("setMsgErr(false); setMsgWarn(false);");
  });
});

describe("A11Y — the loud tones and the success channel are unchanged", () => {
  it("a refusal is still red, and a validation refusal still never sets amber", () => {
    expect(PANEL).toContain("if (problem) { setMsg(problem); setMsgErr(true); setMsgWarn(false); return; }");
    expect(PANEL).toContain("setMsgErr(refused);");
    expect(PANEL).toContain("setMsgWarn(!refused);");
  });

  it("the green success line stays polite and stays always-mounted (Pack C guarantee)", () => {
    expect(PANEL).toContain('<div role="status" aria-live="polite" aria-atomic="true">');
    expect(PANEL).toContain("{ok && editingId === null && (");
    expect(PANEL).toContain("border-emerald-300 bg-emerald-50");
  });

  it("no message wiring reads a raw error or a database string", () => {
    expect(PANEL).not.toContain("setMsg(e instanceof Error ? e.message : String(e));");
    expect(PANEL).toContain("classifySaveError");
    expect(PANEL).toContain("safeDatabaseMessage");
  });

  it("this slice touches nothing outside the panel — no server action, no DB, no policy", () => {
    // NB deliberately not "policy"/"grant" as bare words — the panel's own prose explains that it
    // sanitises database text so an operator never reads "a policy or constraint name", and a guard
    // that trips on a comment is a guard someone deletes.
    for (const forbidden of ["supabase", "createClient", ".insert(", ".upsert(", "service_role", "createAdminClient"]) {
      expect(PANEL, `panel must not contain "${forbidden}"`).not.toContain(forbidden);
    }
  });
});

describe("A11Y review round — the three findings fixed in-scope", () => {
  it("the message regions are the exact COMPLEMENT of the editor, so no state renders it nowhere", () => {
    // `locked` is time-based; a refresh during a hanging save can flip it while the editor is open.
    // Gating the outer regions on `editingId === null` alone left `locked && editingId !== null`
    // covered by neither pair, and the unconfirmed line - the one whose loss costs a duplicate -
    // rendered nowhere at all.
    expect(PANEL).toContain("const editorOpen = !props.locked && editingId !== null;");
    expect(PANEL).toContain("{!editorOpen && msgAssertive ? msgBox : null}");
    expect(PANEL).toContain("{!editorOpen && !msgAssertive ? msgBox : null}");
    // the editor block itself must still use that same condition, or the two can drift apart
    expect(PANEL).toContain("{!props.locked && editingId !== null && (");
    // the old gate is gone from the message regions
    expect(PANEL).not.toContain('aria-atomic="true">{editingId === null && msgAssertive');
    expect(PANEL).not.toContain('aria-atomic="true">{editingId === null && !msgAssertive');
  });

  it("a prefill hint can never EVICT a refusal or an unconfirmed warning", () => {
    // arrowing the closed catalog <select> fires change on every keypress; a hint-less row used to
    // wipe the outcome, and a live region does not announce a removal, so it went silently
    const pick = PANEL.slice(PANEL.indexOf("function applyPick("), PANEL.indexOf("async function save()"));
    // ONLY the silent case is held back: a row with nothing to say cannot wipe an outcome, but a
    // row that DOES have something to say still replaces the box - that replacement is announced.
    // ROUND 3 reversed the round-1 narrowing. A CLOSED native <select> fires `change` on every
    // arrow key and every type-ahead letter, so arrowing PAST a row is not a deliberate pick at
    // all - and under the narrow guard one incidental arrow key deleted the "may already be on the
    // reservation" sentence, the only thing on screen stopping a duplicate service line, and put a
    // polite currency note in its place. The cost of widening is disclosed in the panel: while an
    // outcome is showing, a prefill hint is suppressed.
    expect(pick).toContain("if (msgErr || msgWarn) return;");
    expect(pick).not.toContain("if (hints.length === 0 && (msgErr || msgWarn)) return;");
    // the guard must sit BEFORE the message is written, and AFTER the draft prefill, which still runs
    expect(pick.indexOf("if (msgErr || msgWarn) return;")).toBeLessThan(pick.indexOf("setMsg(hints.length"));
    expect(pick.indexOf("setD((p) => ({")).toBeLessThan(pick.indexOf("if (msgErr || msgWarn) return;"));
  });

  it("red and amber are distinguishable WITHOUT colour and WITHOUT emoji speech", () => {
    // both tones interrupt, so the channel cannot tell them apart; eSpeak-NG drops the glyphs
    expect(PANEL).toContain('const MSG_SR_PREFIX = (isErr: boolean, isWarn: boolean) => (isErr ? "Refused. " : isWarn ? "Not confirmed. " : "");');
    expect(PANEL).toContain('<span className="sr-only">{MSG_SR_PREFIX(msgErr, msgWarn)}</span>');
    // the glyph is decoration once a word carries the meaning
    expect(PANEL).toContain('<span aria-hidden="true">{MSG_GLYPH(msgErr, msgWarn)}</span>');
    // the neutral tone deliberately gets no word - politeness is its signal
    expect(PANEL).toMatch(/isWarn \? "Not confirmed\. " : ""/);
  });
});

describe("A11Y round 2 - the announcement gaps the second review pass found", () => {
  it("an identical message repeated is still announced (WCAG 4.1.3)", () => {
    // `setMsg(x)` while the state already holds x is a no-op in React, so the DOM never mutates
    // and a live region has nothing to announce. The client-side validation refusal returns EARLY,
    // above save()'s `setMsg(null)` reset, so pressing Add twice with the same empty name spoke
    // once and then went silent while the button stayed enabled and the screen did not move.
    expect(PANEL).toContain("const [msgState, setMsgState] = useState<{ text: string | null; seq: number }>({ text: null, seq: 0 });");
    expect(PANEL).toContain("const msg = msgState.text;");
    expect(PANEL).toContain("const setMsg = (text: string | null) => setMsgState((prev) => ({ text, seq: prev.seq + 1 }));");
    // the nonce is worth nothing unless the rendered element actually carries it
    expect(PANEL).toContain("<div key={msgState.seq} className={");
    // call sites keep the plain setMsg(value) shape - three test files pin them
    expect(PANEL).toContain("if (problem) { setMsg(problem); setMsgErr(true); setMsgWarn(false); return; }");
    expect(PANEL).toContain("setBusy(true); setMsg(null); setOk(null);");
    // `ok` deliberately gets NO nonce: every path that sets it crosses setOk(null) first
    expect(PANEL).toContain("const [ok, setOk] = useState<string | null>(null);");
  });

  it("the in-flight save and cancel are no longer silent", () => {
    expect(PANEL).toContain("aria-busy={busy}");
    expect(PANEL).toContain('<div role="status" aria-live="polite" aria-atomic="true" className="sr-only">{busy ? ');
    // polite on purpose: a refusal arriving after it must still interrupt it
    expect(PANEL).not.toContain('<div role="alert" aria-live="assertive" aria-atomic="true" className="sr-only">');
  });

  it("the empty supplier picker and the lock are ANNOUNCED, not only drawn", () => {
    // The locked notice keeps the round-2 shape: its text is static, so wrapping it is safe.
    expect(PANEL).toMatch(/<div role="status" aria-live="polite" aria-atomic="true">\s*\r?\n\s*\{props\.locked && <p /);
    // The picker explanation does NOT: round 2 put the whole ~60-word paragraph in an aria-atomic
    // region, and because it interpolates the search term every keystroke re-spoke all of it.
    // Round 3 announces a short summary keyed on the REASON and leaves the paragraph on screen.
    expect(PANEL).toContain('<div role="status" aria-live="polite" aria-atomic="true" className="sr-only">{pickerEmptySummary}</div>');
    expect(PANEL).toContain("const pickerEmptySummary = !pickerEmpty");
    // the summary must not echo the search term - that is the whole point
    const summaryBlock = PANEL.slice(PANEL.indexOf("const pickerEmptySummary ="), PANEL.indexOf("const active ="));
    expect(summaryBlock).not.toContain("supplierSearchTerm");
    // the on-focus path is untouched - two other suites pin this exact attribute
    expect(PANEL).toContain('aria-describedby={pickerEmpty ? "direct-supplier-empty" : undefined}');
    expect(PANEL).toContain('id="direct-supplier-empty"');
  });

  it("required fields say so to assistive tech, including the CONDITIONAL one", () => {
    expect(PANEL).toContain('aria-required="true"');
    expect(PANEL).toContain("aria-required={lineTotal(d.costBasis, d.costQty, d.costUnitPrice) > 0}");
    // exposed as a STATE, never by rewriting the accessible name: a name changed after mount is
    // not reliably re-announced, the same trap the fixed region roles are built around
    expect(PANEL).toContain('aria-label="Supplier"');
  });

  it("the computed line totals are tied to the fields that produce them", () => {
    expect(PANEL).toContain('<span id="direct-sale-total"');
    expect(PANEL).toContain('<span id="direct-cost-total"');
    expect(PANEL.match(/aria-describedby="direct-sale-total"/g) ?? []).toHaveLength(2);
    expect(PANEL.match(/aria-describedby="direct-cost-total"/g) ?? []).toHaveLength(2);
  });

  it("the verify-the-list line is shown under a SAVE only, never under a CANCEL", () => {
    // SAVED_BUT_VERIFY_LIST reads "If you do not see it in the list above, reload the page - do
    // not add it again". After a CANCEL that is exactly backwards: not seeing the line in the
    // active list IS the success condition, and the operator never added anything. The green box
    // is aria-atomic, so a screen-reader operator heard only that contradiction.
    expect(PANEL).toContain("const [okVerify, setOkVerify] = useState(false);");
    expect(PANEL).toContain('{okVerify && <span className="mt-1 block font-normal text-emerald-900">{SAVED_BUT_VERIFY_LIST}</span>}');
    expect(PANEL).toContain("setOkVerify(true);");
    expect(PANEL).toContain("setOkVerify(false); setOk(");
    // the pinned success sentences themselves are untouched
    expect(PANEL).toContain('else setOk(isNew ? "Service added." : "Service saved.");');
  });

  it("the row actions and the irreversible confirm name the line they act on", () => {
    expect(PANEL).toContain("aria-label={`edit ${l.name}`}");
    expect(PANEL).toContain("aria-label={`cancel ${l.name}`}");
    expect(PANEL).toContain('window.confirm(`Cancel the service line "${props.lines.find((x) => x.id === id)?.name ?? "this service"}"?');
    expect(PANEL).not.toContain('window.confirm("Cancel this service line?');
  });

  it("round 2 is still app-only - no server action, no DB, no policy, no migration", () => {
    for (const forbidden of ["supabase", "createClient", ".insert(", ".upsert(", "service_role", "createAdminClient"]) {
      expect(PANEL, `panel must not contain "${forbidden}"`).not.toContain(forbidden);
    }
  });
});

describe("A11Y round 3 - the keyboard and contrast passes, and one round-2 regression", () => {
  it("the empty-picker announcement no longer floods on every keystroke", () => {
    // Round 2 regression, found by the keyboard lens: the paragraph interpolates the search term
    // and sat inside an aria-atomic polite region, so typing "Marriott" re-spoke ~60 words eight
    // times over the operator's own typing echo. The summary is keyed on the reason instead.
    expect(PANEL).toContain('<div role="status" aria-live="polite" aria-atomic="true" className="sr-only">{pickerEmptySummary}</div>');
    expect(PANEL).toContain('"No supplier matches your search."');
    expect(PANEL).toContain('"No payable suppliers are registered yet."');
    // the long paragraph is OUT of the live region but still on screen and still described
    expect(PANEL).toContain('id="direct-supplier-empty"');
    expect(PANEL).toContain('aria-describedby={pickerEmpty ? "direct-supplier-empty" : undefined}');
    expect(PANEL).not.toMatch(/aria-atomic="true">\s*\r?\n\s*\{pickerEmpty && \(/);
  });

  it("an arrow key on the catalog select can never delete the anti-duplicate sentence", () => {
    const pick = PANEL.slice(PANEL.indexOf("function applyPick("), PANEL.indexOf("async function save()"));
    expect(pick).toContain("if (msgErr || msgWarn) return;");
    expect(pick).not.toContain("if (hints.length === 0 && (msgErr || msgWarn)) return;");
  });

  it("the decorative multiplication glyphs are hidden from the reading order", () => {
    // two of them, one per money block; they sit between two inputs and mean nothing spoken
    expect(PANEL.match(/<span aria-hidden="true" className="text-slate-400">/g) ?? []).toHaveLength(2);
    expect(PANEL).not.toContain('<span className="text-slate-400">');
  });

  it("the sale and net-cost blocks are named groups, not two similar piles of fields", () => {
    expect(PANEL).toContain('<div role="group" aria-labelledby="direct-sale-heading"');
    expect(PANEL).toContain('<div role="group" aria-labelledby="direct-cost-heading"');
    expect(PANEL).toContain('<div id="direct-sale-heading"');
    expect(PANEL).toContain('<div id="direct-cost-heading"');
  });

  it("round 3 is still app-only - no server action, no DB, no policy, no migration", () => {
    for (const forbidden of ["supabase", "createClient", ".insert(", ".upsert(", "service_role", "createAdminClient"]) {
      expect(PANEL, `panel must not contain "${forbidden}"`).not.toContain(forbidden);
    }
  });
});

describe("A11Y round 4 - the error-identification pass, and the round-3 region that was not always mounted", () => {
  it("the empty-picker region really is mounted for the life of the panel, not the editor", () => {
    // ROUND 3 GOT THIS WRONG and this suite certified the mistake: the region sat inside the editor
    // grid while its comment - and the census below - called it always-mounted. A new line starts
    // with category "other", so on a tenant with nothing filed under Other the region appeared
    // ALREADY holding its sentence, which several screen readers treat as initial content and never
    // announce. Position is the whole fix, so position is what this pins.
    const regionAt = PANEL.indexOf('className="sr-only">{pickerEmptySummary}</div>');
    const editorOpensAt = PANEL.indexOf("{!props.locked && editingId !== null && (");
    const successBlockAt = PANEL.indexOf("{ok && editingId === null && (");
    expect(regionAt).toBeGreaterThan(-1);
    expect(editorOpensAt).toBeGreaterThan(-1);
    expect(successBlockAt).toBeGreaterThan(-1);
    // after the section-level success block => after the editor block has closed
    expect(regionAt).toBeGreaterThan(successBlockAt);
    expect(regionAt).toBeGreaterThan(editorOpensAt);
    // and the VALUE now carries the "is there even an editor" condition, since the region no longer does
    expect(PANEL).toContain("const pickerEmptySummary = !pickerEmpty || props.locked || editingId === null");
  });

  it("the quantity fields stop announcing a minimum the validator refuses", () => {
    // NVDA and JAWS speak a spin button's min. `min={0}` said zero was acceptable while
    // validateServiceLineDraft requires greater than zero, and there is no <form> to enforce it -
    // the only instruction available before pressing Add was wrong.
    expect(PANEL).toContain('<input type="number" min={1} value={d.sellQty}');
    expect(PANEL).toContain('<input type="number" min={1} value={d.costQty}');
    // the unit prices keep min={0} - zero IS valid there
    expect(PANEL).toContain('<input type="number" min={0} step="0.01" value={d.sellUnitPrice}');
    expect(PANEL).toContain('<input type="number" min={0} step="0.01" value={d.costUnitPrice}');
  });

  it("the refusal names a field that exists in the accessibility tree", () => {
    // the validator says "Sale: per-person quantity must be greater than zero." while the field
    // announced as "Sale: number of people" - no control by that name was in the form-field list
    expect(PANEL).toContain('aria-label="Sale: per-person quantity"');
    expect(PANEL).toContain('aria-label="Net cost: per-person quantity"');
    expect(PANEL).not.toContain('aria-label="Sale: number of people"');
    expect(PANEL).not.toContain('aria-label="Net cost: number of people"');
    // `title` lost to aria-label for the name and only produced a conflicting mouse tooltip
    expect(PANEL).not.toContain('title="people"');
  });

  it("the supplier cluster is a named group, so 'show all' is not contextless", () => {
    expect(PANEL).toContain('<div role="group" aria-labelledby="direct-supplier-heading" className="sm:col-span-2">');
    expect(PANEL).toContain('<span id="direct-supplier-heading"');
    // the select's own pinned name is deliberately untouched - a name changed after mount is the
    // thing round 2 avoided; the group heading delivers the conditional instruction instead
    expect(PANEL).toContain('aria-label="Supplier"');
  });

  it("the computed totals have a NAME, not just an equals sign", () => {
    expect(PANEL).toContain('<span className="sr-only">Sale line total: </span>');
    expect(PANEL).toContain('<span className="sr-only">Net cost line total: </span>');
    expect(PANEL).toContain('<span aria-hidden="true">= </span>');
    // the ids four inputs point at must survive the nesting
    expect(PANEL).toContain('<span id="direct-sale-total"');
    expect(PANEL).toContain('<span id="direct-cost-total"');
  });

  it("the quick-pick says that it REPLACES typed work", () => {
    expect(PANEL).toContain('<span id="direct-quickpick-note" className="sr-only">');
    expect(PANEL).toContain('aria-describedby="direct-quickpick-note"');
  });

  it("round 4 is still app-only - no server action, no DB, no policy, no migration", () => {
    for (const forbidden of ["supabase", "createClient", ".insert(", ".upsert(", "service_role", "createAdminClient"]) {
      expect(PANEL, `panel must not contain "${forbidden}"`).not.toContain(forbidden);
    }
  });
});

describe("A11Y round 5 - the instructions that lived only in a placeholder, or nowhere", () => {
  it("the supplier search says what it matches and how wide it reaches", () => {
    // The placeholder was the only visible instruction and it vanishes on the first keystroke.
    // Nothing said the box matches name AND city, and only inside the current category unless
    // "show all" is on - which is exactly why an operator can type a supplier they know exists
    // and get an empty list back.
    expect(PANEL).toContain('<span id="direct-supplier-search-note" className="sr-only">');
    expect(PANEL).toContain('aria-describedby="direct-supplier-search-note"');
  });

  it("the price-basis selects warn that 'total' REMOVES the quantity field", () => {
    // choosing total unmounts the qty input; a sighted operator watches it go, a screen-reader
    // operator finds a field missing on the next tab with nothing having been said
    expect(PANEL).toContain('<span id="direct-basis-note" className="sr-only">');
    // both selects share the one note
    expect(PANEL.match(/aria-describedby="direct-basis-note"/g) ?? []).toHaveLength(2);
    expect(PANEL).toContain('aria-label="Sale price basis" aria-describedby="direct-basis-note"');
    expect(PANEL).toContain('aria-label="Net cost basis" aria-describedby="direct-basis-note"');
  });

  it("the Note field states that it is optional outside the placeholder", () => {
    expect(PANEL).toContain('<span id="direct-note-optional" className="sr-only">Optional.</span>');
    expect(PANEL).toContain('aria-describedby="direct-note-optional"');
  });

  it("every aria-describedby in the panel points at an id that actually exists", () => {
    // a dangling reference is silently ignored by assistive tech, so it fails as quietly as
    // having written nothing at all - the one failure mode source pins can still catch
    const referenced = [...PANEL.matchAll(/aria-describedby="([^"{]+)"/g)].map((m) => m[1]);
    expect(referenced.length).toBeGreaterThan(5);
    for (const id of new Set(referenced)) {
      expect(PANEL, `aria-describedby="${id}" has no matching id=`).toContain(`id="${id}"`);
    }
  });

  it("round 5 is still app-only - no server action, no DB, no policy, no migration", () => {
    for (const forbidden of ["supabase", "createClient", ".insert(", ".upsert(", "service_role", "createAdminClient"]) {
      expect(PANEL, `panel must not contain "${forbidden}"`).not.toContain(forbidden);
    }
  });
});
