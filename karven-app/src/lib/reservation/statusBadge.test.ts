/**
 * QUOTEMULTIRES-UI-02 — ONE reservation-status vocabulary, and a guard that keeps it one.
 *
 * The operational cockpit owns the house treatment for a reservation status. This module copies
 * that mapping so other screens can reach it, which is exactly the situation in which two
 * taxonomies quietly drift apart. The last test here reads the cockpit's OWN source and asserts
 * the two are still character-for-character identical, so the copy cannot rot unnoticed.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { RESERVATION_STATUSES, RESERVATION_LABEL, type ReservationStatus } from "../quote/status";
import {
  RESERVATION_BADGE_CLASS, RESERVATION_BADGE_UNKNOWN_CLASS, RESERVATION_STATUS_UNKNOWN_LABEL,
  isReservationStatus, reservationBadgeClass, reservationStatusLabel,
} from "./statusBadge";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
const COCKPIT = readFileSync(resolve(SRC, "app", "reservations", "ReservationsClient.tsx"), "utf8");

/** The cockpit's own `const badge = (s: ReservationStatus) => ({ … }[s]);` object, parsed. */
function cockpitBadgeMap(): Record<string, string> {
  const head = "const badge = (s: ReservationStatus) => ({";
  const at = COCKPIT.indexOf(head);
  expect(at, "the cockpit's badge map has moved — this guard must be re-aimed").toBeGreaterThan(-1);
  const end = COCKPIT.indexOf("}[s]);", at);
  expect(end, "the cockpit's badge map never closes").toBeGreaterThan(at);
  const body = COCKPIT.slice(at + head.length, end);
  const out: Record<string, string> = {};
  for (const [, key, value] of body.matchAll(/(\w+)\s*:\s*"([^"]*)"/g)) out[key] = value;
  return out;
}

describe("QUOTEMULTIRES-UI-02 — the taxonomy is the database's, not a new one", () => {
  it("covers exactly the seven statuses the check constraint permits, and no more", () => {
    expect(Object.keys(RESERVATION_BADGE_CLASS).sort()).toEqual([...RESERVATION_STATUSES].sort());
    expect(RESERVATION_STATUSES).toHaveLength(7);
  });

  it("every status has a non-empty authored label and a non-empty pill", () => {
    for (const s of RESERVATION_STATUSES) {
      expect(RESERVATION_LABEL[s].trim().length, s).toBeGreaterThan(0);
      expect(RESERVATION_BADGE_CLASS[s].trim().length, s).toBeGreaterThan(0);
    }
  });

  it("no two statuses share a pill — they must stay distinguishable", () => {
    expect(new Set(Object.values(RESERVATION_BADGE_CLASS)).size).toBe(RESERVATION_STATUSES.length);
    expect(new Set(Object.values(RESERVATION_LABEL)).size).toBe(RESERVATION_STATUSES.length);
  });

  it("cancelled is red and nothing else is; the success colour belongs to completed alone", () => {
    expect(RESERVATION_BADGE_CLASS.cancelled).toContain("red");
    for (const s of RESERVATION_STATUSES) {
      if (s !== "cancelled") expect(RESERVATION_BADGE_CLASS[s], s).not.toContain("red-100");
      if (s !== "completed") expect(RESERVATION_BADGE_CLASS[s], s).not.toContain("emerald");
    }
    expect(RESERVATION_LABEL.cancelled).toBe("Cancelled");
  });
});

describe("QUOTEMULTIRES-UI-02 — reading a status", () => {
  it("recognises the seven and nothing else", () => {
    for (const s of RESERVATION_STATUSES) expect(isReservationStatus(s), s).toBe(true);
    for (const junk of ["", " ", "OPTION", "cancelled ", "teleported", null, undefined, 7, {}]) {
      expect(isReservationStatus(junk), JSON.stringify(junk)).toBe(false);
    }
  });

  it("answers with the authored label, never the database token", () => {
    for (const s of RESERVATION_STATUSES) expect(reservationStatusLabel(s)).toBe(RESERVATION_LABEL[s]);
    expect(reservationStatusLabel("option")).toBe("Option / Waiting Confirmation");
  });

  it("an unknown status is reported as unknown, in words, wearing no status colour", () => {
    for (const junk of ["teleported", "", null, undefined, 42]) {
      expect(reservationStatusLabel(junk)).toBe(RESERVATION_STATUS_UNKNOWN_LABEL);
      expect(reservationBadgeClass(junk)).toBe(RESERVATION_BADGE_UNKNOWN_CLASS);
    }
    expect(RESERVATION_STATUS_UNKNOWN_LABEL).not.toMatch(/null|undefined|enum|status_/i);
    expect(RESERVATION_STATUS_UNKNOWN_LABEL).toMatch(/^[A-Z][A-Za-z ]+$/);
  });

  it("the neutral pill is not one of the seven", () => {
    expect(Object.values(RESERVATION_BADGE_CLASS)).not.toContain(RESERVATION_BADGE_UNKNOWN_CLASS);
  });
});

describe("QUOTEMULTIRES-UI-02 — the copy cannot drift from the cockpit", () => {
  it("the cockpit still defines its badge map where this guard looks", () => {
    const parsed = cockpitBadgeMap();
    expect(Object.keys(parsed).sort()).toEqual([...RESERVATION_STATUSES].sort());
  });

  it("every pill is character-for-character the cockpit's", () => {
    const parsed = cockpitBadgeMap();
    for (const s of RESERVATION_STATUSES) {
      expect(parsed[s], `${s} has drifted from app/reservations/ReservationsClient.tsx`)
        .toBe(RESERVATION_BADGE_CLASS[s as ReservationStatus]);
    }
  });

  it("the cockpit still labels its pill from RESERVATION_LABEL, so the words match too", () => {
    expect(COCKPIT).toContain("{RESERVATION_LABEL[r.status]}");
  });
});
