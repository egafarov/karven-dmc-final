import { describe, it, expect } from "vitest";
import { roomingList } from "./rooming";

const T = [
  { full_name: "A", kind: "adult", room_no: "101", room_type: "dbl" },
  { full_name: "B", kind: "adult", room_no: "101", room_type: "dbl" },
  { full_name: "C", kind: "adult", room_no: "102", room_type: "sgl" },
  { full_name: "D", kind: "child", room_no: "101", room_type: "dbl" },
  { full_name: null, kind: "adult", room_no: "", room_type: "" }, // unassigned, no-name
];

describe("roomingList", () => {
  it("groups by room and counts pax/adults/children/rooms", () => {
    const r = roomingList(T);
    expect(r.rooms.map((x) => x.roomNo)).toEqual(["101", "102"]);
    expect(r.rooms[0].occupants).toHaveLength(3);
    expect(r.unassigned).toHaveLength(1);
    expect(r.totals.pax).toBe(5);
    expect(r.totals.adults).toBe(4);
    expect(r.totals.children).toBe(1);
    expect(r.totals.rooms).toBe(2);
  });
  it("counts rooms by type (distinct rooms, not pax)", () => {
    expect(roomingList(T).totals.byType).toEqual({ dbl: 1, sgl: 1 });
  });
  it("sorts room numbers numerically", () => {
    const r = roomingList([
      { room_no: "2", room_type: "dbl" }, { room_no: "10", room_type: "dbl" }, { room_no: "1", room_type: "sgl" },
    ]);
    expect(r.rooms.map((x) => x.roomNo)).toEqual(["1", "2", "10"]);
  });
  it("empty list -> zero totals", () => {
    expect(roomingList([]).totals).toEqual({ pax: 0, adults: 0, children: 0, rooms: 0, byType: {} });
  });
});
