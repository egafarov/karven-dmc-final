// Pack A — Alpha UX & Feedback polish (app-only, NO migration). Structural pins for the
// low-risk feedback/wording fixes from the W2 dry-run. Source-pins only — no rendering — to
// match the repo's existing *StructuralGuard pattern and stay non-brittle.
// A5 (Balance-due "confirmed" tooltip) is already pinned by
// app/quotations/[id]/sales-itinerary/priceLabels.test.ts (RP-UX-1) — not duplicated here.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const read = (...p: string[]) => readFileSync(join(process.cwd(), "src", ...p), "utf8");

const quoteClient = read("app", "quote", "QuoteClient.tsx");
const quotePage = read("app", "quote", "page.tsx");
const detail = read("app", "reservations", "[id]", "ReservationDetailClient.tsx");
const resPage = read("app", "reservations", "[id]", "page.tsx");
const geo = read("app", "partners", "GeographyCard.tsx");
const quotations = read("app", "quotations", "QuotationsClient.tsx");

describe("Pack A / A1 — quote save success feedback", () => {
  it("renders a prominent status banner (not a bare inline span) and an Open-in-Quotations link", () => {
    expect(quoteClient).toContain("Quotation saved ✓");
    expect(quoteClient).toContain("Open in Quotations");
    expect(quoteClient).toContain("border-emerald-300 bg-emerald-50");
    expect(quoteClient).toContain('<div className="w-full" role="status" aria-live="polite" aria-atomic="true">');
    // Failed saves (incl. "Template save failed: …") must still render red, not green — but the
    // tone is now STATED, not sniffed out of the message text.
    //
    // W3-002 replaced `savedMsg.includes("failed")` on purpose. That sniff could only ever produce
    // two answers, and the bug it hid needed three: the version is INSERTED before
    // `revalidatePath("/quotations")` runs, so a 503 from that revalidate arrived with the row
    // already created. Painting it red said "failed", the operator pressed Save again, and a
    // duplicate version appeared. Pack A's intent — a prominent banner, an Open-in-Quotations
    // link, green for success, red for a refusal — is unchanged and pinned right here; only the
    // mechanism moved, and it gained the third tone that Pack A had no way to express.
    expect(quoteClient).not.toContain('savedMsg.includes("failed")');
    expect(quoteClient).toContain('const [savedTone, setSavedTone] = useState<"ok" | "warn" | "err">("ok");');
    // Pin the WIRING, not three strings that merely coexist: this is the whole ternary, so a
    // future edit that mapped "err" to green would fail here instead of passing by adjacency.
    expect(quoteClient.replace(/\s+/g, " ")).toContain(
      'savedTone === "err" ? "border-red-300 bg-red-50 text-red-700" : savedTone === "warn" ? "border-amber-300 bg-amber-50 text-amber-800" : "border-emerald-300 bg-emerald-50 text-emerald-800"',
    );
    // …and every terminal state of both save handlers actually sets a tone.
    expect(quoteClient).toContain('setSavedTone(refused ? "err" : "warn");');
    expect((quoteClient.match(/setSavedTone\(/g) ?? []).length).toBeGreaterThanOrEqual(7);
  });
});

describe("Pack A / A2 — reservation-detail add-form success feedback", () => {
  it("every in-file add-form (except the specially-guarded hold form) announces success via the shared msg channel", () => {
    for (const s of [
      'setMsg("Traveler added.")',
      'setMsg("Commission added.")',
      // D1-A: the same shared channel, now naming the optional that landed - an operator
      // adds several in a row and "Optional tour added." never said which one was saved.
      'setMsg(`Optional added: ${addName}.`)',
      // CC-26 announced it on the shared channel with a notice that the cost table could not
      // show the new line until a reload. DR-B made the table follow the server, so the notice
      // now states what the screen does and names the safe move if the refresh itself failed.
      // COST-EMPTY-01: the add now happens on SAVE of a draft row the operator typed, so the
      // success names the line that landed — the same courtesy `Optional added:` above already
      // pays, and the same one `Cost line saved:` and `Cost line deleted:` pay beside it. It was
      // the only one of the four that could not name its object, because the old add wrote a
      // placeholder nobody had chosen.
      'setMsg(`Cost line added: ${d.description.trim().slice(0, 60)}. ${COST_TABLE_VERIFY}`)',
      'setMsg("Supplier payment recorded.")',
      'setMsg("Co-work segment added.")',
      'setMsg("Cash movement recorded.")',
    ]) expect(detail).toContain(s);
  });
  it("the hold form keeps its guarded bare-thunk wrap() and its 3-tone channel", () => {
    // s3e2/s3e3 pin `if (await wrap(() => addHold(r.id,` and forbid the async-wrapper form.
    expect(detail).toContain("if (await wrap(() => addHold(r.id,");
    // SUPERSEDED BY PACK C (2026-07-29). Pack A also pinned the ABSENCE of `setMsg("Hold added.")`,
    // because the only ways it could have been written then were both wrong: inside the callback
    // (banned by the guards) or unconditionally after `wrap` (which would overwrite the amber
    // saved-but-incomplete sentence, since wrap returns LANDED for that case too). Pack C adds the
    // success line behind a per-call `clean` flag, true only when the callback did not throw — so
    // the message exists AND the amber warning still wins. The absence assertion is replaced by the
    // condition that makes the presence safe; packCOperatorConfidence.test.ts owns the detail.
    // The COUNT is what preserves Pack A's protection: a presence pin alone would still allow a
    // second, unguarded `setMsg("Hold added.")` to be added beside it — which is exactly how the
    // original regression would come back with every test green.
    // UPDATED BY THE HOLD TRANSPORT SLICE — the guard is now the returned outcome's kind, not a
    // boolean. Same protection: the success line is still conditional, and still cannot print
    // over the amber saved-but-incomplete sentence.
    expect(detail).toContain('if (kind === "saved") setMsg("Hold added.");');
    expect((detail.match(/setMsg\("Hold added\."\)/g) ?? []).length, "exactly one hold success line, and it is the guarded one").toBe(1);
  });
});

describe("Pack A / A3 — partner language chip clarity", () => {
  it("labels Languages with a live selected-count and warns that typing alone is not saved", () => {
    expect(geo).toContain("Languages${langs.length ?");
    expect(geo).toContain("Typing alone is not saved.");
  });
});

describe("Pack A / A4 — win-rate caption truthful over decided offers (formula unchanged)", () => {
  it("adds a decided-count caption without touching the winRate numerator/denominator", () => {
    expect(quotations).toContain("counts.won + counts.lost === 0");
    expect(quotations).toContain("decided");
    // formula still lives in lib/quote/pipeline.ts winRate() — the client only reads it
    expect(quotations).toContain("winRate(rows.map(pq), today)");
  });
});

describe("Pack A / A6 — recalc / from-load carries the source title", () => {
  it("the builder page selects title on the ?from= path and seeds the field from it", () => {
    expect(quotePage).toContain('.select("id,parent_quotation_id,version,title,');
    expect(quoteClient).toContain('useState(loaded?.title ?? "")');
  });
});

describe("Pack A / A7 — past start-date warning (advisory, never blocks)", () => {
  it("warns when the start date precedes the Baku operational day", () => {
    // A7's rule is unchanged: the warning fires when the start date precedes the BAKU operational
    // day. What moved is WHERE that day is computed. QuoteClient is a "use client" component, so it
    // renders once on the server and again in the browser; calling operationalToday() in its own
    // body asked two different machines' clocks, which is the React #418 hydration mismatch
    // measured on production and fixed on the reservation screens in PR #92/#93. The value now
    // arrives from the server page, which still computes it with operationalToday() - so the Baku
    // rule holds and both renders agree.
    expect(quoteClient, "the client must not run a clock of its own").not.toContain("operationalToday(");
    expect(quoteClient).toContain("startDate && startDate < props.today");
    expect(quotePage, "the page computes the Baku day once").toContain("const today = operationalToday();");
    expect(quotePage, "...and hands it to the builder").toContain("today={today}");
    expect(quoteClient).toContain("Start date is in the past. Check before sending this offer.");
  });
});

describe("Pack A / A8 — detail-header release clock aligned to the list vocabulary", () => {
  it('detail header uses "release Nd (date)" like the list chip, not "release in Nd"', () => {
    expect(resPage).toContain("`release ${rel.daysLeft}d${releaseDate");
    expect(resPage).not.toContain("release in ${rel.daysLeft}d");
  });
});

describe("Pack A — app-only: zero new migrations", () => {
  it("adds no migration file (highest stays 0078)", () => {
    const migs = readdirSync(join(process.cwd(), "supabase", "migrations")).filter((f) => f.endsWith(".sql"));
    // PCL-01 (0079) is the first legitimate migration above the ceiling this guard was written
    // against. The claim is unchanged — PACK A added no SQL — but it is now made by NAMING every
    // file above 0078 rather than by asserting the ceiling never moves. An unregistered 0079+
    // still fails here, which is the only thing this test was ever protecting.
    const above = migs.filter((f) => Number(f.slice(0, 4)) > 78).sort();
    expect(above, "Pack A is app-only — it must add no migration").toEqual([
      "0079_partner_catalogue_lockdown.sql", // PCL-01 — partner catalogue RLS. NOT Pack A.
      "0080_partner_binding_visibility.sql", // PCL-02 — partner binding visibility. NOT Pack A.
      "0081_itinerary_readview_anon_revoke.sql", // SEC-01 — anon EXECUTE revoke. NOT Pack A.
      "0082_old_write_rpcs_anon_revoke.sql", // SEC-02 — anon revoke, four write RPCs. NOT Pack A.
      "0083_hotel_catalogue_role_write.sql", // HOTEL-RLS-01 — hotel catalogue write RLS. NOT Pack A.
      "0084_hotel_catalogue_audit.sql", // HOTEL-AUDIT-01 — hotel catalogue audit trail. NOT Pack A.
    ]);
  });
});
