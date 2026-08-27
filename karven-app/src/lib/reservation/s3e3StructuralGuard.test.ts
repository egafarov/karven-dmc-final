// S3e-3 — STRUCTURAL GUARD for the operator-facing hotel-hold workflow.
// The behaviour of the pure vocabulary is proved in holdDisplay.test.ts and the authorization matrix
// in holdGuards.test.ts. What CANNOT be proved there is that the SCREEN actually uses them: that no
// control is offered to a role the server would refuse, that a closed reservation offers none at all,
// that Release and Cancel are told apart in words, that a deadline nothing backs is never dressed up
// as one that is — and that nothing on this screen cancels a hold by itself.
// Pinned by reading the source, deliberately on the SENTENCES that carry meaning to an operator.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
// DFB-DIRECT-02 — the draft gate and the empty-state sentence are pure functions now, so the two
// pins that used to read their inline spellings CALL them instead.
import { canOfferDraftFromBooking, holdsEmptyStateText } from "./holdsDraftOffer";

const read = (...p: string[]) => readFileSync(join(process.cwd(), "src", ...p), "utf8");
const migrations = () =>
  readdirSync(join(process.cwd(), "supabase", "migrations")).filter((f) => f.endsWith(".sql"));

const ui = read("app", "reservations", "[id]", "ReservationDetailClient.tsx");
/** The holds/deadline card only — the page holds other tables, and a pin must not catch theirs. */
const section = ui.slice(
  ui.indexOf('{(deadlineLive || holds.length > 0) && ('),
  ui.indexOf("{/* P&L — finance roles only"),
);
/** The JSX of one control, from its role gate to the end of its button. BOTH ends are asserted:
 *  `indexOf` answers -1 for a marker that moved, and `slice(at, -1)` quietly returns almost the whole
 *  file — every `toContain` below it would then pass while proving nothing at all. A pin that cannot
 *  fail is worse than no pin, because it reads like cover. */
const control = (gate: string): string => {
  const at = ui.indexOf(gate);
  expect(at, `control not found: ${gate}`).toBeGreaterThan(-1);
  const end = ui.indexOf("</button>}", at);
  expect(end, `control not closed: ${gate}`).toBeGreaterThan(at);
  return ui.slice(at, end);
};

describe("S3e-3 is APP-ONLY — it adds no migration", () => {
  it("S3e-3 still adds no migration — everything above 0078 is registered to another slice", () => {
    const files = migrations();
    // Was three assertions saying "the ceiling is 0078". PCL-01 legitimately took 0079, so they
    // become one REGISTER: name every file above 0078 and say who owns it. S3e-3 contributing a
    // migration of its own would still fail here, which is the whole claim of this test.
    expect(files.filter((f) => Number(f.slice(0, 4)) > 78).sort()).toEqual([
      "0079_partner_catalogue_lockdown.sql", // PCL-01 — partner catalogue RLS. NOT S3e-3.
      "0080_partner_binding_visibility.sql", // PCL-02 — partner binding visibility. NOT S3e-3.
      "0081_itinerary_readview_anon_revoke.sql", // SEC-01 — anon EXECUTE revoke. NOT S3e-3.
      "0082_old_write_rpcs_anon_revoke.sql", // SEC-02 — anon revoke, four write RPCs. NOT S3e-3.
      "0083_hotel_catalogue_role_write.sql", // HOTEL-RLS-01 — hotel catalogue write RLS. NOT S3e-3.
      "0084_hotel_catalogue_audit.sql", // HOTEL-AUDIT-01 — hotel catalogue audit trail. NOT S3e-3.
    ]);
    for (const f of files) {
      expect(f, `unexpected S3e-3 migration ${f}`).not.toMatch(/s3e[_-]?3|refresh|row[_-]?edit/i);
    }
  });
  it("the section is a screen, not a schema claim — no SQL/RLS wording was added to it", () => {
    expect(section).not.toMatch(/CREATE POLICY|ALTER TABLE|GRANT |row level security/i);
  });
  it("every pin below is anchored to a REAL slice — both markers still exist, in order", () => {
    // `section` is cut with two indexOf calls. Should either marker be reworded, one silently
    // becomes -1 and the slice turns into a stray fragment or the whole file — and then the
    // `not.toMatch` above, and every `toContain` further down, stop testing this screen while
    // still reporting green. This test is what makes the rest of the file mean something.
    const open = ui.indexOf('{(deadlineLive || holds.length > 0) && (');
    const close = ui.indexOf("{/* P&L — finance roles only");
    expect(open, "holds card opening marker moved").toBeGreaterThan(-1);
    expect(close, "holds card closing marker moved").toBeGreaterThan(open);
    expect(section.length).toBeGreaterThan(4000);
  });
});

describe("who may do what — the screen mirrors the server matrix and nothing else", () => {
  it("the role comes from the page and grants nothing when it is missing", () => {
    expect(ui).toContain('const holdRole = props.role ?? "";');
  });
  it("every hold right is asked of canHoldAction — none is re-derived on screen", () => {
    const flags: Record<string, string> = {
      mayAddHold: "create", mayEditHold: "edit", mayExtendHold: "extend",
      mayReleaseHold: "release", mayCancelHold: "cancel", mayDeleteHold: "delete",
    };
    for (const [flag, action] of Object.entries(flags)) {
      const decl = ui.match(new RegExp(`const ${flag} = [^;]+;`));
      expect(decl, `missing flag: ${flag}`).not.toBeNull();
      expect(decl![0]).toContain(`canHoldAction(holdRole, "${action}")`);
      // A CLOSED reservation is folded in at the source, so no control below can escape it.
      expect(decl![0]).toContain("&& !holdsReadOnly");
    }
  });
  it("no role name is hard-coded into the screen's hold logic", () => {
    expect(section).not.toMatch(/"(finance|regular|supervisor|admin|master)"/);
  });
});

/** One row input, from its label to the end of the tag — both ends asserted, for the same reason. */
const field = (label: string): string => {
  const at = ui.indexOf(`aria-label="${label}"`);
  expect(at, `field not found: ${label}`).toBeGreaterThan(-1);
  const end = ui.indexOf("/>", at);
  expect(end, `field not closed: ${label}`).toBeGreaterThan(at);
  return ui.slice(at, end);
};

describe("read-only means read-only — for a role AND for a closed reservation", () => {
  it("a closed reservation is history: cancelled/archived turns every flag off", () => {
    expect(ui).toContain('const holdsReadOnly = r.status === "cancelled" || r.status === "archived";');
  });
  it("every editable cell carries BOTH gates — the right, and the line still being open", () => {
    for (const label of ["Hotel name", "Rooms held"])
      expect(field(label), label).toContain("disabled={!mayEditHold || !active}");
    // Moving a deadline is `extend`, not `edit` — a Regular may fill the line in but not the date.
    //
    // HHR-01 RESTATED, and the gate got STRONGER rather than weaker. A disabled date input is a
    // control that accepts the click, opens nothing, sends nothing and says nothing — the one
    // genuinely silent no-op on this row, and indistinguishable from a save that failed. The cell
    // now renders the date as TEXT for anyone without `extend`, or on a closed line, with the
    // reason beside it; the input EXISTS only when the right and the open line are both present,
    // which is the same rule this test was written to protect, expressed where it cannot be
    // clicked at all.
    expect(ui, "the release-date input exists only for a role that may move it, on a live line")
      .toContain("<td>{mayExtendHold && active ? (");
    expect(ui, "…and a reader is told why, instead of meeting a dead box")
      .toContain("{active ? HOLD_RELEASE_READ_ONLY : HOLD_RELEASE_CLOSED}");
    expect(field("Hold release date"), "the live input needs no disabled attribute any more")
      .not.toContain("disabled=");
  });
  it("un-ticking a hold the hotel already confirmed is a RELEASE, and the box carries that right", () => {
    // holdGuards.unholdAction maps {confirmed:false} on a BINDING row to the `release` right, so the
    // server bounces that save for a Regular. Left on the plain edit gate the box looked live, took
    // the click, and failed afterwards — the exact shape of thing this slice exists to remove.
    // Ticking a Waiting hold UP to Held stays an ordinary edit, so the gate is conditional on `binds`.
    expect(field("Hotel hold confirmed"))
      .toContain("!mayEditHold || !active || (binds && !mayReleaseHold)}");
    // DR-B put `busy ||` in front of it: the box is also closed while its OWN save is in flight,
    // so a second tick cannot be sent into the gap before the refreshed row arrives. The rights
    // test above is unchanged - this is an addition to it, never a replacement.
    expect(field("Hotel hold confirmed"), "and it is closed while a save is in flight")
      .toContain("disabled={busy || !mayEditHold");
    expect(section).toContain("Un-ticking Confirmed on a hold that is already Held gives the rooms back, so that box closes to you once the hotel has confirmed it");
  });
  it("a viewer sees the room type as a WORD — no dropdown that looks usable", () => {
    expect(section).toContain("{mayEditHold && active ? (");
    expect(section).toContain('<select aria-label="Hold room type"');
    expect(section).toContain("{holdRoomTypeLabel(h.room_type)}</span>");
  });
  it("nothing that WRITES is offered without the right behind it", () => {
    expect(section).toContain("{mayAddHold && (");                       // the whole add form
    // Draft from booking. Was the whole literal `{holds.length === 0 && mayAddHold && <button`.
    // PFR-E1-B added a FURTHER conjunct (`!holdsDraftPending`) so the button steps aside while a
    // confirmed draft is still on its way — a restriction, never a relaxation. The claim this test
    // makes is "the control is behind the right", so it is now stated that way: whatever the gate
    // grows, it must still contain both the emptiness test and `mayAddHold`, and it must still be
    // a `&&` chain that ends at the button. Dropping `mayAddHold` fails exactly as before.
    //
    // DFB-DIRECT-02 restated it once more, and this time the conjuncts left the JSX entirely:
    // the gate is `canOfferDraftFromBooking`, a pure function the tests can CALL. So the claim
    // splits in two and gets stronger. Source answers what only source can — the button is
    // rendered from that one decision — and the decision itself is EXECUTED here, including the
    // conjunct this guard has always been about: drop the right and it must return false.
    expect(section, "draft from booking is gated at all").toContain("{canDraftFromBooking && <button onClick={draftHolds}");
    const gate = (o: Partial<Parameters<typeof canOfferDraftFromBooking>[0]>) =>
      canOfferDraftFromBooking({ bookingNamesHotel: true, mayAddHold: true, visibleHolds: 0, draftPending: false, ...o });
    expect(gate({}), "…offered when everything allows it").toBe(true);
    expect(gate({ mayAddHold: false }), "…and never without the right").toBe(false);
    expect(gate({ visibleHolds: 1 }), "…nor on a table that already has holds").toBe(false);
    expect(gate({ bookingNamesHotel: false }), "…nor on a booking that names no hotel").toBe(false);
    expect(section).toContain("{active && mayReleaseHold && <button");
    expect(section).toContain("{active && mayCancelHold && <button");
    expect(section).toContain("{mayDeleteHold && <button");
    // Re-opening a closed line needs exactly the right that could have closed it.
    expect(section).toContain('{!active && (h.status === "cancelled" ? mayCancelHold : mayReleaseHold) && <button');
  });
});

describe("Release and Cancel are two different facts — and the screen says which is which", () => {
  const release = control("{active && mayReleaseHold && <button");
  const cancel = control("{active && mayCancelHold && <button");
  const remove = control("{mayDeleteHold && <button");
  const closers: ReadonlyArray<readonly [string, string]> = [
    ["Release", release], ["Cancel", cancel], ["Delete", remove],
  ];

  it("not one of them closes a hold without asking first", () => {
    for (const [name, jsx] of closers) expect(jsx, name).toContain("confirmWrap(");
  });
  it("each question names its own case in the first line", () => {
    expect(release).toContain("Release — give the rooms back to the hotel.");
    expect(cancel).toContain("Cancel — this hold is no longer valid.");
    expect(remove).toContain("Delete this hold for good?");
  });
  it("...and then names the OTHER button, so a wrong click is caught before it lands", () => {
    expect(release).toContain("If the rooms were never given, use Cancel instead.");
    expect(cancel).toContain("If the hotel did hold rooms for us, use Release instead.");
    expect(remove).toContain("Release (rooms given back) or Cancel (hold not valid) keep the record");
  });
  it("Release and Cancel promise to KEEP the line; only ✕ says it disappears", () => {
    expect(release).toContain("The line stays on the reservation, so the history is kept.");
    expect(cancel).toContain("The line stays on the reservation, so the history is kept.");
    expect(remove).toContain("The line and its history disappear from the reservation.");
  });
  it("each button runs its OWN action — the two words are never wired to one call", () => {
    expect(release).toContain("() => releaseHold(h.id, r.id))");
    expect(cancel).toContain("() => cancelHold(h.id, r.id))");
    expect(remove).toContain("() => deleteHold(h.id, r.id))");
    expect(release).not.toContain("cancelHold(");
    expect(cancel).not.toContain("releaseHold(");
  });
  it("a mouse-over says the same thing in three words", () => {
    expect(release).toContain('title="The hotel held the rooms — hand them back"');
    expect(cancel).toContain('title="Never granted, or no longer valid"');
    expect(remove).toContain('aria-label="Delete permanently"');
  });
  it("the difference is readable BEFORE any dialog opens — on the screen itself", () => {
    expect(section).toContain("<b>Release</b> = the hotel held the rooms and we give them back.");
    expect(section).toContain("<b>Cancel</b> = the hold is not valid — never granted, or dead.");
  });
  it("a closed line can be re-opened, so a mis-click is not a one-way street", () => {
    expect(section).toContain("Re-open this hold? It goes back to Waiting");
    // Back to WAITING, never straight to Held: Waiting binds no date, so no deadline moves by itself.
    expect(section).toContain('{ status: "requested" }');
  });
});

describe("the deadline tells the truth — above all when nothing backs it", () => {
  it("the line and the date above it apply the SAME binding test", () => {
    expect(ui).toContain("const binds = holdBinds(h);");
    expect(ui).toContain(
      "const setsDeadline = binds && !!h.release_date && h.release_date === holdSum.derivedRelease;",
    );
  });
  it("what a closing click does to the deadline is PREDICTED with the server's own function", () => {
    expect(ui).toContain('import { holdsSummary, holdIsActive, deriveOptionRelease } from "@/lib/reservation/holds";');
    expect(ui).toContain(
      'const afterClose = setsDeadline ? (deriveOptionRelease(holds.filter((x) => x.id !== h.id)) ?? "") : "";',
    );
  });
  it("only the hold that actually holds the deadline up says anything about it", () => {
    expect(ui).toContain('const closeNote = !setsDeadline || standingDate === "" ? ""');
  });
  it("closing the LAST binding hold warns that the date will stay with nothing behind it", () => {
    expect(ui).toContain(
      "Careful: this is the only hold behind the ${deadlineWord} ${standingDate}. That date stays on the reservation, but no rooms will be held behind it any more.",
    );
  });
  it("when another hold takes over, the new date is named before the click", () => {
    expect(ui).toContain("The ${deadlineWord} then moves from ${standingDate} to ${afterClose}.");
    // S3e-4b — the dialogs name the deadline the way THIS reservation's status names it, so a
    // confirmed booking is never told about an "option" it no longer has.
    expect(ui).toContain("const deadlineWord = deadlineHeading.toLowerCase();");
  });
  it("every closing confirmation carries that note", () => {
    for (const gate of [
      "{active && mayReleaseHold && <button",
      "{active && mayCancelHold && <button",
      "{mayDeleteHold && <button",
    ])
      expect(control(gate), gate).toContain("${closeNote}");
  });
});

describe("a deadline nothing backs is SAID out loud, never dressed up", () => {
  it("the three amber facts are on the screen, not only in the code", () => {
    // "back" reworded to "behind" by the owner 2026-07-29 — to an ESL operator "back" read as a
    // verb ("give back"), which is the opposite of what this sentence means.
    // The trailing "— no hotel hold stands behind it" said the opening clause again in other
    // words; the locked sentence plus the action is the whole message.
    expect(section).toContain("⚠ No held rooms behind this deadline. Confirm a hold, or set the date deliberately.");
    expect(section).toContain("⚠ Holds now point to {holdSum.derivedRelease} — re-save a hold to apply it");
    // The dateless warning follows the status vocabulary too (S3e-4b), and names the deadline
    // the same way the heading right above it does ("Hotel hold deadline").
    expect(section).toContain('{deadlineVocab === "option" ? "⚠ No release deadline set for this option" : "⚠ No hotel hold deadline set"}');
  });
  it("the warning does not depend on how many rows are left — deleting the last one must not calm it", () => {
    // The question the flag answers is "does anything hold rooms behind this date", and the answer
    // is no in BOTH shapes: every hold was closed, or there never were any. Counting rows made the
    // worst case — an Admin deletes the last line, the table empties, the stored date survives —
    // switch the warning OFF and hand back the calm green "N day(s) left" chip. Exactly backwards.
    expect(ui).toContain("const unbackedDeadline = manualDeadline && !!r.option_release_date;");
    expect(ui).not.toMatch(/const unbackedDeadline = [^;]*holds\.length/);
  });
  it("the calm chip never wins a row that is already carrying a warning", () => {
    expect(section).toContain('{opt.state === "ok" && !unbackedDeadline && !deadlineDiverged &&');
  });
  it("the box shows the STORED date — one deadline on screen, not two", () => {
    expect(section).toContain('{r.option_release_date || "—"}');
  });
  it("a manual or stale deadline is not hidden — the screen says who can change it", () => {
    expect(section).toContain("{manualDeadline && !mayExtendHold && ");
    expect(section).toContain("Supervisor or above can change this deadline.");
  });
  it("the rule is written under the table in the operator's own words", () => {
    expect(section).toContain("A hold binds once it is confirmed (Held); Waiting, Released and Cancelled holds never bind.");
    expect(section).toContain("When nothing binds, the deadline above is left exactly as it stands — it is not cleared, and no rooms stand behind it.");
  });
  it("moving the deadline by ticking Confirmed is announced before it happens", () => {
    expect(section).toContain("you are asked first whenever that would move the deadline already on the reservation");
  });
});

describe("NO AUTO-CANCEL — an overdue hold stands until a person acts on it", () => {
  it("nothing on this screen can run by itself: no timer, no effect", () => {
    expect(ui).not.toMatch(/setTimeout|setInterval|useEffect/);
  });
  it("every closing call sits behind a click AND a question — there is no other way in", () => {
    for (const call of ["releaseHold(h.id, r.id)", "cancelHold(h.id, r.id)", "deleteHold(h.id, r.id)"]) {
      let at = ui.indexOf(call);
      expect(at, `call site not found: ${call}`).toBeGreaterThan(-1);
      while (at > -1) {
        expect(ui.slice(Math.max(0, at - 400), at), call).toContain("onClick={() => confirmWrap(");
        at = ui.indexOf(call, at + 1);
      }
    }
  });
  it("the overdue chip is a warning and NOTHING else — it closes nothing", () => {
    const clock = ui.slice(ui.indexOf('{hStat.state === "overdue"'), ui.indexOf("{roomsCaption &&"));
    expect(clock).toContain("⛔ Overdue by ");
    expect(clock).toContain("⚠ Due in ");
    expect(clock).not.toContain("releaseHold");
    expect(clock).not.toContain("cancelHold");
    expect(clock).not.toContain("updateHold");
  });
  it("...and the screen promises exactly that, in writing", () => {
    expect(section).toContain("is <b>never</b> released or cancelled by the system; the warning waits for a person.");
  });
});

describe("every word on a hold line comes from ONE shared vocabulary", () => {
  it("the room type has a column of its own — on the line and in the add form", () => {
    expect(section).toContain('<th scope="col">Room type</th>');
    expect(section).toContain('aria-label="Hold room type"');
    expect(section).toContain('aria-label="New hold room type"');
    // Both pickers are built from the SAME list the server validates against, so neither can
    // offer a value the action would refuse on save.
    expect((section.match(/HOLD_ROOM_TYPE_OPTIONS\.map/g) ?? []).length).toBe(2);
  });
  it("the status is one word from the shared list, never re-worded on the screen", () => {
    expect(section).toContain('<th scope="col">Status</th>');
    expect(section).toContain("{holdStatusLabel(h)}</span>");
    expect(section).toContain("const tone = holdStatusTone(h);");
    expect(section).toContain("const hStat = holdDeadlineStatus(r.status, h, today, undefined, r.start_date);");
  });
  it("the per-hold clock is the OPTION clock — it is handed the reservation's own status", () => {
    // Hard-coded "option" inside holdDisplay printed "⛔ Overdue by 2 016 day(s)" beside the lines of
    // a booking that was long since confirmed, or cancelled, or archived — while the reservation-level
    // chips, which apply this very rule one level up, stayed correctly silent. Fixed at the root so a
    // future caller cannot reintroduce it: the status is an argument, not an assumption.
    expect(section).toContain("const hStat = holdDeadlineStatus(r.status, h, today, undefined, r.start_date);");
    expect(read("lib", "reservation", "holdDisplay.ts")).not.toContain('optionReleaseStatus("option"');
  });
  it("the vocabulary is imported, not copied into the screen", () => {
    expect(ui).toContain('from "@/lib/reservation/holdDisplay"');
    expect(ui).not.toMatch(/const HOLD_(ROOM_TYPE|STATUS)_(LABELS|TONES)/);
  });
  it("which line is holding the deadline up is named on the line itself", () => {
    expect(section).toContain("sets the deadline above");
  });
  it("rooms given back are said once, on the line, and only where there are any", () => {
    expect(section).toContain("const roomsCaption = holdRoomsCaption(h);");
    expect(section).toContain("{roomsCaption && <span");
  });
});

describe("the table holds together, and an empty one still says something true", () => {
  it("eight headers, and the empty row spans exactly eight", () => {
    // Scoped to the holds card on purpose: the page carries other tables, and one of them
    // also spans seven columns.
    //
    // SEVEN became EIGHT in DR-1, when "Stay" joined the table. The property this pin protects is
    // unchanged and is the reason it is written as a PAIR: the empty-state row must span exactly
    // as many columns as the header declares, or a table with no holds renders a ragged gap where
    // the honest "No holds yet." sentence should be. Adding a column without moving the colSpan is
    // precisely the mistake this catches, so both numbers move together or neither does.
    expect((section.match(/scope="col"/g) ?? []).length).toBe(8);
    expect(section).toContain("colSpan={8}");
  });
  it("the actions column is announced to a screen reader instead of being left nameless", () => {
    expect(section).toContain('<th scope="col"><span className="sr-only">Actions</span></th>');
  });
  it("an empty table is honest about the state it is in", () => {
    // DFB-DIRECT-02 — RESTATED, not dropped. The two literals were an inline ternary pair; they
    // are now one shared sentence, because the row must never offer a route the button does not.
    // Source pins that the screen calls it; the four states it can produce are EXECUTED, so this
    // guard now proves the honesty it used to merely spell.
    expect(section).toContain("holdsEmptyStateText({ holdsReadOnly, mayAddHold, canDraftFromBooking })");
    const cell = (o: Parameters<typeof holdsEmptyStateText>[0]) => holdsEmptyStateText(o);
    expect(cell({ holdsReadOnly: false, mayAddHold: true, canDraftFromBooking: true }))
      .toBe("No holds yet. Draft from the booking or add one below.");
    expect(cell({ holdsReadOnly: false, mayAddHold: true, canDraftFromBooking: false }))
      .toBe("No holds yet. Add one below.");
    expect(cell({ holdsReadOnly: false, mayAddHold: false, canDraftFromBooking: false }))
      .toBe("No holds yet.");
    expect(cell({ holdsReadOnly: true, mayAddHold: false, canDraftFromBooking: false }))
      .toBe("No hotel holds were recorded.");
  });
  it("a read-only table says WHY — the reservation, or the role, never the wrong one", () => {
    expect(section).toContain("This reservation is <b>{r.status}</b>. Its hotel holds are kept as a record and can no longer be changed — by any role.");
    expect(section).toContain("Your role can view hotel holds but not change them.");
    expect(section).toContain("Releasing, cancelling and moving a release date are Supervisor-and-above actions.");
  });
  it("a Regular is told why a date field is closed to them, since a disabled input fires no tooltip", () => {
    expect(section).toContain("Release date is suggested from the booking dates where one can be — Supervisor or above can set it explicitly.");
  });
});

describe("the message afterwards says what actually happened", () => {
  it("a hold that SAVED but whose deadline refresh failed is a warning, not a failure", () => {
    // The row is on the record. Calling that an error sends the operator back to type it again.
    expect(ui).toContain('const SAVED_BUT = "The hold was saved, but";');
    expect(ui).toContain("landed = m.startsWith(SAVED_BUT);");
    expect(ui).toContain("setMsgErr(!landed); setMsgWarn(landed);");
  });
  it("the sentence it recognises is the server's own, so the two cannot drift apart", () => {
    expect(read("app", "reservations", "holdActions.ts")).toContain("The hold was saved, but");
  });
  it("a warning is announced, not left as quiet grey text", () => {
    expect(ui).toContain('role={msgErr || msgWarn ? "alert" : "status"}');
    expect(ui).toContain('{msgErr ? "⛔ " : msgWarn ? "⚠️ " : ""}{msg}');
  });
});

describe("the card now opens on a closed booking too — and nothing option-only leaks onto it", () => {
  it("the holds card opens whenever there are holds, not only while the reservation is on option", () => {
    // A hold that was taken does not stop being a fact the day the booking is confirmed or
    // cancelled. Hiding the whole card off-option lost the record entirely — and the spec asks
    // for exactly the opposite: a closed reservation shows its holds, read-only.
    expect(section).toContain('{(deadlineLive || holds.length > 0) && (');
  });
  it("the deadline block above the table is gated on the LIVE statuses, never rendered for a closed booking", () => {
    // S3e-4b (owner 2026-07-29): this block used to be option-only. It now also serves confirmed
    // and in-operation groups, which still hold real rooms against a real date — but it must still
    // disappear on cancelled / archived / completed / draft, whose deadline is spent history.
    expect(section).toContain('{deadlineLive && (');
    // ...and the gate is the SHARED actionability test, not a bare status list: a tour that has
    // already started must go quiet here exactly as it does on the board and the dashboard.
    expect(ui).toContain("const deadlineLive = holdDeadlineActionable(r.status, r.start_date, today);");
  });
  it("the group-threshold warning is an OPTION-time question and does not follow a sold booking", () => {
    // "Below the 10-room group threshold" asks whether to keep building the group. On a confirmed,
    // cancelled or archived reservation that decision is spent, so widening the card turned it into
    // a permanent amber alarm about nothing. The Group and "rooms released" chips beside it are
    // plain facts and stay.
    expect(section).toContain('{r.status === "option" && holdSum.belowThreshold && r.market !== "individual" && <span');
  });
});

// The screen's half of the empty-rooms trap. holdDisplay.test.ts proves that `readRoomsInput`
// refuses a blank box and says so in words; what CANNOT be proved there is that this screen actually
// asks it — before the server action, on both boxes, and without a `|| 0` left anywhere to fall
// through to. A 0-room hold looks exactly like a real one in the table and holds nothing at the
// hotel, so the pins below are on the ORDER of the calls, not merely on their presence.
describe("an empty rooms box never reaches the server as 0", () => {
  it("the add form asks the shared reader BEFORE addHold, and refuses on its word", () => {
    expect(ui).toContain("const got = readRoomsInput(hd.rooms);");
    expect(ui).toContain("if (got.problem !== null) return refuse(got.problem);");
    const asked = ui.indexOf("readRoomsInput(hd.rooms)");
    const refused = ui.indexOf("return refuse(got.problem);");
    const sent = ui.indexOf("addHold(r.id, {");
    expect(asked, "the add form must read its rooms box through the shared reader").toBeGreaterThan(-1);
    expect(sent, "addHold must still be the thing that creates a hold").toBeGreaterThan(-1);
    expect(asked, "the box must be read before the action is called").toBeLessThan(sent);
    expect(refused, "the refusal must return before the action is called").toBeLessThan(sent);
    // …and the number that travels is the one the reader returned, not a second parse of the box.
    expect(ui, "the sent value must be the reader's own").toContain("rooms: got.rooms,");
  });

  it("a refused add keeps what was typed — the form still clears only on a landed write", () => {
    // `refuse` returns early, so the reset below is never reached; and the reset itself stays inside
    // the landed branch, which is the S3e-3 rule this fix must not quietly undo.
    const wrapped = ui.indexOf("if (await wrap(() => addHold(r.id, {");
    const cleared = ui.indexOf('setHd({ hotelName: "", rooms: "", roomType: String(HOLD_DEFAULT_ROOM_TYPE), releaseDate: "", checkIn: "", checkOut: "" });');
    expect(wrapped, "the add must still run through wrap").toBeGreaterThan(-1);
    expect(cleared, "the form reset must still exist").toBeGreaterThan(wrapped);
  });

  it("a cleared rooms cell puts the stored number back and calls nothing", () => {
    const cell = field("Rooms held");
    expect(cell).toContain("const got = readRoomsInput(raw, h.rooms);");
    // DR-C — the refusal branch now MARKS the cell as well, so this pin states the rule instead of
    // quoting the whole branch as one literal. Nothing is given up: every fact the literal carried
    // is asserted below, in order, plus the new one. A single long literal can only ever say
    // "these bytes, exactly" — the first byte added to the branch for any reason breaks it without
    // saying which of the four things it was protecting has actually changed.
    expect(cell, "an unreadable box is judged before anything is written").toContain("if (got.problem !== null) {");
    expect(cell, "the stored number goes straight back in the box").toContain("e.target.value = String(h.rooms);");
    expect(cell, "the operator is told out loud, in the message box").toContain("refuse(got.problem);");
    expect(cell, "…and the cell itself says it was refused")
      .toContain('cellSettle(hKey("rooms"), null, "", "refused");');
    expect(cell, "the branch returns — updateHold is never called").toMatch(/refuse\(got\.problem\);\s*return;\s*\}/);
    expect(cell.indexOf("e.target.value = String(h.rooms);"), "the box is put back first")
      .toBeLessThan(cell.indexOf("refuse(got.problem);"));
    // An untouched cell — INCLUDING a 0-room draft row — must not even be judged, or a keyboard walk
    // across the table would answer a refusal to somebody who typed nothing.
    expect(cell).toContain("const raw = e.target.value; if (raw === String(h.rooms)) return;");
    expect(cell, "the no-op check on the parsed value stays too").toContain("if (v === h.rooms) return;");
    // The refusal must come BEFORE the write, and updateHold must be the last thing in the handler.
    expect(cell.indexOf("refuse(got.problem)")).toBeLessThan(cell.indexOf("updateHold(h.id, r.id, { rooms: v })"));
  });

  it("the old `|| 0` guess is gone from every rooms path on this screen", () => {
    // This reads the WHOLE file, comments included, so the screen describes the old expression in
    // words rather than quoting it. That is deliberate: a ban on a literal string is the one kind of
    // ban that cannot quietly stop working, and paying for it with a reworded comment is cheap.
    expect(ui, "the add form must not parse its own box any more").not.toContain("parseInt(hd.rooms)");
    expect(ui, "the cell must not parse its own box any more").not.toMatch(/parseInt\(e\.target\.value\)\s*\|\|\s*0;\s*if \(v === h\.rooms\)/);
    for (const label of ["Rooms held", "New hold rooms"])
      expect(field(label), label).not.toContain("|| 0");
  });

  it("both rooms boxes tell the browser the floor as well as the operator", () => {
    for (const label of ["Rooms held", "New hold rooms"])
      expect(field(label), label).toContain("min={1} step={1}");
  });

  it("a refusal the screen decided is red, and never borrows the amber of a landed write", () => {
    expect(ui).toContain("const refuse = (m: string) => { setMsg(m); setMsgErr(true); setMsgWarn(false); };");
    // amber belongs to `wrap`, and only to a write that actually landed
    expect(ui).toContain("setMsgErr(!landed); setMsgWarn(landed);");
    expect(ui, "a client-side refusal must not set the saved-but-incomplete tone").not.toContain("refuse(m: string) => { setMsg(m); setMsgWarn(true)");
  });

  it("the words an operator reads live in the vocabulary module, not scattered on the screen", () => {
    const vocab = read("lib", "reservation", "holdDisplay.ts");
    expect(vocab).toContain("Rooms is empty — type how many rooms, at least 1.");
    expect(vocab).toContain("A hold needs at least 1 room.");
    expect(vocab).toContain("Rooms must be a whole number, at least 1.");
    expect(vocab).toContain("Nothing was saved — the hold still has ${kept}.");
    expect(vocab).toContain("export const HOLD_ROOMS_MIN = 1;");
    expect(section, "the screen must not spell the copy a second time").not.toContain("Rooms is empty");
  });
});
