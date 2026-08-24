// COST-OFFICE-01 — CHANGING THE OFFICE ON A COST LINE STOPS EATING THE OPERATOR'S TYPING.
//
// THE FIELD REPORT (overnight operational regression). An operator edits the DESCRIPTION or the
// AMOUNT of an existing supplier cost line, does not save yet, then changes that row's OFFICE
// dropdown. The description or amount reverts to what the server last knew. The typing is gone,
// silently, and the screen shows a green "Office saved" message over the loss.
//
// THE CAUSE, one line, in `mergeCostLines`:
//
//     const unchanged = fingerprint(before) === fingerprint(server);
//     return unchanged ? mine : server;          // ← server moved ⇒ the WHOLE row is replaced
//
// The merge is ROW-GRAINED. It keeps the operator's copy of a row only when the server's copy of
// that row has not moved at all. The office dropdown writes `office_id` to the server and then
// refreshes, so the server's copy of THAT row HAS moved — and the merge therefore throws away the
// whole local row, including the two fields the server never heard about.
//
// The module's own doctrine is right and is not in question:
//     "THE SERVER OWNS THE ROW SET, THE OPERATOR OWNS THEIR UNSAVED EDITS."
// It was implemented at row granularity, which honours it only for rows nobody saved. The moment
// a single-field inline control saves anything on a row, the operator stops owning their edits on
// that same row. This slice makes the merge FIELD-grained, which is what the sentence already says.
//
// WHO ELSE HAS IT. Two controls save one field inline and then refresh: the OFFICE dropdown in the
// cost table and the VARIANCE REASON dropdown in the reconciliation table. Both are fixed by the
// same change, because both are the same merge. The `expected_amount` box in the reconciliation
// table is NOT affected — its `onBlur` calls `saveLine(lines[i])`, which sends the whole local row,
// so it SAVES the pending values rather than losing them. Category, description, amount, currency
// and status are local-only until Save; they are the victims here, never the trigger.
//
// WHY A FIELD-LEVEL MERGE AND NOT A BLOCK ON THE DROPDOWN. Both were on the table. Blocking the
// office change while the row is dirty needs new UI state, a new refusal surface and a new control
// the operator has to satisfy before doing something that has a correct automatic answer. The
// field-level merge is a change to ONE pure function, with no new state and no new interruption,
// and it fixes the variance-reason twin for free. It is the smaller change as well as the kinder
// one. What it does NOT do is guess in a conflict: if the server moved a field the operator was
// also editing, the SERVER still wins, because the server is the record.
//
// THE SECOND HALF, which the merge alone does not solve. After the fix the office is saved and the
// typing survives — but the operator has just been shown a success message, and may reasonably
// conclude the row is saved. It is not. So when the row still holds unsaved edits, the success
// sentence says so, in words.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  costRowsSignature, mergeCostLines, costRowDirtyFields, COST_COMPARE_FIELDS,
} from "../../lib/reservation/costLineSync";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
const raw = (...p: string[]): string => readFileSync(join(SRC, ...p), "utf8").replace(/\r\n/g, "\n");
/** Comment-stripped: a claim about SHIPPED CODE must never be satisfied by prose about it — and
 *  the header above quotes the defect verbatim. */
const strip = (s: string): string =>
  s.replace(/(^|[\s;{(=,])\/\/[^\n]*|\/\*[\s\S]*?\*\/|\{\/\*[\s\S]*?\*\/\}/gm, (m, lead) => (lead ?? ""));
const UI = ["app", "reservations", "[id]", "ReservationDetailClient.tsx"] as const;
const SYNC = ["lib", "reservation", "costLineSync.ts"] as const;
const ui = strip(raw(...UI));
const sync = strip(raw(...SYNC));

type Row = {
  id: string; supplier_id: string | null; office_id: string; category: string; description: string;
  amount: number; expected_amount: number; currency: string; status: string;
  cost_date: string | null; variance_reason: string | null;
};
/** The same shape `saveFeedbackDrb` uses, so the two files describe one contract. */
const row = (id: string, patch: Partial<Row> = {}): Row => ({
  id, supplier_id: null, office_id: "AZ", category: "hotel", description: `Cost ${id}`,
  amount: 100, expected_amount: 100, currency: "USD", status: "planned",
  cost_date: null, variance_reason: null, ...patch,
});

/* ═══════════ §1 — THE REPORTED BUG, EXECUTED ═══════════ */

describe("COST-OFFICE-01 §1 — an office change must not eat unsaved typing", () => {
  it("EXECUTED: description edited, office changed — the description survives", () => {
    // 1. the row on screen and on the server: description "Cost a", amount 100, office AZ
    const seed = [row("a")];
    // 2. the operator types a new description and does NOT save
    const local = [row("a", { description: "Kempinski Baku — 3 nights" })];
    // 3. the office dropdown saves office_id and the screen refreshes; the server now returns the
    //    row with the NEW office and the OLD description, because it never heard the typing
    const next = [row("a", { office_id: "GE" })];

    const merged = mergeCostLines(seed, local, next);
    expect(merged).toHaveLength(1);
    expect(merged[0].office_id, "the office change landed").toBe("GE");
    expect(merged[0].description, "and the unsaved description is still there")
      .toBe("Kempinski Baku — 3 nights");
  });

  it("EXECUTED: amount edited, office changed — the amount survives", () => {
    const merged = mergeCostLines(
      [row("a")],
      [row("a", { amount: 1450.5 })],
      [row("a", { office_id: "GE" })],
    );
    expect(merged[0].office_id).toBe("GE");
    expect(merged[0].amount, "the typed figure is not reverted to the stored one").toBe(1450.5);
  });

  it("EXECUTED: several fields dirty at once, all of them survive one office change", () => {
    const merged = mergeCostLines(
      [row("a")],
      [row("a", { description: "Sheki guide", amount: 240, currency: "AZN",
                  category: "guide", status: "confirmed" })],
      [row("a", { office_id: "GE" })],
    );
    expect(merged[0]).toMatchObject({
      office_id: "GE", description: "Sheki guide", amount: 240,
      currency: "AZN", category: "guide", status: "confirmed",
    });
  });

  it("EXECUTED: the same protection covers the VARIANCE REASON dropdown", () => {
    // The other inline single-field control. Same handler shape, same refresh, same merge.
    const merged = mergeCostLines(
      [row("a")],
      [row("a", { description: "Typed but not saved" })],
      [row("a", { variance_reason: "supplier_increase" })],
    );
    expect(merged[0].variance_reason).toBe("supplier_increase");
    expect(merged[0].description).toBe("Typed but not saved");
  });

  it("EXECUTED: a dirty row on the SAME screen is untouched by another row's office change", () => {
    const merged = mergeCostLines(
      [row("a"), row("b")],
      [row("a", { amount: 777 }), row("b", { description: "also typed" })],
      [row("a", { office_id: "GE" }), row("b")],
    );
    expect(merged.find((l) => l.id === "a")!.amount, "the changed row keeps its typing").toBe(777);
    expect(merged.find((l) => l.id === "a")!.office_id).toBe("GE");
    expect(merged.find((l) => l.id === "b")!.description, "and so does the untouched one")
      .toBe("also typed");
  });
});

/* ═══════════ §2 — THE MERGE STILL LETS THE SERVER BE THE RECORD ═══════════ */

describe("COST-OFFICE-01 §2 — the server still wins where it must", () => {
  it("EXECUTED: a field the server moved and the operator did NOT touch takes the server value", () => {
    const merged = mergeCostLines(
      [row("a")],
      [row("a", { description: "typed" })],
      [row("a", { amount: 999 })],                 // someone else changed the amount
    );
    expect(merged[0].amount, "the server's figure, not the stale local one").toBe(999);
    expect(merged[0].description, "…and the untouched typing still survives").toBe("typed");
  });

  it("EXECUTED: a CONFLICT — both moved the same field — resolves to the server", () => {
    // Not a guess and not a merge dialog. The server is the record, and silently keeping a local
    // value the server has contradicted would be the worse of the two failures on a money screen.
    const merged = mergeCostLines(
      [row("a")],
      [row("a", { amount: 500 })],                 // the operator typed 500
      [row("a", { amount: 999 })],                 // the server says 999
    );
    expect(merged[0].amount).toBe(999);
  });

  it("EXECUTED: a row new to the screen is taken whole, and a deleted row disappears", () => {
    expect(mergeCostLines([row("a")], [row("a")], [row("a"), row("new")]).map((l) => l.id))
      .toEqual(["a", "new"]);
    expect(mergeCostLines([row("a"), row("b")], [row("a"), row("b")], [row("a")]).map((l) => l.id))
      .toEqual(["a"]);
    // A row only the screen believes in is never invented back.
    expect(mergeCostLines([row("a")], [row("a"), row("ghost")], [row("a")]).map((l) => l.id))
      .toEqual(["a"]);
  });

  it("EXECUTED: a clean row is returned as the server's own object, so nothing re-renders for nothing", () => {
    const server = row("a");
    const merged = mergeCostLines([row("a")], [row("a")], [server]);
    expect(merged[0], "identity, not just equality").toBe(server);
  });

  it("EXECUTED: null and empty are the same fact, here as in the signature", () => {
    // `rowFingerprint` treats null/undefined/"" alike. If the merge disagreed with it, the screen
    // could decide a row CHANGED while the merge decided it had not — the two must not drift.
    const merged = mergeCostLines(
      [row("a", { variance_reason: null })],
      [row("a", { variance_reason: "" as unknown as null })],
      [row("a", { office_id: "GE", variance_reason: null })],
    );
    expect(merged[0].office_id).toBe("GE");
    expect(costRowsSignature([row("a", { variance_reason: null })]))
      .toBe(costRowsSignature([row("a", { variance_reason: undefined as unknown as null })]));
  });
});

/* ═══════════ §3 — THE DIRTY-FIELD HELPER, AND THE SENTENCE IT DRIVES ═══════════ */

describe("COST-OFFICE-01 §3 — the operator is told their other edits are still unsaved", () => {
  it("EXECUTED: costRowDirtyFields names exactly what the operator changed", () => {
    expect(costRowDirtyFields(row("a"), row("a"))).toEqual([]);
    expect(costRowDirtyFields(row("a"), row("a", { description: "x" }))).toEqual(["description"]);
    expect(costRowDirtyFields(row("a"), row("a", { amount: 5, currency: "EUR" })).sort())
      .toEqual(["amount", "currency"]);
    // `id` is identity, never an edit.
    expect(costRowDirtyFields(row("a"), { ...row("a"), id: "b" })).toEqual([]);
    // null vs "" vs undefined is not an edit, for the same reason as in §2.
    expect(costRowDirtyFields(row("a", { cost_date: null }),
                              row("a", { cost_date: "" as unknown as null }))).toEqual([]);
  });

  it("the office handler asks whether anything ELSE is dirty, and says so", () => {
    expect(ui, "the sentence exists and is authored")
      .toContain("export const COST_LINE_OTHER_EDITS_UNSAVED =");
    const sentence = raw(...UI).split("export const COST_LINE_OTHER_EDITS_UNSAVED =")[1]
      .split('";')[0];
    expect(sentence, "it must not claim the row is saved").not.toMatch(/row (is|was) saved/i);
    expect(sentence, "it names what is still unsaved").toContain("still unsaved");
    expect(sentence, "…and what to press").toContain("save");
    // Both inline single-field controls use it — leaving one out would teach the operator that
    // the warning is unreliable, which is worse than not having it.
    expect(ui.split("COST_LINE_OTHER_EDITS_UNSAVED").length - 1,
      "declared once, used by the office control and the variance control").toBe(3);
    // The handler reads the row's dirty fields against the SEED — the last thing the server said —
    // and drops the field it is itself saving, so "office" never counts as an unsaved edit.
    expect(ui).toContain("const seedRow = costSeed.find((s) => s.id === l.id);");
    expect(ui).toContain("costRowDirtyFields(seedRow, l).filter((f) => f !== \"office_id\")");
    expect(ui).toContain("costRowDirtyFields(seedRow, l).filter((f) => f !== \"variance_reason\")");
    expect(ui.split("const otherEdits =").length - 1, "one per inline single-field control").toBe(2);
  });

  it("the message only appears when something else really is dirty", () => {
    // A warning printed on every office change is a warning operators learn to ignore.
    const officeCell = ui.slice(ui.indexOf("Office saved for cost line"), ui.indexOf("Office saved for cost line") + 320);
    expect(officeCell, "it is a conditional, not a suffix on every success").toContain("otherEdits.length");
  });
});

/* ═══════════ §4 — NOTHING FROM #179 / #180 / #181 MOVED ═══════════ */

describe("COST-OFFICE-01 §4 — the protections already shipped are intact", () => {
  it("Add still writes nothing, and Cancel still has no write path", () => {
    expect(ui).toContain('const add = () => setCostDraft({ category: "other", office_id: r.office_id,');
    expect(ui).toContain("const cancelDraft = () => setCostDraft(null);");
    expect(ui, "the placeholder row is still gone").not.toContain('{ description: "New cost"');
  });

  it("Save still sends the LOCAL row, never a stale server copy", () => {
    // If the row editor ever read from `props.costs` instead of `lines`, the merge fix above would
    // preserve the typing on screen and then save the old value anyway.
    expect(ui).toContain("const res = await updateCostLine(l.id, r.id, { category: l.category, description: l.description,");
    expect(ui).toContain("<button onClick={() => saveLine(l)} disabled={busy || lock}");
    expect(ui, "and the row editor still reads the local table").toContain("{lines.map((l, i) => (");
  });

  it("the office write is still one narrow patch, and still reverts on a refusal", () => {
    expect(ui).toContain("const res = await updateCostLine(l.id, r.id, { office_id: next }, correctionReason());");
    expect(ui).toContain('if (res === "refused") setField(i, { office_id: prev });');
  });

  it("the merge is still the only place the table is re-seeded", () => {
    expect(ui).toContain("costRowsSignature(costSeed) !== costRowsSignature(incomingCosts)");
    expect(ui).toContain("setLines((current) => mergeCostLines(costSeed, current, incomingCosts));");
    expect(ui, "still no effect — an effect paints one frame of the stale table").not.toContain("useEffect");
  });

  it("the compare-field list is unchanged, so nothing silently stopped being watched", () => {
    for (const f of ["id", "supplier_id", "office_id", "category", "description",
      "amount", "expected_amount", "currency", "status", "cost_date", "variance_reason"])
      expect(COST_COMPARE_FIELDS as readonly string[], `${f} is still compared`).toContain(f);
    expect(COST_COMPARE_FIELDS).toHaveLength(11);
  });

  it("the sync module is still pure — no React, no router, no database", () => {
    for (const forbidden of ["react", "next/", "supabase", "useState", "router"])
      expect(sync.toLowerCase(), `costLineSync must not import ${forbidden}`).not.toContain(forbidden);
  });
});
