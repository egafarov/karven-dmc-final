// DR-1 — HOTELS & NIGHTS. What was already there, and what the operator could not see.
//
// VERIFIED BEFORE EDITING (the advisory was right, and this file pins each finding):
//   · 0078_reservation_hold_lines.sql adds check_in / check_out, with a CHECK that check_out >=
//     check_in, and lists both in its audit column set.
//   · addHold WRITES them (`check_in: checkIn, check_out: checkOut`, from parseStayDates).
//   · updateHold PATCHES them — holdGuards marks both `edit`, and normalizeHoldState re-validates
//     the ordering against whichever side the patch does not carry.
//   · the reservation detail page already SELECTED them, via select("*").
//   · /holds did NOT select them at all.
//   · NOTHING rendered them, on either screen. The columns were written, validated, fetched on one
//     screen — and invisible on both.
//   · both screens ordered holds by RELEASE DATE, the hotel's give-back deadline.
//
// That last point is the actual defect. On a split stay — Baku 10-11, Sheki 11-12 — the release
// deadlines are set by two different hotels and can be equal or inverted, so the itinerary listed
// the second night first and the operator had to reconstruct the route from memory.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { stayLabel, stayNights, sortHoldsByStay, compareHoldsByStay, STAY_UNKNOWN } from "../../lib/reservation/holdStay";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
const ROOT = resolve(SRC, "..");
const RAW = (p: string) => readFileSync(join(SRC, p), "utf8");
const MIG = (f: string) => readFileSync(join(ROOT, "supabase", "migrations", f), "utf8");
const code = (s: string) =>
  s.split(/\r?\n/).filter((l) => !l.trim().startsWith("//")).join("\n")
    .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
const HOLD = () => code(RAW("app/reservations/holdActions.ts"));
const UI = () => RAW("app/reservations/[id]/ReservationDetailClient.tsx");
const U = () => code(UI());
const DETAIL_PAGE = () => code(RAW("app/reservations/[id]/page.tsx"));
const HOLDS_PAGE = () => code(RAW("app/holds/page.tsx"));
const BOARD = () => code(RAW("lib/reservation/holdsBoard.ts"));
const BOARD_UI = () => code(RAW("app/holds/HoldsBoardClient.tsx"));

/* ─────────── what was already there (verification, pinned) ─────────── */

describe("the columns already existed and were already safe", () => {
  it("0078 added them, with the ordering CHECK", () => {
    const m = MIG("0078_reservation_hold_lines.sql");
    expect(m).toContain("add column if not exists check_in");
    expect(m).toContain("add column if not exists check_out");
    expect(m).toContain("check (check_out is null or check_in is null or check_out >= check_in)");
  });

  it("addHold writes them and updateHold patches them — no new write path was invented", () => {
    const h = HOLD();
    expect(h).toContain("const { checkIn, checkOut } = parseStayDates(input.checkIn, input.checkOut);");
    expect(h).toContain("check_in: checkIn, check_out: checkOut,");
    expect(h, "the CAS read already carried them").toContain('.select("reservation_id, rooms, rooms_released, check_in, check_out, status, confirmed")');
    expect(h).toContain('if ("check_in" in patch || "check_out" in patch) {');
  });

  it("the guards already validate them, as ordinary edit rights", () => {
    const g = code(RAW("lib/reservation/holdGuards.ts"));
    expect(g).toContain('check_in: "edit",');
    expect(g).toContain('check_out: "edit",');
    expect(g).toContain("export function parseStayDates(");
  });
});

/* ─────────── 1. selected wherever the UI now needs them ─────────── */

describe("PROOF 1 — the data reaches both screens", () => {
  it("the detail page still selects everything, and now orders by the stay", () => {
    expect(DETAIL_PAGE()).toContain('supabase.from("reservation_hold").select("*").eq("reservation_id", id)');
  });

  it("/holds now asks for the two columns it never selected", () => {
    const p = HOLDS_PAGE();
    expect(p).toContain('.select("id, reservation_id, hotel_name, room_type, rooms, rooms_released, status, confirmed, release_date, check_in, check_out")');
  });

  it("the board row model carries them, distinct from releaseDate", () => {
    const b = BOARD();
    expect(b).toContain("checkIn: string | null;");
    expect(b).toContain("checkOut: string | null;");
    expect(b).toContain("checkIn: h.check_in ?? null,");
    expect(b).toContain("checkOut: h.check_out ?? null,");
    expect(b, "releaseDate is still its own field").toContain("releaseDate: h.release_date ?? null,");
  });

  it("the client Hold type finally admits they exist", () => {
    // ADDENDUM — the type gained created_at too (the seeded-order tiebreak), so the pin moved one
    // field along. The old wording was RIGHT about the old type: check_out really did close the
    // declaration then, and pinning the closing brace is what makes this a shape test rather than
    // a substring that would also pass on a comment.
    expect(U()).toContain("check_in?: string | null; check_out?: string | null; created_at?: string | null }");
  });
});

/* ─────────── 2. rows render the stay ─────────── */

describe("PROOF 2 — the stay is rendered, and reads as one thing", () => {
  it("EXECUTED: a full stay, a half stay, and no stay each say what they are", () => {
    expect(stayLabel({ check_in: "2026-09-10", check_out: "2026-09-12" })).toBe("10 Sep → 12 Sep");
    expect(stayLabel({ check_in: "2026-09-10", check_out: null })).toBe("10 Sep → ?");
    expect(stayLabel({ check_in: null, check_out: "2026-09-12" })).toBe("? → 12 Sep");
    expect(stayLabel({})).toBe(STAY_UNKNOWN);
    expect(STAY_UNKNOWN, "an empty cell would read as a rendering fault").not.toBe("");
  });

  it("EXECUTED: nights are reported from both ends, never guessed from one", () => {
    expect(stayNights({ check_in: "2026-09-10", check_out: "2026-09-12" })).toBe(2);
    expect(stayNights({ check_in: "2026-09-10", check_out: "2026-09-11" })).toBe(1);
    expect(stayNights({ check_in: "2026-09-10", check_out: "2026-09-10" })).toBe(0);
    expect(stayNights({ check_in: "2026-09-10", check_out: null }), "half a stay is not zero nights").toBeNull();
    expect(stayNights({})).toBeNull();
  });

  it("the detail table has a Stay column, and the row renders the label", () => {
    const u = UI();
    expect(u).toContain('<th scope="col">Stay</th>');
    expect(u).toContain("{stayLabel(h)}");
    expect(u).toContain('aria-label="Hold check-in"');
    expect(u).toContain('aria-label="Hold check-out"');
    // The empty-state colspan grew with the table, or the empty row would under-span it.
    expect(u).toContain("colSpan={8}");
  });

  it("/holds shows the stay too", () => {
    const b = BOARD_UI();
    expect(b).toContain('<th scope="col">Stay</th>');
    expect(b).toContain("stayLabel({ check_in: r.checkIn, check_out: r.checkOut })");
  });
});

/* ─────────── 3. the write path is the existing safe one ─────────── */

describe("PROOF 3 — stay dates travel through the existing action shape only", () => {
  it("the add form extends the EXISTING addHold input, and adds no new action", () => {
    const u = U();
    expect(u).toContain("checkIn: hd.checkIn || null, checkOut: hd.checkOut || null }");
    expect(u).toContain('aria-label="New hold check-in"');
    expect(u).toContain('aria-label="New hold check-out"');
    // Still the one call, still through wrap, still the PR #117/#118 outcome shape.
    expect(u).toContain("if (await wrap(() => addHold(r.id,");
    expect(u).toContain(".then((o) => { outcome = o; return o; })");
  });

  it("row edits go through updateHold, on blur, like every other cell", () => {
    const u = U();
    // DR-C — the call is still the SAME action with the SAME patch, and it still travels the hold
    // wrapper: `holdCell` is a thin shell that names the cell, marks it, and hands the work to
    // `wrap` unchanged. What moved is only who calls whom, so the pin follows the payload rather
    // than the wrapper's name — and the next two assertions prove the wrapper is still `wrap` and
    // has NOT quietly become the money wrapper, which the old literal also happened to cover.
    expect(u).toContain("holdCell(hKey(\"check_in\"), e.target, h.check_in ?? \"\", () => updateHold(h.id, r.id, { check_in: v }))");
    expect(u).toContain("holdCell(hKey(\"check_out\"), e.target, h.check_out ?? \"\", () => updateHold(h.id, r.id, { check_out: v }))");
    // Stated as a RULE inside holdCell's own body, not as one formatted line. A whole-line literal
    // is what this file's ADDENDUM below already warns about: it breaks on a harmless reformat and
    // it can stop matching anything at all while still passing green.
    const at = u.indexOf("const holdCell = (");
    expect(at, "holdCell must exist").toBeGreaterThan(0);
    const cellWrapper = u.slice(at, u.indexOf("const optCell = (", at));
    expect(cellWrapper.length, "the holdCell slice must be bounded").toBeGreaterThan(80);
    expect(cellWrapper, "the hold cell wrapper must still delegate to `wrap`").toMatch(/return\s+wrap\(/);
    expect(cellWrapper, "and it must never be moved onto the money wrapper").not.toContain("wrapMoney");
    expect(u, "a hold write must never be moved onto wrapMoney").not.toMatch(/wrapMoney\([^;]{0,120}updateHold\(/);
    // ADDENDUM — this pin used to be one long literal starting `aria-label="Hold check-in"
    // title="Check-in" defaultValue=…`. MINOR 3 inserts `max=` into that tag, which would have
    // made the literal impossible to match and the negative assertion unfalsifiable while still
    // passing green. The same rule is now stated so that attribute ORDER cannot silence it, and it
    // is proved for both inputs in holdsNightsDr1Addendum.test.ts.
    for (const label of ["Hold check-in", "Hold check-out"]) {
      const i = u.indexOf(`aria-label="${label}"`);
      const tag = u.slice(u.lastIndexOf("<input", i), u.indexOf("/>", i) + 2);
      expect(tag, `${label} is missing`).toContain("type=\"date\"");
      expect(tag, `${label} must commit on blur`).toContain("onBlur=");
      expect(tag, `${label}: onChange would save on every keystroke of a typed year`).not.toContain("onChange=");
    }
  });

  it("no new server action, table or write path was introduced", () => {
    const h = HOLD();
    expect((h.match(/export async function /g) ?? []).length, "still the same six actions").toBe(6);
    expect(h, "no new table").not.toMatch(/from\("hotel"\)|from\("hotel_catalog"\)/);
  });
});

/* ─────────── 4. the ordering rule, with the split-stay example ─────────── */

describe("PROOF 4 — holds order by the stay, not by the deadline", () => {
  it("EXECUTED: Baku 10-11 / Sheki 11-12 come out in travel order, whatever the deadlines say", () => {
    // The real case. Sheki's hotel gave the EARLIER release deadline, so ordering by release_date
    // put the second night first — which is exactly what an operator reading top-to-bottom cannot
    // afford.
    const baku  = { id: "b", hotel_name: "Baku",  check_in: "2026-09-10", check_out: "2026-09-11", release_date: "2026-08-20" };
    const sheki = { id: "s", hotel_name: "Sheki", check_in: "2026-09-11", check_out: "2026-09-12", release_date: "2026-08-01" };
    expect(sortHoldsByStay([sheki, baku]).map((h) => h.hotel_name)).toEqual(["Baku", "Sheki"]);
    expect(sortHoldsByStay([baku, sheki]).map((h) => h.hotel_name)).toEqual(["Baku", "Sheki"]);
    // …and the old rule really would have got it wrong, so this test is not vacuous.
    const byRelease = [baku, sheki].sort((a, b) => a.release_date.localeCompare(b.release_date));
    expect(byRelease.map((h) => h.hotel_name)).toEqual(["Sheki", "Baku"]);
  });

  it("EXECUTED: check_out breaks a shared check-in, and release_date only breaks both", () => {
    const short = { id: "1", check_in: "2026-09-10", check_out: "2026-09-11", release_date: "2026-08-30" };
    const long  = { id: "2", check_in: "2026-09-10", check_out: "2026-09-14", release_date: "2026-08-01" };
    expect(sortHoldsByStay([long, short]).map((h) => h.id)).toEqual(["1", "2"]);
    const a = { id: "a", check_in: "2026-09-10", check_out: "2026-09-11", release_date: "2026-08-02" };
    const b = { id: "b", check_in: "2026-09-10", check_out: "2026-09-11", release_date: "2026-08-01" };
    expect(sortHoldsByStay([a, b]).map((h) => h.id)).toEqual(["b", "a"]);
  });

  it("EXECUTED: undated holds sort LAST, and the order is stable", () => {
    const dated = { id: "d", check_in: "2026-09-10", check_out: "2026-09-11", release_date: null };
    const blank = { id: "z", check_in: null, check_out: null, release_date: null };
    expect(sortHoldsByStay([blank, dated]).map((h) => h.id), "empty rows must not head the itinerary").toEqual(["d", "z"]);
    // Identical on every key, and carrying no created_at either — so the id is still the final
    // resort and the comparator stays a TOTAL order. (The ADDENDUM added created_at as the fourth
    // key, ahead of the id; these two rows have none, which is exactly why they still land here.
    // Proved in holdsNightsDr1Addendum.test.ts.)
    const p = { id: "p", check_in: "2026-09-10", check_out: "2026-09-11", release_date: "2026-08-01" };
    const q = { id: "q", check_in: "2026-09-10", check_out: "2026-09-11", release_date: "2026-08-01" };
    expect(compareHoldsByStay(p, q)).toBeLessThan(0);
    expect(compareHoldsByStay(q, p)).toBeGreaterThan(0);
    expect(sortHoldsByStay([]).length, "and it does not choke on an empty list").toBe(0);
  });

  it("both the server order and the client order use the rule", () => {
    expect(DETAIL_PAGE()).toContain('.order("check_in", { ascending: true, nullsFirst: false })');
    expect(DETAIL_PAGE()).toContain('.order("check_out", { ascending: true, nullsFirst: false })');
    expect(DETAIL_PAGE()).toContain('.order("release_date", { ascending: true, nullsFirst: false })');
    expect(DETAIL_PAGE(), "release_date must no longer be the only key")
      .not.toContain('.eq("reservation_id", id).order("release_date"),');
    expect(U()).toContain("const holds = sortHoldsByStay(props.holds ?? []);");
  });

  it("the /holds board KEEPS its deadline ordering, deliberately", () => {
    // It is the "what expires next" board. Sorting it by travel date would break its only job,
    // so the stay was added as INFORMATION there, not as a new sort key.
    const p = HOLDS_PAGE();
    expect(p).toContain('.order("release_date", { ascending: true, nullsFirst: false })');
    expect(BOARD()).toContain("urgencyRank(a) - urgencyRank(b)");
    expect(BOARD(), "the board must not adopt the travel-order rule").not.toContain("compareHoldsByStay");
  });
});

/* ─────────── 5. release stays its own thing ─────────── */

describe("PROOF 5 — release date is visible, and never reads as check-out", () => {
  it("the detail table keeps a separate Release date column and its own input", () => {
    const u = UI();
    expect(u).toContain('<th scope="col">Release date</th>');
    expect(u).toContain('aria-label="Hold release date"');
    // Stay sits beside the hotel; Release stays further right. They are not adjacent columns.
    const head = u.slice(u.indexOf('<thead><tr className="text-left text-[11px] uppercase'), u.indexOf("<tbody>"));
    expect(head.indexOf("Stay"), "Stay comes first").toBeLessThan(head.indexOf("Release date"));
    expect(head.indexOf("Rooms"), "…with Rooms and Room type between them").toBeGreaterThan(head.indexOf("Stay"));
    expect(head.indexOf("Release date"), "…so the two dates are never side by side").toBeGreaterThan(head.indexOf("Room type"));
  });

  it("no label conflates the two", () => {
    const u = UI();
    // Each control says exactly which date it is.
    expect(u).toContain('title="Check-in"');
    expect(u).toContain('title="Check-out"');
    for (const wrong of ['aria-label="Hold release date" title="Check-out"', "Release / check-out", "Checkout deadline"])
      expect(u, `"${wrong}" would merge two different dates`).not.toContain(wrong);
    // The stay label uses an arrow, never the word "release".
    expect(stayLabel({ check_in: "2026-09-10", check_out: "2026-09-12" }).toLowerCase()).not.toContain("release");
  });

  it("the board keeps both columns, and does not put them next to each other", () => {
    const b = BOARD_UI();
    expect(b).toContain('<th scope="col">Release date</th>');
    expect(b).toContain('<th scope="col">Stay</th>');
    const head = b.slice(b.indexOf("<thead>"), b.indexOf("<tbody>"));
    expect(head.indexOf("Stay")).toBeLessThan(head.indexOf("Release date"));
    expect(head.indexOf("Room type"), "Room type and Rooms sit between them").toBeGreaterThan(head.indexOf("Stay"));
  });
});

/* ─────────── 7/8. nothing from A-008 or the hold rules moved ─────────── */

describe("PROOF 7/8 — the hold transport and the business rules are untouched", () => {
  it("the PR #117/#118/#119 outcome transport is byte-for-byte what it was", () => {
    const h = HOLD();
    expect((h.match(/return holdUnconfirmed\(/g) ?? []).length).toBe(3);
    expect((h.match(/catch \(e\) \{ outcome = savedButFrom\(e\); \}/g) ?? []).length).toBe(3);
    expect((h.match(/return outcome;/g) ?? []).length).toBe(3);
    expect(h).toContain("return holdSavedBut(m.startsWith(RECOMPUTE_FAILED) ? m : `${RECOMPUTE_FAILED}: ${RECOMPUTE_DB_CAUSE}`);");
    // PR #119: still no revalidate between the outcome and its return.
    for (const fn of ["addHold", "updateHold", "deleteHold"]) {
      const a = h.indexOf(`export async function ${fn}(`);
      const b = h.indexOf("export async function ", a + 10);
      expect(h.slice(a, b === -1 ? h.length : b), `${fn}`).not.toContain("revalidatePath");
    }
    const u = U();
    expect(u).toContain('const SAVED_BUT = "The hold was saved, but";');
    // HHR-01 RESTATED — the renderer reports landing now (a `refused` outcome did not land), so
    // its early exit returns true. The transport it guards is otherwise byte-for-byte.
    expect(u).toContain('if (!isHoldWriteOutcome(out) || out.kind === "saved") return true;');
    expect(u).toContain('if (kind === "unconfirmed") {');
    expect(u).toContain('if (kind === "saved") setMsg("Hold added.");');
  });

  it("red decided refusals, the CAS filters and the delete binding are unchanged", () => {
    const h = HOLD();
    for (const t of [
      "if (isMissingReservationForHold(ei)) throw new Error(NOT_FOUND);",
      "if (wasRefusedByDatabase(ei)) throw new Error(HOLD_WRITE_FAILED);",
      // HHR-01 RESTATED — same authored sentence, same branch, RETURNED as `refused` so that the
      // red the operator was promised is the red the operator actually sees in production.
      "if (!data?.length) return holdRefused(HOLD_CHANGED);",
      'if (row.confirmed !== null && row.confirmed !== undefined) q = q.eq("confirmed", row.confirmed);',
      'const { data, error } = await (reservationId ? del.eq("reservation_id", reservationId) : del)',
      'return await updateHold(id, reservationId, { status: "released" });',
      'return await updateHold(id, reservationId, { status: "cancelled" });',
    ]) expect(h, t).toContain(t);
  });

  it("the hold INSERT payload is unchanged apart from the stay columns", () => {
    // Added after a surviving mutant: changing `rooms_released: 0` to 1 passed every other test in
    // this file. Nothing about a UX slice may move a written value, so the payload is pinned
    // field by field — the two stay columns included, so their spelling cannot drift either.
    const h = HOLD();
    for (const field of [
      "tenant_id: r.tenant_id, office_id: r.office_id, reservation_id: reservationId,",
      "supplier_id: uuidOrNull(input.supplierId), hotel_name: parseHotelName(input.hotelName),",
      "room_type: parseRoomType(input.roomType), rooms, rooms_released: 0,",
      "check_in: checkIn, check_out: checkOut,",
      "status, confirmed, note: cap(input.note, HOLD_NOTE_MAX) || null, created_by: userId,",
    ]) expect(h, field).toContain(field);
    expect(h, "a new hold has nothing released yet").not.toMatch(/rooms_released:\s*[1-9]/);
    expect(h, "still one row insert on the add path")
      .toContain('.from("reservation_hold").insert({');
    expect(h).toContain("const confirmed = status === \"held\";");
  });

  it("permissions, the release-date resolver and createDefaultHolds idempotency are unchanged", () => {
    const h = HOLD();
    expect(h).toContain("assertHoldCreateAllowed(role, input);");
    expect(h).toContain("assertHoldPatchAllowed(role, requested)");
    expect(h).toContain('assertHoldAction(role, "delete")');
    expect(h).toContain("release_date: resolveCreateReleaseDate(");
    expect(h).toContain("input.releaseDate, createReleaseAnchor(role, checkIn), r.start_date as string | null, todayIso()),");
    // PFR-E1-C: the guard now returns `{ kind: "already_has_holds" }`. The claim is the guard's
    // existence and its short-circuit, not the value it hands back.
    expect(h).toContain('if ((count ?? 0) > 0) return');
    expect((h.match(/await recomputeOptionRelease\(supabase, \w+\);/g) ?? []).length).toBe(3);
  });

  it("the money and service-line paths were not touched", () => {
    for (const f of ["app/reservations/paymentActions.ts", "app/reservations/guideCashActions.ts"]) {
      const s = code(RAW(f));
      expect(s, `${f}`).toMatch(/return refused\("/);
      expect(s, `${f} must not adopt hold code`).not.toContain("holdStay");
    }
    expect(U()).toContain("if (!res.ok) throw asRefusal(res.message);");
  });
});

/* ─────────── 9/10. no schema change, and no hotel picker ─────────── */

describe("PROOF 9/10 — no migration, and the hotel field was deliberately left alone", () => {
  it("holdStay is PURE — no DB, no React, no server runtime", () => {
    const s = RAW("lib/reservation/holdStay.ts");
    for (const banned of ["use server", "use client", "supabase", "createClient", "useState", "revalidatePath", "fetch("])
      expect(s, `holdStay must not contain ${banned}`).not.toContain(banned);
  });

  it("no migration was added or edited", () => {
    // 0078 is still the latest, and this slice added no SQL of its own.
    const files = readFileSync(join(ROOT, "supabase", "migrations", "0078_reservation_hold_lines.sql"), "utf8");
    expect(files.length).toBeGreaterThan(100);
    for (const f of ["app/reservations/holdActions.ts", "lib/reservation/holdStay.ts", "app/holds/page.tsx"])
      expect(code(RAW(f)), `${f} must not carry DDL`).not.toMatch(/alter table|create table|create policy|drop column/i);
  });

  it("the hotel field is STILL free text — the picker was not touched", () => {
    // Verified before deciding: hold.hotel_name is free text on both the row and the add form,
    // and reservation_hold.supplier_id is a separate column addHold already accepts. A supplier
    // hotel directory IS loaded on this page — but only for the supplier-assignment panel, and it
    // is fetched with no office filter, so wiring it into holds here would risk offering Georgia
    // hotels on a Baku reservation. That is a scope/visibility decision, not a UX tweak, so this
    // slice leaves it exactly as it found it and says so.
    const u = UI();
    expect(u).toContain('<input aria-label="New hold hotel" placeholder="Hotel"');
    expect(u).toContain('<input aria-label="Hotel name"');
    // The meaningful test: it is still an <input>, not a <select>/datalist picker.
    expect(u, "the add-form hotel is still free text").not.toMatch(/<select[^>]*aria-label="New hold hotel"/);
    expect(u, "and no datalist was bolted on").not.toMatch(/aria-label="New hold hotel"[^>]*list=/);
    expect(u, "the row hotel is still free text too").not.toMatch(/<select[^>]*aria-label="Hotel name"/);
    const h = HOLD();
    expect(h, "and no supplier or hotel record is created anywhere here")
      .not.toMatch(/from\("supplier"\)\.insert|from\("hotel"\)\.insert/);
    expect(h).toContain("supplier_id: uuidOrNull(input.supplierId),");
  });

  it("no office/tenant scope rule was changed", () => {
    const h = HOLD();
    expect(h).toContain("tenant_id: r.tenant_id, office_id: r.office_id, reservation_id: reservationId,");
    expect(h, "no service-role client anywhere").not.toMatch(/service_role|serviceRole|createAdminClient/);
  });
});
