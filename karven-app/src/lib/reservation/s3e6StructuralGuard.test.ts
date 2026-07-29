// S3e-6 — STRUCTURAL GUARD for the cross-reservation holds board.
// Behaviour is proved in holdsBoard.test.ts. What CANNOT be proved there: that the page
// runs as the signed-in user (no scope widening), that the screen is genuinely read-only
// (no server actions), that it reads the Baku operational day, and that the 1000-row page
// cap is admitted on screen instead of silently pretending completeness.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (...p: string[]) => readFileSync(join(process.cwd(), "src", ...p), "utf8");

const model = read("lib", "reservation", "holdsBoard.ts");
const page = read("app", "holds", "page.tsx");
const screen = read("app", "holds", "HoldsBoardClient.tsx");
const dash = read("app", "dashboard", "page.tsx");

describe("S3e-6 — the board runs as the signed-in user, read-only", () => {
  it("the page uses the user-scoped server client and nothing wider", () => {
    expect(page).toContain('import { createClient } from "@/lib/supabase/server";');
    expect(page).not.toContain("service_role");
    expect(page).not.toContain("SUPABASE_SERVICE");
    expect(page).not.toContain(".rpc(");
  });
  it("the RLS statement is written where the next author reads it", () => {
    expect(page).toContain("RLS (auth_can_see_office) scopes both tables");
    expect(page).toContain("no service-role client");
  });
  it("neither the page nor the screen imports hold ACTIONS — the board reads, people act", () => {
    expect(page).not.toContain("holdActions");
    expect(screen).not.toContain("holdActions");
    expect(screen).not.toContain('"use server"');
  });
  it("the page reads the Baku operational day", () => {
    expect(page).toContain("const today = operationalToday();");
  });
  it("active lines only — released and cancelled stay on their reservation screen", () => {
    expect(page).toContain('.or("status.is.null,status.in.(requested,held)")');
  });
  it("the page size is pinned and ordered so a cap cuts the tail, never the overdue head", () => {
    expect(page).toContain('.order("release_date", { ascending: true, nullsFirst: false })');
    expect(page).toContain(".range(0, 999)");
  });
  it("reservations are fetched by the holds' ids in cap-proof chunks — no silent companion truncation", () => {
    expect(page).toContain('.in("id", resIds.slice(i, i + 100))');
  });
  it("a failed read is SAID, never rendered as a calm empty board", () => {
    expect(page).toContain("const loadError = Boolean(holdErr) || resErr || Boolean(officeErr);");
    expect(screen).toContain("NOT because nothing is held");
  });
  it("a possibly-truncated page is admitted on screen, not silently complete", () => {
    expect(page).toContain("const possiblyTruncated = (holdRows ?? []).length >= 1000;");
    expect(screen).toContain("Showing the first 1000 hold lines by earliest release date");
  });
});

describe("S3e-6 — the model states its rules where they matter", () => {
  it("read-only by design, no auto-actions", () => {
    expect(model).toContain("READ-ONLY BY DESIGN");
    expect(model).toContain("Nothing here auto-releases, auto-cancels or escalates");
  });
  it("closed-reservation HELD lines are KEPT and marked from the one-place text, never hidden", () => {
    expect(model).toContain('Object.freeze(["completed", "cancelled", "archived"])');
    expect(model).toContain('export const CLOSED_STILL_HELD_TEXT = "tour closed — rooms held";');
    expect(model).toContain('r.holdState === "held" && CLOSED_RES_STATUSES.includes(r.resStatus)');
    expect(screen).toContain("{CLOSED_STILL_HELD_TEXT}");
  });
  it("the riskiest unknown — held on option with NO date — outranks every future date", () => {
    // HOLD-SEED-0-ROOMS[A] moved this pin from `binds` to `holdNamesDeadline(h)`. The change is
    // deliberate and this guard is where it had to be declared: "held, but nobody wrote down until
    // when" is only a gap on a line that WOULD name a deadline, and a line standing on zero rooms
    // names none. The clock one line above already reads the same way (holdDeadlineStatus gates on
    // holdNamesDeadline), so pinning both is what stops the board's flag and its countdown drifting.
    expect(model).toContain("noDeadline: holdNamesDeadline(h) && holdDeadlineActionable(res.status, res.start_date, today) && !h.release_date,");
    expect(model).toContain('import { heldRooms, holdIsActive, holdBinds, holdNamesDeadline, type Hold } from "./holds";');
    expect(model).toContain(": r.noDeadline ? 1");
    expect(screen).toContain(">No deadline</span>");
  });
  it("rows whose reservation RLS hid are dropped, not guessed at", () => {
    expect(model).toContain("if (!res || !h.id) continue;");
  });
  it("the clock is the shared per-hold clock, not a private rule", () => {
    expect(model).toContain("clock: holdDeadlineStatus(res.status, h, today, undefined, res.start_date),");
  });
  it("the clock chips take BOTH phrases from the locked vocabulary, never a hand-typed one", () => {
    // S3e-4b: the board and the dashboard panel must print the identical words for the identical
    // row. A hardcoded phrase here is exactly how the two drifted apart the first time.
    expect(screen).toContain("`${T.overdue} ${Math.abs(r.clock.daysLeft ?? 0)}d`");
    expect(screen).toContain("`${T.due_soon} · ${r.clock.daysLeft}d left`");
    // ...and no chip may be built from a phrase typed straight into this screen.
    expect(screen).not.toMatch(/text: `Hotel release/);
  });
  it("row links do not prefetch a heavy dynamic page per visible row", () => {
    expect(screen).toContain("prefetch={false}");
  });
});

describe("S3e-6 — navigation and links", () => {
  it("the dashboard offers the board once", () => {
    expect(dash).toContain('{ href: "/holds", label: "Hotel holds", desc: "Every live hold, deadlines first" },');
  });
  it("every row links to its reservation, where the acting happens", () => {
    expect(screen).toContain("href={`/reservations/${r.reservationId}`}");
  });
});
