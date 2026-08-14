// PFR-TPL1 — the delete-template outcome module, EXECUTED rather than described.
//
// The action and the screen that use it are "use server" / "use client" files this runner cannot
// import, so every claim those files can only be READ for is proved here by running the pure
// functions they call.
//
// The defect this covers: deleting a program template reported all four of its outcomes by
// throwing, and the Templates screen printed the caught error raw. In a production build that is
// Next's own page text plus a `digest`; in development it was PostgreSQL naming an internal
// constraint. The everyday case — a template that has been used by a quotation — had no authored
// sentence at all.

import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  type DeleteTemplateOutcome, DELETE_TEMPLATE_KINDS, DELETE_TEMPLATE_SENTENCES, FK_VIOLATION_CODE,
  templateDeleted, templateDeleteRefused, templateDeleteUnconfirmed, isDeleteTemplateOutcome,
  deleteTemplateFailure, deleteTemplateTone, deleteTemplateReaction,
  TEMPLATE_NOT_PERMITTED, TEMPLATE_IN_USE, TEMPLATE_ALREADY_GONE, TEMPLATE_DELETE_REFUSED,
  TEMPLATE_DELETE_UNCONFIRMED, TEMPLATE_DELETE_ACTION_UNCONFIRMED,
} from "./deleteTemplateOutcome";
import { reservationWriteTone } from "../reservation/reservationWriteOutcome";
import { quotationWriteTone } from "../quote/quotationWriteOutcome";
import { discardDraftTone } from "../reservation/discardDraftOutcome";
import { createDirectTone } from "../reservation/createDirectOutcome";

/** REC-1 (PR #147) — a Windows checkout gives CRLF in the WORKING TREE even though the repository
 *  stores LF, so any needle that spans a line break must be matched against normalised text or it
 *  passes in CI and fails on the owner's machine. Every file read below goes through this. */
const normalizeSource = (s: string): string => s.split(/\r?\n/).join("\n");

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, "..", "..", "..");
const MIGRATIONS = join(APP, "supabase", "migrations");
const migration = (f: string) => normalizeSource(readFileSync(join(MIGRATIONS, f), "utf8"));

describe("§1 the union and its guard", () => {
  it("has exactly three kinds and the constructors build them", () => {
    expect(DELETE_TEMPLATE_KINDS).toEqual(["deleted", "refused", "unconfirmed"]);
    expect(templateDeleted()).toEqual({ kind: "deleted" });
    expect(templateDeleteRefused("x")).toEqual({ kind: "refused", message: "x" });
    expect(templateDeleteUnconfirmed("y")).toEqual({ kind: "unconfirmed", message: "y" });
  });

  it("recognises the three real shapes and nothing else", () => {
    expect(isDeleteTemplateOutcome(templateDeleted())).toBe(true);
    expect(isDeleteTemplateOutcome(templateDeleteRefused("m"))).toBe(true);
    expect(isDeleteTemplateOutcome(templateDeleteUnconfirmed("m"))).toBe(true);
    // The shapes a stale bundle or a broken boundary can actually hand back. `undefined` is the
    // one that matters most: it is EXACTLY what the previous version of this action resolved with
    // on success, so it must never be read as a deletion by the new screen.
    for (const junk of [undefined, null, "", "deleted", 0, 1, true, [], {}, { kind: "gone" }])
      expect(isDeleteTemplateOutcome(junk), String(junk)).toBe(false);
  });

  it("a refusal without a sentence is not a refusal", () => {
    // An empty red box tells an operator nothing at all, so a message-less refusal must fall
    // through to the browser's own amber sentence rather than render blank.
    expect(isDeleteTemplateOutcome({ kind: "refused" })).toBe(false);
    expect(isDeleteTemplateOutcome({ kind: "refused", message: 7 })).toBe(false);
    expect(isDeleteTemplateOutcome({ kind: "unconfirmed" })).toBe(false);
  });
});

describe("§2 no sentence this module can print carries database or framework text", () => {
  /** Fragments only Postgres, PostgREST or Next produce. If any of them reaches an operator the
   *  slice has failed, whatever else it got right. */
  const BANNED = [
    "digest", "application error", "server components", "client-side exception",
    "an error occurred in the", "omitted in production",
    "pgrst", "42501", "23503", "permission denied", "row-level security", "rls",
    "violates", "constraint", "foreign key", "relation ", "column ",
    "program_template", "quotation_template_id_fkey", "template_id", "supabase", "postgres",
    "error:", "undefined", "null",
  ];

  it("EVERY sentence, not a remembered subset, is clean", () => {
    // Driven off the module's own exported list so a sentence added later cannot escape the ban by
    // not being named here.
    expect(DELETE_TEMPLATE_SENTENCES).toHaveLength(6);
    for (const s of DELETE_TEMPLATE_SENTENCES) {
      const low = s.toLowerCase();
      for (const bad of BANNED) expect(low, `"${s}" leaks "${bad}"`).not.toContain(bad);
    }
  });

  it("every sentence names the one next move, and none of them is a dead end", () => {
    // PFR-FD1's rule, inherited: a refusal with no next move is a support call. "ask your
    // administrator" counts — it is a real move — but "try again" alone does not on the path where
    // trying again cannot work.
    for (const s of DELETE_TEMPLATE_SENTENCES) {
      expect(s.length, `"${s}" is too terse to be a sentence`).toBeGreaterThan(60);
      expect(/refresh|sign in|ask your administrator|look/i.test(s), `"${s}" names no next move`).toBe(true);
      expect(s.endsWith("."), `"${s}" is not punctuated`).toBe(true);
    }
  });

  it("only the sentences that can PROVE it say nothing was deleted", () => {
    // The four decided paths may promise it, because a code (or a deterministic refusal before the
    // table is touched) is proof the statement was processed and rejected.
    for (const s of [TEMPLATE_NOT_PERMITTED, TEMPLATE_IN_USE, TEMPLATE_ALREADY_GONE, TEMPLATE_DELETE_REFUSED])
      expect(s.toLowerCase(), `"${s}" should state the world`).toContain("nothing was deleted");
    // The two lost-answer paths must NOT: the row may well be gone, and claiming otherwise is how
    // a screen loses an operator's trust for good.
    for (const s of [TEMPLATE_DELETE_UNCONFIRMED, TEMPLATE_DELETE_ACTION_UNCONFIRMED]) {
      expect(s.toLowerCase(), `"${s}" must not claim an outcome`).not.toContain("nothing was deleted");
      expect(s.toLowerCase(), `"${s}" must say it does not know`).toContain("cannot tell");
    }
  });

  it("THE ANTI-PROBE SENTENCE KEEPS BOTH CAUSES — it must never collapse to one", () => {
    // ADDENDUM / MINOR-1. `TEMPLATE_ALREADY_GONE` is the answer to a zero-row delete, and a
    // zero-row delete has TWO indistinguishable causes: the row is gone, or RLS hides it because
    // it belongs to another office. Saying only "already deleted" would confirm that no such
    // template exists; saying only "not yours" would confirm that it DOES exist and belongs to
    // someone else. Either half alone turns this screen's delete button into a probe for the
    // existence of other offices' templates — and the sentence would still have passed every
    // other test in this file, because it would still be long, punctuated, and name a next move.
    // So both halves are pinned by name, and so is the disjunction that keeps them undecided.
    expect(TEMPLATE_ALREADY_GONE, "the gone half").toContain("was already deleted");
    expect(TEMPLATE_ALREADY_GONE, "the not-yours half").toContain("not yours to delete");
    expect(TEMPLATE_ALREADY_GONE, "…and neither is asserted over the other")
      .toContain("already deleted, or it is not yours to delete");
    // It must not resolve the ambiguity from the other direction either, by claiming the record
    // does or does not exist.
    for (const tell of ["does not exist", "no such template", "was never", "belongs to"])
      expect(TEMPLATE_ALREADY_GONE.toLowerCase(), `"${tell}" would answer the probe`).not.toContain(tell);
  });

  it("the in-use sentence explains itself and promises no control that does not exist", () => {
    // The whole value of this one is the REASON. Without it, the template an operator uses most is
    // also the one that silently refuses to go away.
    expect(TEMPLATE_IN_USE).toContain("used to build at least one quotation");
    // It must not name a count or a quotation: the foreign key is enforced by the database, which
    // sees rows in offices this operator may not know about.
    expect(TEMPLATE_IN_USE).not.toMatch(/\b\d+\b/);
    // And it must not invent a screen. KARVEN has no archive flag on a template and no list of
    // "quotations built from this template" — the impossible-instruction defect PR #142 fixed.
    expect(TEMPLATE_IN_USE.toLowerCase()).not.toContain("archive");
    expect(TEMPLATE_IN_USE.toLowerCase()).not.toContain("unlink");
    expect(TEMPLATE_IN_USE.toLowerCase()).not.toContain("delete the quotation");
  });
});

describe("§3 the classifier reads the CODE, and only the code", () => {
  it("a foreign-key violation is the IN-USE refusal, not the generic one", () => {
    expect(FK_VIOLATION_CODE).toBe("23503");
    expect(deleteTemplateFailure({ code: "23503" })).toEqual({ kind: "refused", message: TEMPLATE_IN_USE });
  });

  it("the code is TRIMMED, so a padded one still finds its authored sentence", () => {
    // ADDENDUM / NIT-1. `.trim()` in the classifier is deliberate, not decoration: supabase-js has
    // no contract that forbids whitespace around a code, and an untrimmed " 23503 " would fall
    // through to the generic refusal — the operator would lose the one sentence that explains why
    // their most-used template will not go away. Pinned so nobody removes the trim as noise.
    for (const padded of [" 23503", "23503 ", " 23503 ", "\t23503\n"])
      expect(deleteTemplateFailure({ code: padded }), JSON.stringify(padded))
        .toEqual({ kind: "refused", message: TEMPLATE_IN_USE });
    // …and the trim does not invent an answer out of blank space: whitespace alone is still no
    // answer at all, which must stay amber.
    for (const blank of [" ", "\t", "\n"])
      expect(deleteTemplateFailure({ code: blank }), JSON.stringify(blank))
        .toEqual({ kind: "unconfirmed", message: TEMPLATE_DELETE_UNCONFIRMED });
  });

  it("any OTHER coded answer is a decision, so nothing was deleted", () => {
    for (const code of ["42501", "PGRST116", "23505", "P0001", "22P02"])
      expect(deleteTemplateFailure({ code }), code)
        .toEqual({ kind: "refused", message: TEMPLATE_DELETE_REFUSED });
  });

  it("NO code means we never heard back — amber, never a red refusal", () => {
    // supabase-js returns a dropped socket and a constraint violation in the SAME `error` field,
    // so "we got an error object" says nothing about whether the row is still there.
    for (const err of [{}, { code: null }, { code: "" }, { code: "   " }, null, undefined])
      expect(deleteTemplateFailure(err), JSON.stringify(err))
        .toEqual({ kind: "unconfirmed", message: TEMPLATE_DELETE_UNCONFIRMED });
  });

  it("the MESSAGE is never read, however loudly it asks to be", () => {
    // This is the whole defect in one assertion. A driver sentence carrying the constraint name
    // must change nothing about the answer, and must not appear in it.
    const raw = 'update or delete on table "program_template" violates foreign key constraint '
      + '"quotation_template_id_fkey" on table "quotation"';
    const withMessage = deleteTemplateFailure({ code: "23503", message: raw } as { code: string });
    expect(withMessage).toEqual(deleteTemplateFailure({ code: "23503" }));
    const messageOnly = deleteTemplateFailure({ message: raw } as unknown as { code?: string });
    // No code at all: the sentence is loud, but it is not an answer. Amber.
    expect(messageOnly).toEqual({ kind: "unconfirmed", message: TEMPLATE_DELETE_UNCONFIRMED });
    for (const o of [withMessage, messageOnly])
      expect(o.kind === "deleted" ? "" : o.message).not.toContain("program_template");
  });
});

describe("§4 the reaction — what the screen does, computed here", () => {
  it("only a real deletion is done, and it says nothing", () => {
    expect(deleteTemplateReaction(templateDeleted())).toEqual({ done: true, message: "", tone: "ok" });
  });

  it("NO FALSE SUCCESS: every non-deletion keeps the row and shows its sentence", () => {
    const refused = deleteTemplateReaction(templateDeleteRefused(TEMPLATE_ALREADY_GONE));
    expect(refused).toEqual({ done: false, message: TEMPLATE_ALREADY_GONE, tone: "err" });
    const inUse = deleteTemplateReaction(templateDeleteRefused(TEMPLATE_IN_USE));
    expect(inUse).toEqual({ done: false, message: TEMPLATE_IN_USE, tone: "err" });
    const lost = deleteTemplateReaction(templateDeleteUnconfirmed(TEMPLATE_DELETE_UNCONFIRMED));
    expect(lost).toEqual({ done: false, message: TEMPLATE_DELETE_UNCONFIRMED, tone: "warn" });
  });

  it("an unrecognised answer is amber and never green", () => {
    // `undefined` is what the OLD action resolved with on success. A stale bundle handing one back
    // must not be read as "the template is gone" by a screen that would then refresh and show it
    // still sitting there with no explanation.
    for (const junk of [undefined, null, "ok", 1, {}, { kind: "DELETED" }, { kind: "refused" }]) {
      const r = deleteTemplateReaction(junk);
      expect(r.done, String(junk)).toBe(false);
      expect(r.tone, String(junk)).toBe("warn");
      expect(r.message, String(junk)).toBe(TEMPLATE_DELETE_ACTION_UNCONFIRMED);
    }
  });

  it("a lost answer is NEVER painted as a decided refusal", () => {
    expect(deleteTemplateReaction(templateDeleteUnconfirmed("m")).tone).toBe("warn");
    expect(deleteTemplateReaction(undefined).tone).not.toBe("err");
  });
});

describe("§5 tone is total, and now FIVE modules agree kind for kind", () => {
  it("every kind has a tone, and only a completed deletion is green", () => {
    const all: DeleteTemplateOutcome[] = [
      templateDeleted(), templateDeleteRefused("m"), templateDeleteUnconfirmed("m"),
    ];
    for (const o of all) expect(["ok", "warn", "err"]).toContain(deleteTemplateTone(o));
    expect(all.filter((o) => deleteTemplateTone(o) === "ok")).toHaveLength(1);
    expect(deleteTemplateTone(templateDeleted())).toBe("ok");
  });

  it("the promised generalisation is FIVE examples overdue, so the agreement is asserted instead", () => {
    // lib/reservation/reservationWriteOutcome said the shape should be lifted into one module "the
    // moment a THIRD screen needs it". PR #144 was the third, PR #145 the fourth, and this is the
    // fifth. The debt is deliberately not paid inside a one-button ticket — see this module's
    // header — and THIS is what stands in for it: all five mappings must agree, kind for kind, or
    // one screen starts spelling "amber" differently from the rest of the app.
    const success = deleteTemplateTone(templateDeleted());
    const refused = deleteTemplateTone(templateDeleteRefused("m"));
    const unknown = deleteTemplateTone(templateDeleteUnconfirmed("m"));
    expect([success, refused, unknown]).toEqual(["ok", "err", "warn"]);

    expect(quotationWriteTone({ kind: "saved" })).toBe(success);
    expect(reservationWriteTone({ kind: "saved" })).toBe(success);
    expect(discardDraftTone({ kind: "discarded" })).toBe(success);
    expect(createDirectTone({ kind: "created", reservationId: "r" })).toBe(success);

    expect(quotationWriteTone({ kind: "refused", message: "m" })).toBe(refused);
    expect(reservationWriteTone({ kind: "refused", message: "m" })).toBe(refused);
    expect(discardDraftTone({ kind: "refused", message: "m", offerCancel: false })).toBe(refused);
    expect(createDirectTone({ kind: "refused", message: "m" })).toBe(refused);

    expect(quotationWriteTone({ kind: "unconfirmed", message: "m" })).toBe(unknown);
    expect(reservationWriteTone({ kind: "unconfirmed", message: "m" })).toBe(unknown);
    expect(discardDraftTone({ kind: "unconfirmed", message: "m" })).toBe(unknown);
    expect(createDirectTone({ kind: "unconfirmed", message: "m" })).toBe(unknown);
  });
});

describe("§6 the 23503 claim is coupled to the schema, not to a memory of it", () => {
  it("0049 declares the quotation reference WITHOUT a cascade — which is why 23503 happens", () => {
    const m = migration("0049_tour_library_capture.sql");
    expect(m).toContain("alter table public.quotation add column if not exists template_id    uuid references public.program_template(id);");
    // …and the version-history reference DOES cascade, which is why it can never raise 23503 and
    // why TEMPLATE_IN_USE is free to blame a quotation without hedging.
    expect(m).toContain("template_id uuid not null references public.program_template(id) on delete cascade,");
  });

  it("NO OTHER non-cascading reference to program_template exists in any migration", () => {
    // If a later migration adds one, TEMPLATE_IN_USE starts telling operators something untrue on
    // that path. This fails the build here instead, which is the only place that can still fix it.
    const offenders: string[] = [];
    for (const f of readdirSync(MIGRATIONS).filter((n) => n.endsWith(".sql"))) {
      const text = normalizeSource(readFileSync(join(MIGRATIONS, f), "utf8"));
      for (const line of text.split("\n")) {
        if (!/references\s+public\.program_template\s*\(\s*id\s*\)/i.test(line)) continue;
        if (/on\s+delete\s+cascade/i.test(line)) continue;
        offenders.push(`${f}: ${line.trim()}`);
      }
    }
    expect(offenders, "exactly one non-cascading reference is expected").toHaveLength(1);
    expect(offenders[0]).toContain("0049_tour_library_capture.sql");
    expect(offenders[0]).toContain("public.quotation");
  });
});
