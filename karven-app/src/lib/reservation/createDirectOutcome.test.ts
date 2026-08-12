// PFR-CD1 — the create outcome module, EXECUTED. `createDirectReservation` is a "use server" file
// no test can import, so claims about it are pinned in
// app/reservations/createDirectRawDigestPfrCd1.test.ts — but the sentences, the classifier and the
// form's reaction are pure, and they run here.

import { describe, it, expect } from "vitest";
import {
  type CreateDirectOutcome, CREATE_DIRECT_KINDS, CREATE_SENTENCES, CREATE_MIRRORED,
  createDirectCreated, createDirectRefused, createDirectUnconfirmed, isCreateDirectOutcome,
  createDirectFailure, createDirectTone, createDirectReaction,
  CREATE_PARTNER_REQUIRED, CREATE_COMPANY_REQUIRED, CREATE_DATES_REQUIRED, CREATE_DATES_ORDER,
  CREATE_PAX_REQUIRED, CREATE_PARTNER_LINK_DENIED, CREATE_NOT_PERMITTED, CREATE_FINANCE_READ_ONLY,
  CREATE_PARTNER_NOT_VISIBLE, CREATE_PARTNER_OTHER_OFFICE, CREATE_WRITE_REFUSED,
  CREATE_WRITE_UNCONFIRMED, CREATE_NO_ID, CREATE_ACTION_UNCONFIRMED,
} from "./createDirectOutcome";
import {
  validateDirectCreate, emptyDirectCreateDraft,
  PARTNER_REQUIRED_FOR_DIRECT, DIRECT_COMPANY_NAME_REQUIRED, DATES_REQUIRED_FOR_DIRECT,
  DATE_ORDER_FOR_DIRECT, PAX_REQUIRED_FOR_DIRECT,
} from "./directUi";
import { reservationWriteTone } from "./reservationWriteOutcome";
import { discardDraftTone, discardDiscarded, discardRefused, discardUnconfirmed } from "./discardDraftOutcome";

const msg = (o: CreateDirectOutcome): string => (o.kind === "created" ? "" : o.message);

describe("§1 the union carries an id, and the guard insists on a usable one", () => {
  it("has exactly three kinds and the constructors build them", () => {
    expect(CREATE_DIRECT_KINDS).toEqual(["created", "refused", "unconfirmed"]);
    expect(createDirectCreated("r-1")).toEqual({ kind: "created", reservationId: "r-1" });
    expect(createDirectRefused("m")).toEqual({ kind: "refused", message: "m" });
    expect(createDirectUnconfirmed("m")).toEqual({ kind: "unconfirmed", message: "m" });
  });

  it("a `created` with no usable id is NOT an outcome — it would navigate to the list", () => {
    expect(isCreateDirectOutcome({ kind: "created", reservationId: "r-1" })).toBe(true);
    for (const bad of ["", "   ", null, undefined, 0, {}])
      expect(isCreateDirectOutcome({ kind: "created", reservationId: bad }),
        `id ${JSON.stringify(bad)} must not pass`).toBe(false);
    expect(isCreateDirectOutcome({ kind: "refused", message: "m" })).toBe(true);
    expect(isCreateDirectOutcome({ kind: "unconfirmed", message: "m" })).toBe(true);
    expect(isCreateDirectOutcome({ kind: "refused" })).toBe(false);
    for (const junk of [null, undefined, "r-1", 0, true, [], { kind: "saved" }, {}])
      expect(isCreateDirectOutcome(junk), `${JSON.stringify(junk)} is not an outcome`).toBe(false);
  });
});

describe("§2 coupling — the mirror and the server cannot drift apart", () => {
  it("every mirrored refusal QUOTES the client mirror's own constant, verbatim", () => {
    expect(CREATE_MIRRORED).toHaveLength(5);
    for (const [sentence, mirrored] of CREATE_MIRRORED) {
      expect(sentence, `must quote: ${mirrored}`).toContain(mirrored);
      expect(sentence.startsWith(mirrored), "and quote it FIRST, so the rule is read before the remedy").toBe(true);
      expect(sentence.length, "…and then add something").toBeGreaterThan(mirrored.length);
    }
  });

  it("…and those constants are the ones `validateDirectCreate` actually returns", () => {
    // The coupling is only worth anything if the mirror still uses them. Executed, not assumed.
    const base = { ...emptyDirectCreateDraft(), startDate: "2026-08-01", endDate: "2026-08-05", pax: 2 };
    expect(validateDirectCreate({ ...base, partnerId: "" }, true)).toBe(PARTNER_REQUIRED_FOR_DIRECT);
    expect(validateDirectCreate({ ...base, partnerName: "" }, false)).toBe(DIRECT_COMPANY_NAME_REQUIRED);
    expect(validateDirectCreate({ ...base, partnerId: "p1", startDate: "" }, true)).toBe(DATES_REQUIRED_FOR_DIRECT);
    expect(validateDirectCreate({ ...base, partnerId: "p1", endDate: "2026-07-01" }, true)).toBe(DATE_ORDER_FOR_DIRECT);
    expect(validateDirectCreate({ ...base, partnerId: "p1", pax: 0 }, true)).toBe(PAX_REQUIRED_FOR_DIRECT);
    expect(validateDirectCreate({ ...base, partnerId: "p1" }, true), "and a good draft passes").toBeNull();
  });

  it("PCL-01's link refusal is reused, not restated", () => {
    // It promises nothing it cannot deliver — its own header explains at length why it must not
    // say "an Admin can link it later". Rewriting it here would have thrown that away.
    expect(CREATE_PARTNER_LINK_DENIED).toContain("Type the company name instead.");
    expect(CREATE_PARTNER_LINK_DENIED, "and it must NOT promise a later link")
      .not.toMatch(/link (it|the partner) later/i);
  });
});

describe("§3 the classifier — decided, or never heard back", () => {
  it("a coded answer is a REFUSAL: the database processed the insert and rejected it", () => {
    for (const code of ["42501", "23505", "23514", "P0001", "PGRST116"]) {
      const out = createDirectFailure({ code });
      expect(out.kind, code).toBe("refused");
      expect(msg(out)).toBe(CREATE_WRITE_REFUSED);
      expect(createDirectTone(out)).toBe("err");
    }
  });

  it("NO code means NO answer — amber, and it must NOT say nothing was created", () => {
    // This is the branch that matters most in this whole family. Every other write on the direct
    // line is idempotent or guarded; pressing "Create reservation" twice makes TWO bookings. A red
    // "nothing was created" on a lost answer is not merely inaccurate, it is the instruction that
    // produces the duplicate.
    for (const err of [{ code: "" }, { code: null }, {}, null, undefined]) {
      const out = createDirectFailure(err);
      expect(out.kind, JSON.stringify(err)).toBe("unconfirmed");
      expect(msg(out)).toBe(CREATE_WRITE_UNCONFIRMED);
      expect(createDirectTone(out)).toBe("warn");
      expect(msg(out).toLowerCase()).not.toContain("nothing was created");
      expect(msg(out).toLowerCase(), "it sends them to look FIRST").toContain("look for it before you try again");
    }
  });

  it("it reads the CODE and never the message", () => {
    const out = createDirectFailure({ code: "42501", message: "permission denied for table reservation" } as { code: string });
    expect(JSON.stringify(out)).not.toContain("permission denied");
    expect(JSON.stringify(out)).not.toContain("42501");
    expect(msg(out)).toBe(CREATE_WRITE_REFUSED);
  });
});

describe("§4 the form's reaction — only a real creation leaves the page", () => {
  it("a created reservation is `done` and carries the id to navigate to", () => {
    expect(createDirectReaction(createDirectCreated("res-42")))
      .toEqual({ done: true, reservationId: "res-42", message: "", tone: "ok" });
  });

  it("every refusal keeps the operator on the form, in red, with its own sentence", () => {
    for (const sentence of [
      CREATE_PARTNER_REQUIRED, CREATE_COMPANY_REQUIRED, CREATE_DATES_REQUIRED, CREATE_DATES_ORDER,
      CREATE_PAX_REQUIRED, CREATE_PARTNER_LINK_DENIED, CREATE_NOT_PERMITTED,
      CREATE_FINANCE_READ_ONLY, CREATE_PARTNER_NOT_VISIBLE, CREATE_PARTNER_OTHER_OFFICE,
      CREATE_WRITE_REFUSED,
    ]) {
      const r = createDirectReaction(createDirectRefused(sentence));
      expect(r.done, `NOTHING WAS CREATED — ${sentence}`).toBe(false);
      expect(r.reservationId, "and there is nowhere to navigate").toBe("");
      expect(r.message).toBe(sentence);
      expect(r.tone).toBe("err");
    }
  });

  it("a lost answer is AMBER, never the red of a decision", () => {
    for (const sentence of [CREATE_WRITE_UNCONFIRMED, CREATE_NO_ID, CREATE_ACTION_UNCONFIRMED]) {
      const r = createDirectReaction(createDirectUnconfirmed(sentence));
      expect(r).toEqual({ done: false, reservationId: "", message: sentence, tone: "warn" });
    }
  });

  it("ANYTHING it does not recognise is a lost answer, never a navigation", () => {
    // The action this replaced resolved with a BARE STRING id. A stale bundle handing one back
    // must not be read as a success by a form that would then push `/reservations/undefined`.
    for (const junk of [undefined, null, "", "res-42", 0, 1, true, {}, [],
      { kind: "created" }, { kind: "created", reservationId: "" }, { kind: "saved" },
      { kind: "refused" }, { reservationId: "res-42" }]) {
      const r = createDirectReaction(junk);
      expect(r.done, `${JSON.stringify(junk)} must not be read as a creation`).toBe(false);
      expect(r.reservationId).toBe("");
      expect(r.message).toBe(CREATE_ACTION_UNCONFIRMED);
      expect(r.tone).toBe("warn");
    }
  });

  it("it never reads `.message` off a thrown Error", () => {
    const digest = new Error(
      "An error occurred in the Server Components render. The specific message is omitted in "
      + "production builds to avoid leaking sensitive details. A digest property is included on "
      + "this error instance which may provide more details about the nature of the error.");
    const r = createDirectReaction(digest);
    expect(r).toEqual({ done: false, reservationId: "", message: CREATE_ACTION_UNCONFIRMED, tone: "warn" });
    expect(r.message).not.toContain("digest");
  });

  it("the four write modules on this line agree on the three tones, kind for kind", () => {
    expect(createDirectTone(createDirectCreated("r"))).toBe(reservationWriteTone({ kind: "saved" }));
    expect(createDirectTone(createDirectCreated("r"))).toBe(discardDraftTone(discardDiscarded()));
    expect(createDirectTone(createDirectRefused("m"))).toBe(reservationWriteTone({ kind: "refused", message: "m" }));
    expect(createDirectTone(createDirectRefused("m"))).toBe(discardDraftTone(discardRefused("m", false)));
    expect(createDirectTone(createDirectUnconfirmed("m"))).toBe(reservationWriteTone({ kind: "unconfirmed", message: "m" }));
    expect(createDirectTone(createDirectUnconfirmed("m"))).toBe(discardDraftTone(discardUnconfirmed("m")));
  });
});

describe("§5 no sentence this module can print carries database or framework text", () => {
  const BANNED = [
    "digest", "application error", "client-side exception", "server components",
    "omitted in production", "an error occurred in the",
    "pgrst", "42501", "23505", "p0001", "sqlstate", "row-level security", "permission denied",
    "quotation_id", "partner_id", "expected_pax", "tenant_settings", "public.reservation",
    "yyyy-mm-dd", "null", "undefined", "error:",
  ];

  it("all fourteen are operator prose, and the list really is all of them", () => {
    expect(CREATE_SENTENCES).toHaveLength(14);
    expect(new Set(CREATE_SENTENCES).size, "no two sentences are the same string").toBe(14);
    for (const s of CREATE_SENTENCES) {
      const low = s.toLowerCase();
      for (const bad of BANNED) expect(low, `a sentence must not carry "${bad}"`).not.toContain(bad);
      expect(s.length, `long enough to be a sentence: ${s}`).toBeGreaterThan(45);
      expect(s.length, `short enough to read: ${s}`).toBeLessThan(220);
      expect(s, `punctuated: ${s}`).toMatch(/[.!?]$/);
    }
  });

  it("every refusal says nothing was created; the three lost answers deliberately do not", () => {
    const LOST = [CREATE_WRITE_UNCONFIRMED, CREATE_NO_ID, CREATE_ACTION_UNCONFIRMED];
    for (const s of CREATE_SENTENCES) {
      if (LOST.includes(s)) {
        expect(s.toLowerCase(), `a lost answer must claim nothing: ${s}`).not.toContain("nothing was created");
        expect(s.toLowerCase(), "and must send them to look FIRST").toContain("look for it before you try again");
      } else {
        expect(s.toLowerCase(), `a refusal states its own harmlessness: ${s}`).toContain("nothing was created");
      }
    }
  });

  it("each sentence names ONE next move, and none invents a control this screen lacks", () => {
    for (const s of CREATE_SENTENCES)
      expect(s.toLowerCase(), `a next move: ${s}`)
        .toMatch(/try again|sign in again|ask (your administrator|the office)|type the company name/);
    // The create form has no Discard and no Cancel-the-draft button — those belong to the bar on
    // the NEXT screen. A sentence borrowed from PFR-DD1 or PFR-FD1 would point at nothing.
    for (const s of CREATE_SENTENCES) {
      expect(s.toLowerCase(), `not the discard advice: ${s}`).not.toContain("cancel it instead");
      expect(s.toLowerCase(), `not the finalize advice: ${s}`).not.toContain("finalize");
      expect(s.toLowerCase(), `and not the refresh advice — this form has nothing to refresh: ${s}`)
        .not.toContain("refresh the page");
    }
  });

  it("the two 'wrong partner' sentences are DIFFERENT, because the remedies differ", () => {
    // "not visible" and "another office" were two distinct throws before this slice and stay two
    // distinct sentences. Collapsing them would tell an operator who can plainly see the partner
    // in their own list that it does not exist.
    expect(CREATE_PARTNER_NOT_VISIBLE).not.toBe(CREATE_PARTNER_OTHER_OFFICE);
    expect(CREATE_PARTNER_OTHER_OFFICE.toLowerCase()).toContain("another office");
    expect(CREATE_PARTNER_NOT_VISIBLE.toLowerCase(), "…and the opaque one stays opaque")
      .not.toContain("another office");
    expect(CREATE_PARTNER_NOT_VISIBLE.toLowerCase(), "it must not confirm the record exists either")
      .not.toContain("does not exist");
  });
});
