import { describe, it, expect } from "vitest";
import {
  isValidQuotationTransition, isValidReservationTransition,
  canConvert, convertQuotation, shouldArchive, makeReservationCode,
  nextQuotationStatuses, nextReservationStatuses,
} from "./status";

describe("quotation transitions", () => {
  it("allows sensible forward moves", () => {
    expect(isValidQuotationTransition("draft", "sent")).toBe(true);
    expect(isValidQuotationTransition("sent", "follow_up")).toBe(true);
    expect(isValidQuotationTransition("expired", "revised")).toBe(true);
  });
  it("won and lost are terminal; won not reachable manually", () => {
    expect(nextQuotationStatuses("won")).toEqual([]);
    expect(nextQuotationStatuses("lost")).toEqual([]);
    expect(isValidQuotationTransition("draft", "won")).toBe(false); // only via convert
  });
});

describe("reservation transitions", () => {
  it("option -> confirmed -> in_operation -> completed -> archived", () => {
    expect(isValidReservationTransition("option", "confirmed")).toBe(true);
    expect(isValidReservationTransition("confirmed", "in_operation")).toBe(true);
    expect(isValidReservationTransition("in_operation", "completed")).toBe(true);
    expect(isValidReservationTransition("completed", "archived")).toBe(true);
  });
  it("can cancel up to operation but not after completion", () => {
    expect(isValidReservationTransition("option", "cancelled")).toBe(true);
    expect(isValidReservationTransition("in_operation", "cancelled")).toBe(true);
    expect(isValidReservationTransition("completed", "cancelled")).toBe(false);
  });
  it("cancelled and archived are terminal", () => {
    expect(nextReservationStatuses("cancelled")).toEqual([]);
    expect(nextReservationStatuses("archived")).toEqual([]);
  });
});

describe("convert", () => {
  it("sets quotation WON and reservation OPTION", () => {
    expect(convertQuotation("sent")).toEqual({ quotationStatus: "won", reservationStatus: "option" });
    expect(convertQuotation("draft").reservationStatus).toBe("option");
  });
  it("cannot convert a won or lost quotation", () => {
    expect(canConvert("won")).toBe(false);
    expect(canConvert("lost")).toBe(false);
    expect(() => convertQuotation("won")).toThrow();
  });
});

describe("auto-archive (completed + 14 days after tour end)", () => {
  it("not before 14 days", () => {
    expect(shouldArchive("completed", "2026-07-20", "2026-08-02")).toBe(false); // 13 days
    expect(shouldArchive("completed", "2026-07-20", "2026-08-03")).toBe(true);  // 14 days
  });
  it("only completed reservations archive", () => {
    expect(shouldArchive("confirmed", "2026-07-20", "2027-01-01")).toBe(false);
  });
});

describe("reservation code", () => {
  it("formats R-YYMMDD-XXXX deterministically with injected now/rand", () => {
    const code = makeReservationCode(new Date("2026-06-27T00:00:00Z"), () => 0.5);
    expect(code).toMatch(/^R-260627-[0-9A-F]{4}$/);
  });
});
