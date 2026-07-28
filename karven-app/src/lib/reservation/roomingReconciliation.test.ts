import { describe, it, expect } from "vitest";
import {
  reconcileRoomingVsHolds, TRAVELER_TO_HOLD_TYPE, NO_ROOMING_TEXT, NO_HOLDS_TEXT, HOTEL_UNNAMED,
  type ReconHold,
} from "./roomingReconciliation";
import type { Traveler } from "./rooming";

const H = (over: Partial<ReconHold>): ReconHold => ({
  confirmed: false, release_date: null, rooms: 0, status: "held", hotel_name: "Wyndham", room_type: "dbl", ...over,
});
/** n travelers naming n/2 DBL rooms etc. — build named rooms quickly: one traveler per room. */
const room = (no: string, type: string): Traveler => ({ full_name: "T", kind: "adult", room_no: no, room_type: type });

describe("TRAVELER_TO_HOLD_TYPE — a NAME dictionary, not an equivalence engine", () => {
  it("maps exactly the five traveler spellings", () => {
    expect(TRAVELER_TO_HOLD_TYPE).toEqual({ sgl: "sngl", dbl: "dbl", twin: "twn", trpl: "trpl", exb: "dbl_exb" });
  });
});

describe("reconcileRoomingVsHolds — the words an operator sends to a hotel", () => {
  it("shortage: Need 8 TWN, held 6 — shortage 2", () => {
    const travelers = Array.from({ length: 8 }, (_, i) => room(`10${i}`, "twin"));
    const holds = [H({ room_type: "twn", rooms: 6 })];
    const r = reconcileRoomingVsHolds(holds, travelers);
    expect(r.overall).toBe("compared");
    expect(r.hotels[0].lines[0].text).toBe("Need 8 TWN, held 6 — shortage 2");
    expect(r.hotels[0].lines[0].status).toBe("shortage");
  });
  it("extra: Held 10 DBL, rooming needs 8 — extra 2", () => {
    const travelers = Array.from({ length: 8 }, (_, i) => room(`20${i}`, "dbl"));
    const r = reconcileRoomingVsHolds([H({ rooms: 10 })], travelers);
    expect(r.hotels[0].lines[0].text).toBe("Held 10 DBL, rooming needs 8 — extra 2");
    expect(r.hotels[0].lines[0].status).toBe("extra");
  });
  it("enough: equal counts", () => {
    const r = reconcileRoomingVsHolds([H({ rooms: 3 })], [room("1", "dbl"), room("2", "dbl"), room("3", "dbl")]);
    expect(r.hotels[0].lines[0].text).toBe("Need 3 DBL, held 3 — enough");
    expect(r.hotels[0].lines[0].status).toBe("enough");
  });
  it("a type held but not needed is an extra line; a type needed but not held is a shortage line", () => {
    const r = reconcileRoomingVsHolds([H({ room_type: "sngl", rooms: 2 })], [room("1", "dbl")]);
    const byLabel = Object.fromEntries(r.hotels[0].lines.map((l) => [l.label, l]));
    expect(byLabel["SNG"].text).toBe("Held 2 SNG, rooming needs 0 — extra 2");
    expect(byLabel["DBL"].text).toBe("Need 1 DBL, held 0 — shortage 1");
  });
});

describe("hotels are compared separately — sequential stays must not double-count", () => {
  it("Baku holds 10, Tbilisi holds 6, rooming needs 10 → Baku enough, Tbilisi shortage 4", () => {
    const travelers = Array.from({ length: 10 }, (_, i) => room(`r${i}`, "dbl"));
    const holds = [
      H({ hotel_name: "Wyndham Baku", rooms: 10 }),
      H({ hotel_name: "Episode Tbilisi", rooms: 6 }),
    ];
    const r = reconcileRoomingVsHolds(holds, travelers);
    const baku = r.hotels.find((h) => h.hotel === "Wyndham Baku")!;
    const tbi = r.hotels.find((h) => h.hotel === "Episode Tbilisi")!;
    expect(baku.lines[0].status).toBe("enough");
    expect(tbi.lines[0].text).toBe("Need 10 DBL, held 6 — shortage 4");
  });
  it("a hold with a blank hotel name lands under the named bucket for it", () => {
    const r = reconcileRoomingVsHolds([H({ hotel_name: "  ", rooms: 1 })], [room("1", "dbl")]);
    expect(r.hotels[0].hotel).toBe(HOTEL_UNNAMED);
  });
});

describe("what counts as held — binding rows net of released rooms, nothing else", () => {
  it("requested/released/cancelled rows never count as held", () => {
    const travelers = [room("1", "dbl"), room("2", "dbl")];
    const holds = [
      H({ rooms: 2, status: "requested" }),
      H({ rooms: 2, status: "released" }),
      H({ rooms: 2, status: "cancelled" }),
    ];
    const r = reconcileRoomingVsHolds(holds, travelers);
    expect(r.overall).toBe("no_holds");
  });
  it("released rooms are netted off a binding hold", () => {
    const r = reconcileRoomingVsHolds([H({ rooms: 10, rooms_released: 4 })], Array.from({ length: 8 }, (_, i) => room(`r${i}`, "dbl")));
    expect(r.hotels[0].lines[0].text).toBe("Need 8 DBL, held 6 — shortage 2");
  });
  it("legacy confirmed=true rows without a status still bind (0078 back-compat)", () => {
    const r = reconcileRoomingVsHolds([H({ status: null, confirmed: true, rooms: 1 })], [room("1", "dbl")]);
    expect(r.hotels[0].lines[0].status).toBe("enough");
  });
  it("requested rooms ride the line as a suffix and the note — never as held", () => {
    const r = reconcileRoomingVsHolds([H({ rooms: 2, status: "held" }), H({ rooms: 3, status: "requested" })], [room("1", "dbl"), room("2", "dbl")]);
    expect(r.hotels[0].requestedNote).toBe("+3 room(s) requested, waiting for the hotel — not counted as held.");
    expect(r.hotels[0].lines[0].text).toBe("Need 2 DBL, held 2 — enough (+3 requested)");
    expect(r.hotels[0].lines[0].held).toBe(2);
  });
  it("a requested-only hotel still shows its block under no_holds, so the pending ask is visible per type", () => {
    const r = reconcileRoomingVsHolds([H({ rooms: 3, status: "requested" })], [room("1", "dbl"), room("2", "dbl")]);
    expect(r.overall).toBe("no_holds");
    expect(r.hotels[0].lines[0].text).toBe("Need 2 DBL, held 0 — shortage 2 (+3 requested)");
  });
});

describe("TRPL and DBL+EXB are never interchangeable (owner-confirmed distinction)", () => {
  it("a TRPL need is NOT satisfied by DBL+EXB holds — two independent lines", () => {
    const travelers = [room("1", "trpl"), room("2", "trpl")];
    const holds = [H({ room_type: "dbl_exb", rooms: 2 })];
    const r = reconcileRoomingVsHolds(holds, travelers);
    const byLabel = Object.fromEntries(r.hotels[0].lines.map((l) => [l.label, l]));
    expect(byLabel["TRPL"].text).toBe("Need 2 TRPL, held 0 — shortage 2");
    expect(byLabel["DBL+EXB"].text).toBe("Held 2 DBL+EXB, rooming needs 0 — extra 2");
  });
  it("traveler 'exb' rooms compare against DBL+EXB holds — same concept, two spellings", () => {
    const r = reconcileRoomingVsHolds([H({ room_type: "dbl_exb", rooms: 1 })], [room("1", "exb")]);
    expect(r.hotels[0].lines[0].label).toBe("DBL+EXB");
    expect(r.hotels[0].lines[0].status).toBe("enough");
  });
});

describe("missing data is said plainly — never an error, never a guess", () => {
  it("no travelers + binding holds → no_rooming (the calm sentence exists for the screen)", () => {
    const r = reconcileRoomingVsHolds([H({ rooms: 5 })], []);
    expect(r.overall).toBe("no_rooming");
    expect(NO_ROOMING_TEXT).toBe("No rooming yet — nothing to compare. Names usually arrive later; this is not an error.");
  });
  it("named rooms + zero binding holds → no_holds", () => {
    const r = reconcileRoomingVsHolds([], [room("1", "dbl")]);
    expect(r.overall).toBe("no_holds");
    expect(NO_HOLDS_TEXT).toBe("No held rooms to compare against.");
  });
  it("nothing on either side → nothing (the screen hides the panel)", () => {
    expect(reconcileRoomingVsHolds([], []).overall).toBe("nothing");
  });
  it("unrecognised traveler types are reported, not guessed", () => {
    const r = reconcileRoomingVsHolds([H({ rooms: 1 })], [room("1", "dbl"), room("2", "suite"), room("3", "suite")]);
    expect(r.unrecognised).toEqual([{ type: "suite", rooms: 2 }]);
  });
  it("rooms without a type and travelers without a room are counted, not compared", () => {
    const travelers: Traveler[] = [
      room("1", "dbl"),
      { full_name: "X", room_no: "2", room_type: "" },
      { full_name: "Y", room_no: "", room_type: "dbl" },
    ];
    const r = reconcileRoomingVsHolds([H({ rooms: 1 })], travelers);
    expect(r.untypedRooms).toBe(1);
    expect(r.unassignedTravelers).toBe(1);
    expect(r.totalNamedRooms).toBe(2);
  });
  it("travelers entered but no rooms assigned → no_rooming, not an invented comparison", () => {
    const r = reconcileRoomingVsHolds([H({ rooms: 2 })], [{ full_name: "A", room_no: "", room_type: "" }]);
    expect(r.overall).toBe("no_rooming");
  });
});

describe("shortages sort first inside a hotel block", () => {
  it("the line an operator must act on is on top", () => {
    const travelers = [room("1", "dbl"), room("2", "sgl")];
    const holds = [H({ room_type: "dbl", rooms: 5 }), H({ room_type: "sngl", rooms: 0, status: "held" })];
    const r = reconcileRoomingVsHolds(holds, travelers);
    expect(r.hotels[0].lines[0].status).toBe("shortage");
  });
});

describe("review fixes — truth over guesses (S3e-5 adversarial round)", () => {
  it("a fully-entered but untyped rooming list is 'untyped', NOT 'no rooming'", () => {
    const travelers: Traveler[] = [
      { full_name: "A", room_no: "1", room_type: "" },
      { full_name: "B", room_no: "2", room_type: "" },
    ];
    const r = reconcileRoomingVsHolds([H({ rooms: 2 })], travelers);
    expect(r.overall).toBe("untyped");
    expect(r.totalNamedRooms).toBe(2);
  });
  it("an unrecognised HOLD type is reported, never folded into Other", () => {
    const r = reconcileRoomingVsHolds(
      [H({ room_type: "suite", rooms: 3 }), H({ room_type: "dbl", rooms: 1 })],
      [room("1", "dbl")],
    );
    expect(r.unrecognisedHeld).toEqual([{ type: "suite", rooms: 3 }]);
    expect(r.hotels[0].lines.map((l) => l.label)).toEqual(["DBL"]);
  });
  it("a BLANK hold type still means the deliberate 0078 default — Other", () => {
    const r = reconcileRoomingVsHolds([H({ room_type: "", rooms: 2 })], [room("1", "dbl")]);
    const byLabel = Object.fromEntries(r.hotels[0].lines.map((l) => [l.label, l]));
    expect(byLabel["Other"].text).toBe("Held 2 Other, rooming needs 0 — extra 2");
    expect(r.unrecognisedHeld).toEqual([]);
  });
  it("rooms whose occupants disagree on type are counted as mixed — the DBL vs DBL+EXB trap", () => {
    const travelers: Traveler[] = [
      { full_name: "A", room_no: "1", room_type: "dbl" },
      { full_name: "B", room_no: "1", room_type: "dbl" },
      { full_name: "C", room_no: "1", room_type: "exb" },
      { full_name: "D", room_no: "2", room_type: "dbl" },
    ];
    const r = reconcileRoomingVsHolds([H({ rooms: 2 })], travelers);
    expect(r.mixedTypeRooms).toBe(1);
  });
  it("several unnamed hold lines are counted so the screen can warn they may mix hotels", () => {
    const r = reconcileRoomingVsHolds(
      [H({ hotel_name: "", rooms: 4 }), H({ hotel_name: null, rooms: 4 })],
      Array.from({ length: 8 }, (_, i) => room(`r${i}`, "dbl")),
    );
    expect(r.unnamedHoldRows).toBe(2);
    expect(r.hotels[0].hotel).toBe(HOTEL_UNNAMED);
  });
});
