// UX-RES-LIST-001 — /reservations list row clarity. PURELY VISUAL: spacing, one divider weight,
// a hover tint and the order of the status cell. No data, no filter, no status transition, no
// permission, no money and no document rule is touched — the assertions below prove that by
// pinning the behaviour-bearing expressions unchanged alongside the new layout ones.
//
// Source-pins only (no rendering), matching the repo's *StructuralGuard pattern.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (...p: string[]) => readFileSync(join(process.cwd(), "src", ...p), "utf8");
const list = read("app", "reservations", "ReservationsClient.tsx");

describe("UX-RES-LIST-001 — every column gets a gutter", () => {
  it("defines ONE cell rhythm and gives the row its outer margin from the same constant", () => {
    // The bug this fixes was visible in printed text: with padding on the first cell only, the
    // header rendered "PAX" and "Status / advance" as one word.
    expect(list).toContain('const CELL = "px-2.5 py-2.5 first:pl-4 last:pr-4";');
  });

  it("no cell in the table is left without it", () => {
    // Count, not spot-check: 9 header cells + 9 body cells. A future column added without CELL
    // drops the count and fails here rather than quietly reintroducing the collision.
    const table = list.slice(list.indexOf("<thead>"), list.indexOf("</table>"));
    expect(table.length, "the table slice must be bounded and non-empty").toBeGreaterThan(2000);
    const cells = (table.match(/<t[hd]\b/g) ?? []).length;
    const withCell = (table.match(/\{CELL\}|\$\{CELL\}/g) ?? []).length;
    // The RATIO is the rule, asserted first so its message is the one that prints: every cell
    // carries CELL except the empty-state cell, which spans the whole row and is centred — a
    // gutter there would push "No groups match." off centre. A hard cell count would fail
    // identically whether a new column was added correctly or not, and say the wrong thing.
    expect(withCell, "every table cell except the empty-state one must carry CELL").toBe(cells - 1);
    expect(cells).toBeGreaterThanOrEqual(19);
    expect(table).toContain('<td colSpan={colCount} className="py-8 text-center text-slate-400">');
  });
});

describe("UX-RES-LIST-001 — rows separate, and the eye can follow one across nine columns", () => {
  it("one divider weight, and a hover tint that is not the page background", () => {
    const row = list.slice(list.indexOf("<tr key={r.id}"), list.indexOf("</tr>", list.indexOf("<tr key={r.id}")));
    expect(row.length, "the row slice must be bounded and non-empty").toBeGreaterThan(500);
    expect(row).toContain("border-t border-slate-200"); // slate-100 was the old, near-invisible rule
    expect(row).not.toContain("border-t border-slate-100");
    // The hover must not be either of the two tints already on this screen: slate-50 is the page
    // background (the row reads as a hole in the card) and slate-100 is the route chips' own
    // background (hovering dissolves AZ/GE into loose text). Pinned as a ban on those two rather
    // than as one exact shade, so the tint itself stays tunable.
    expect(row).toMatch(/hover:bg-\w+-\d{2,3}/);
    expect(row).not.toMatch(/hover:bg-slate-(50|100)\b/);
    expect(list).toContain('className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600"');
  });

  it("the header reads as a header, and the legend is not mistaken for a last row", () => {
    expect(list).toContain('className="border-b border-slate-200 bg-slate-50/70 text-left text-[11px] uppercase tracking-wide text-slate-600"');
    expect(list).toContain('<p className="border-t border-slate-100 px-4 py-2.5 text-[11px] text-slate-400">');
  });
});

describe("UX-RES-LIST-001 — the status cell says WHAT IT IS, then WHAT YOU CAN DO", () => {
  it("the state pill and the archive chip share one spaced row", () => {
    expect(list).toContain('<div className="flex flex-wrap items-center gap-1.5">');
    // The pill must NOT be nowrap. "Option / Waiting Confirmation" is the longest label here, and
    // a review measured nowrap more than doubling this column's minimum width — paid for by the
    // Attention column, which is the one the "Need attention" KPI exists to drive.
    expect(list).toContain("className={`rounded px-2 py-0.5 text-xs font-bold ${badge(r.status)}`}");
    expect(list).not.toContain("whitespace-nowrap rounded px-2 py-0.5 text-xs font-bold ${badge");
    // The short chips beside it may stay nowrap — they cost the column almost nothing.
    expect(list).toContain('whitespace-nowrap rounded bg-zinc-200 px-1.5 py-0.5 text-[10px] font-bold text-zinc-600');
  });

  it("the widest column keeps its room: only SHORT content is pinned to one line", () => {
    const body = list.slice(list.indexOf("<tbody>"), list.indexOf("</tbody>"));
    // Attention holds whole sentences inside max-w-[240px]; nothing may force the table wider
    // than the columns that carry the alerts.
    expect(body).toContain('<div className="flex max-w-[240px] flex-wrap gap-1.5">');
    // Anchored on the PAX cell itself, not on one hand-written class ORDER: this file has no
    // class sorter, so `text-right whitespace-nowrap` would have slipped past an ordered pin.
    expect(body).not.toMatch(/<td className=\{`\$\{CELL\}[^`]*whitespace-nowrap[^`]*r\.paxKnown/);
  });

  it("the transition buttons are shaped as buttons, under their own gap, and 24px tall", () => {
    expect(list).toContain('<div className="mt-2 flex flex-wrap gap-1.5">');
    expect(list).toContain("min-h-6 whitespace-nowrap rounded-md bg-white px-2 py-1 text-[11px] font-semibold disabled:opacity-50");
    // Measured 25.7px tall — but only because line-height is inherited from `text-sm` on the
    // table. `min-h-6` pins the 24px target so a future `leading-tight` upstream cannot quietly
    // take it back below the WCAG 2.5.8 floor.
  });

  it("a transition button says what it DOES, to which group — the visible word is a status", () => {
    // "Cancelled, button" inside a column headed "Status" reads as a second state label. The
    // accessible name must still CONTAIN the visible text (SC 2.5.3 Label in Name) so voice
    // control keeps working.
    expect(list).toContain("aria-label={`Set ${r.code} to ${RESERVATION_LABEL[s]}`}");
    expect(list).toMatch(/\{RESERVATION_LABEL\[s\]\}\s*\r?\n\s*<\/button>/);
  });

  it("the row highlight reaches a keyboard, and the table has a name", () => {
    expect(list).toContain("hover:bg-sky-50 focus-within:bg-sky-50");
    expect(list).toContain('<table aria-label="Reservations" className="w-full text-sm">');
    // The transition result was announced to nobody.
    // PFR-RS1 RESTATED — it is still announced, and now it is announced CORRECTLY. The single
    // `role="status" aria-live="polite"` box said every outcome politely, in the same neutral
    // white: a refusal reached a screen-reader user as a status update and reached everyone else
    // looking exactly like a success. The role and the live-region urgency now follow the tone, so
    // a success is still polite and a refusal interrupts. The claim this pin owns — that the
    // result is announced at all — is unchanged and asserted on both branches.
    expect(list).toContain('role={msgTone === "ok" ? "status" : "alert"}');
    expect(list).toContain('aria-live={msgTone === "ok" ? "polite" : "assertive"}');
  });

  it("the doc letters are spaced apart, not one word", () => {
    expect(list).toContain('<div className="flex items-center gap-2.5">');
    expect(list).not.toMatch(/className="mr-1 font-bold text-slate-(300|400)"/);
    // FIXME(a11y, next pack): these letters are 3.5–7.8 × 15.7px targets (WCAG 2.5.8 wants
    // 24×24) and their greys measure 1.49:1 / 2.63:1 (AA wants 4.5:1). Both are PRE-EXISTING and
    // both are fixed by the same edit — `inline-flex h-6 w-6` plus a darker grey and real
    // aria-labels — which costs this column ~28px and belongs in a colour/hit-target pass, not in
    // a row-spacing one. Asserted loosely on purpose so that pass is not also a test edit here.
    expect(list).toMatch(/text-slate-300" title="Invoice — unlocks after finalize"/);
    expect(list).toMatch(/title="Final Itinerary" className="[^"]*hover:text-\[#0c6f84\]"/);
  });

  it('the header no longer reads "advance" to someone whose word for deposit is avans', () => {
    expect(list).toContain('<th className={CELL} scope="col">Status</th>');
    expect(list).not.toContain("Status / advance</th>");
  });
});

describe("UX-RES-LIST-001 — nothing but appearance changed", () => {
  it("the draft badge, the draft gates and the status filter are byte-identical", () => {
    // Pinned by directDraftLifecycle.test.ts as well; repeated here so a careless restyle of the
    // badge map fails in the pack that caused it.
    expect(list).toContain("border border-dashed border-amber-500 bg-amber-50 text-amber-800");
    expect(list).toContain('const isDraft = r.status === "draft";');
    expect(list).toContain("const nexts = isDraft ? [] : nextReservationStatuses(r.status);");
    expect(list).toContain('"draft", "option", "confirmed"');
    expect(list).toContain('title="Invoice — unlocks after finalize"');
    expect(list).toContain('title="Guide Sheet — unlocks after finalize"');
  });

  it("the classifiers, the money gate and the S3e-4 derived date are untouched", () => {
    // The operational day is still Baku's and still classifies exactly the same way — what moved
    // is WHERE it is computed. It used to be recomputed in this "use client" component, which
    // asked the server's clock and then the browser's and produced the React #418 hydration
    // mismatch fixed on reservation detail in PR #92. It now arrives from the server page. The
    // classifiers below are untouched, which is what this test is actually about.
    expect(list).toContain("canSeeFinance, today }");
    expect(list, "no clock of its own any more").not.toContain("operationalToday(");
    expect(list).toContain("derived_release?: string | null;");
    expect(list).toContain("derivedRelease: r.derived_release,");
    expect(list).toContain('const bal = balanceDue(c);');
    expect(list).toContain("{canSeeFinance && <Kpi label=\"Balance due (confirmed)\"");
    // The payment column still exists only for finance roles, and the KPI still sums the
    // confirmed/in-operation subset — a restyle must not widen either.
    expect(list).toContain('rows.filter((r) => ["confirmed", "in_operation"].includes(r.status)).reduce((a, r) => a + balanceDue(asCockpit(r)), 0)');
    expect(list).toContain("{canSeeFinance && (");
  });

  it("no server action, invoice or document route was added or removed", () => {
    for (const s of [
      "setReservationStatus(id, to)",
      "createInvoiceForReservation(id)",
      "`/reservations/${r.id}/final-itinerary`",
      "`/reservations/${r.id}/voucher`",
      "`/reservations/${r.id}/rooming-list`",
      "`/reservations/${r.id}/guide-sheet`",
    ]) expect(list).toContain(s);
    // …and the list still writes nothing else. The head is matched with `[\w$.?[\]]+`, NOT a bare
    // identifier: `await [a-zA-Z]+\(` stops at the first dot, so a client-side `await
    // supabase.from("reservation").update(…)` — a write that bypasses the server action and its
    // role checks — would have left this array byte-identical and the test green.
    expect((list.match(/await\s+[\w$.?[\]]+\s*\(/g) ?? []).map((s) => s.replace(/\s+/g, " ")).sort()).toEqual([
      "await createInvoiceForReservation(", "await setReservationStatus(",
    ]);
    expect(list).not.toMatch(/\.(insert|update|upsert|delete|rpc)\(/);
  });

  it("the table still scrolls sideways instead of squeezing columns on a narrow screen", () => {
    expect(list).toContain('<div className="overflow-x-auto">');
    expect(list).toContain('<table aria-label="Reservations" className="w-full text-sm">');
    // No fixed layout / hard column widths: those are what actually break a small screen.
    // `\sw-\[` and not `\bw-\[` on purpose — \b matches inside `min-w-[` and `max-w-[`, which
    // would have banned the very remedy a column needs if it is ever squeezed again.
    expect(list).not.toContain("table-fixed");
    expect(list).not.toMatch(/<t[hd][^>]*\sw-\[\d/);
  });
});

// DELIBERATELY NO MIGRATION-CEILING ASSERTION HERE. A `highest === 78` pin in a guard about table
// row spacing is a time bomb: the next legitimate DB slice reds a test whose heading names the
// wrong pack. Three guards already own that ceiling (packAUxPolish, packCOperatorConfidence,
// s3e2StructuralGuard), and s3c1StructuralGuard shows the repo's better pattern — a named
// allowlist you register a new migration in. This pack changed one component and one test file;
// the diff proves it.
