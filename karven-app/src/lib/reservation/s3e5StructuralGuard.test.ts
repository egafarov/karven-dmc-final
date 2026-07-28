// S3e-5 — STRUCTURAL GUARD for the advisory rooming-vs-holds reconciliation.
// Behaviour is proved in roomingReconciliation.test.ts. What CANNOT be proved there:
// that the screen actually renders the advisory, that the advisory is display-only (no
// actions, no writes), that it stays OFF the partner-facing rooming-list document, and
// that the classifier invents no room-type equivalence beyond the name dictionary.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (...p: string[]) => readFileSync(join(process.cwd(), "src", ...p), "utf8");

const recon = read("lib", "reservation", "roomingReconciliation.ts");
const panel = read("app", "reservations", "[id]", "RoomingHoldsAdvisory.tsx");
const page = read("app", "reservations", "[id]", "page.tsx");
const ui = read("app", "reservations", "[id]", "ReservationDetailClient.tsx");
const roomingDoc = read("app", "reservations", "[id]", "rooming-list", "page.tsx");

describe("S3e-5 — the classifier is pure and invents no equivalence", () => {
  it("no client directive, no DB, no network", () => {
    expect(recon).not.toContain('"use client"');
    expect(recon).not.toContain("supabase");
    expect(recon).not.toContain("fetch(");
    expect(recon).not.toContain("holdActions");
  });
  it("the dictionary is the exact five-name mapping and nothing more", () => {
    expect(recon).toContain('sgl: "sngl", dbl: "dbl", twin: "twn", trpl: "trpl", exb: "dbl_exb",');
  });
  it("hold-side types mirror the same doctrine: blank = the deliberate default, junk = reported", () => {
    expect(recon).toContain("const holdTypeForCompare = (x: unknown): HoldRoomType | null => {");
    expect(recon).toContain('if (s === "") return "other";');
    expect(recon).toContain("unrecognisedHeld:");
  });
  it("mixed-occupant rooms are counted, not silently re-typed", () => {
    expect(recon).toContain("let mixedTypeRooms = 0;");
    expect(recon).toContain("if (kinds.length > 1) mixedTypeRooms += 1;");
  });
  it("TRPL vs DBL+EXB stays an owner-confirmed distinction, stated in the file", () => {
    expect(recon).toContain("TRPL and");
    expect(recon).toContain("DBL+EXB are NEVER treated as interchangeable");
  });
  it("the advisory rule is stated where the next author reads it", () => {
    expect(recon).toContain("ADVISORY ONLY");
    expect(recon).toContain("NEVER releases, requests or edits a hold");
  });
  it("held means BINDING net of released; requested is carried separately; closed rows are skipped", () => {
    expect(recon).toContain("if (!holdBinds(h) && !holdIsActive(h)) continue;");
    expect(recon).toContain("if (holdBinds(h)) {");
    expect(recon).toContain("heldRooms(h)");
  });
  it("the calm no-rooming sentence is locked", () => {
    expect(recon).toContain('export const NO_ROOMING_TEXT = "No rooming yet — nothing to compare. Names usually arrive later; this is not an error.";');
  });
});

describe("S3e-5 — the panel is display-only", () => {
  it("server component: no client directive, no handlers, no forms, no action imports", () => {
    expect(panel).not.toContain('"use client"');
    expect(panel).not.toContain("onClick");
    expect(panel).not.toContain("onBlur");
    expect(panel).not.toContain("<form");
    expect(panel).not.toContain("<button");
    expect(panel).not.toContain("<input");
    expect(panel).not.toContain("holdActions");
  });
  it("says out loud that it is advisory", () => {
    expect(panel).toContain("Advisory only — it blocks nothing and releases nothing; a person decides.");
  });
  it("hides itself when there is nothing on either side", () => {
    expect(panel).toContain('if (recon.overall === "nothing") return null;');
  });
});

describe("S3e-5 — the screen actually renders it, from the data the page already had", () => {
  it("the page computes the reconciliation from the fetched holds + travelers, LIVE statuses only", () => {
    expect(page).toContain('const roomingRecon = ["option", "confirmed", "in_operation"].includes(r.status as string)');
    expect(page).toContain("? reconcileRoomingVsHolds(");
    expect(page).toContain("roomingAdvisory={roomingRecon ? <RoomingHoldsAdvisory recon={roomingRecon} /> : undefined}");
  });
  it("the detail client carries the slot and renders it", () => {
    expect(ui).toContain("roomingAdvisory?: ReactNode }) {");
    expect(ui).toContain("{props.roomingAdvisory}");
  });
});

describe("S3e-5 — internal only: the partner-facing rooming list never shows holds", () => {
  it("the rooming-list document knows nothing of holds or the advisory", () => {
    expect(roomingDoc).not.toContain("RoomingHoldsAdvisory");
    expect(roomingDoc).not.toContain("roomingReconciliation");
    expect(roomingDoc).not.toContain("reservation_hold");
    expect(roomingDoc).not.toContain("shortage");
  });
});
