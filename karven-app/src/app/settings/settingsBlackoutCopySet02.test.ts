/**
 * SET-02 — /settings told a Supervisor the page was read-only, then saved what they typed.
 *
 * THE DEFECT, and it was a copy defect standing in front of a real production write. The six
 * tenant-configuration sections are correctly protected — gated in the page, disabled as a
 * fieldset, Save controls absent, server actions role-checked, RLS restricted to Admin and
 * Master. The blackout calendar is deliberately different: a Supervisor MAY write it, and it has
 * no Save button, because every field commits when the operator leaves it and the kind dropdown
 * commits the moment it changes. The banner above all of that said, to every role that is not
 * Admin or Master:
 *     "Read-only — only Admin/Master can edit company settings."
 * So the one operator who can write on this page was the one told they could not. Tabbing out of
 * an edited blackout date wrote to production, after the screen had said it would not.
 *
 * WHAT IS HELD HERE:
 *   the SENTENCES — one per permission state, authored in a pure module, each true of the page
 *   the operator is actually looking at;
 *   the SUPERVISOR WARNING — the blackout calendar is named as editable AND as self-saving,
 *   which is the whole point of the slice;
 *   the SILENCE for Admin and Master — an operator who may change everything is told nothing is
 *   read-only, because it is not;
 *   the AUTHORISATION, unchanged and re-proved rather than assumed: the page's two role lists,
 *   the seven server-action gates, and the single blackout gate shared by create, update and
 *   delete;
 *   the PERSISTENCE, unchanged: the blur-saves are still there, still five of them, and the
 *   section still has no Save button — the copy claims that, so the copy must prove it.
 *
 * Source assertions read COMMENT-STRIPPED code, so a sentence in a comment can never satisfy one.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  settingsPermissionNotice,
  SETTINGS_NOTICE_BLACKOUT_EDITOR, SETTINGS_NOTICE_READ_ONLY, SETTINGS_PERMISSION_NOTICES,
  SETTINGS_ADMIN_ONLY_SECTIONS, SETTINGS_ADMIN_ONLY_WHO,
} from "../../lib/settings/permissionNotice";
import { SETTINGS_WRITE_SUBJECTS } from "../../lib/settings/writeOutcome";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");

/** Line comments BEFORE block comments, and a line comment must OPEN at a line start, after
 *  whitespace or after an opener — the rule this repo settled on after a stripper that ran the
 *  other way round ate a regular expression's closing delimiter along with the code behind it. */
const strip = (s: string): string =>
  s.replace(/(^|[\s;{(=,])\/\/[^\n]*|\/\*[\s\S]*?\*\//gm, (_m, p1) => (p1 === undefined ? "" : p1));
const raw = (...p: string[]): string => readFileSync(join(SRC, ...p), "utf8").replace(/\r\n/g, "\n");
const code = (...p: string[]): string => strip(raw(...p));
const count = (h: string, n: string): number => h.split(n).length - 1;

const CLIENT = () => code("app", "settings", "SettingsClient.tsx");
const PAGE = () => code("app", "settings", "page.tsx");
const BLACKOUT = () => code("app", "settings", "BlackoutManager.tsx");
const NOTICE = () => code("lib", "settings", "permissionNotice.ts");

const ADMIN_MASTER = { canEdit: true, canEditBlackout: true };
const SUPERVISOR = { canEdit: false, canEditBlackout: true };
const READER = { canEdit: false, canEditBlackout: false };

/* ─────────────────────────────────────────────────────────────────────────────
   1 · ONE SENTENCE PER STATE, and no state without one
   ────────────────────────────────────────────────────────────────────────── */

describe("SET-02 §1 — the notice is chosen by permission, and is total", () => {
  it("all four combinations answer, and only the two that need a warning get one", () => {
    const all = [ADMIN_MASTER, { canEdit: true, canEditBlackout: false }, SUPERVISOR, READER]
      .map((p) => settingsPermissionNotice(p));
    expect(all[0], "an Admin or Master is told nothing").toBeNull();
    expect(all[1], "and the combination the role lists cannot produce is still answered").toBeNull();
    expect(all[2]).toBe(SETTINGS_NOTICE_BLACKOUT_EDITOR);
    expect(all[3]).toBe(SETTINGS_NOTICE_READ_ONLY);
    expect(new Set(all.filter(Boolean)).size, "the two sentences are different sentences").toBe(2);
    expect(SETTINGS_PERMISSION_NOTICES).toEqual([SETTINGS_NOTICE_BLACKOUT_EDITOR, SETTINGS_NOTICE_READ_ONLY]);
  });

  it("it is pure: the same permissions answer the same way, always", () => {
    for (const p of [ADMIN_MASTER, SUPERVISOR, READER])
      expect(settingsPermissionNotice(p)).toBe(settingsPermissionNotice({ ...p }));
  });

  it("no sentence leaks a field name, a role identifier or a database word", () => {
    for (const s of SETTINGS_PERMISSION_NOTICES)
      for (const bad of ["digest", "PGRST", "42501", "permission denied", "row-level", "constraint",
        "foreign key", "TypeError", "Failed to fetch", "tenant_settings", "blackout_id",
        "canEditBlackout", "canEdit", "profile", "RLS", "policy", "null", "undefined"])
        expect(s.toLowerCase(), bad).not.toContain(bad.toLowerCase());
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   2 · SUPERVISOR — the restriction is accurate, and it NAMES the sections
   ────────────────────────────────────────────────────────────────────────── */

describe("SET-02 §2 — a Supervisor is told exactly what is not theirs", () => {
  const sup = settingsPermissionNotice(SUPERVISOR) as string;

  it("the Admin/Master-only sections are listed, not summarised as 'this page'", () => {
    expect(sup).toContain(`Only ${SETTINGS_ADMIN_ONLY_WHO} can change the ${SETTINGS_ADMIN_ONLY_SECTIONS}`);
    for (const section of ["company settings", "brands", "FX", "quote and commercial defaults", "numbering"])
      expect(SETTINGS_ADMIN_ONLY_SECTIONS, section).toContain(section);
    expect(sup, "and it says what they CAN do with them").toContain("you can read them here, not change them");
  });

  it("the role phrase is the SAME one the refusal uses — one dialect, proved, not trusted", () => {
    expect(SETTINGS_ADMIN_ONLY_WHO).toBe(SETTINGS_WRITE_SUBJECTS.saveSettings.who);
    for (const s of SETTINGS_PERMISSION_NOTICES) expect(s).toContain(SETTINGS_WRITE_SUBJECTS.saveSettings.who);
    expect(SETTINGS_WRITE_SUBJECTS.updateBlackout.who, "and a Supervisor really is a blackout editor")
      .toBe("an Admin, Master or Supervisor");
  });

  it("it never calls the page read-only for someone who can write on it", () => {
    expect(sup).not.toContain("Read-only");
    expect(sup).not.toContain("read-only");
    expect(sup, "the sentence this slice removes").not.toContain("only Admin/Master can edit company settings");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   3 · SUPERVISOR — the blackout exception, and the auto-save it hides
   ────────────────────────────────────────────────────────────────────────── */

describe("SET-02 §3 — the editable section is named, and so is the way it saves", () => {
  const sup = settingsPermissionNotice(SUPERVISOR) as string;

  it("the blackout calendar is stated as editable, and as being below", () => {
    expect(sup).toContain("blackout calendar");
    expect(sup).toContain("at the bottom of this page IS yours to edit");
  });

  it("the auto-save is stated in the two ways it actually happens", () => {
    expect(sup, "leaving an edited field").toContain("leaving a field you have changed saves it immediately");
    expect(sup, "and the kind dropdown, which commits on selection").toContain("choosing a different kind saves it immediately");
    expect(sup).toContain("it saves on its own");
  });

  it("and that there is nothing to press and nothing to take back", () => {
    expect(sup).toContain("There is no Save button for the blackout calendar, and no undo");
  });

  it("the warning survives as ONE sentence a person can act on — no jargon, no field names", () => {
    expect(sup).not.toContain("onBlur");
    expect(sup).not.toContain("auto-save");
    expect(sup).not.toContain("autosave");
    expect(sup.split(". ").length, "three sentences, not a paragraph").toBeLessThanOrEqual(4);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   4 · ADMIN / MASTER — nothing here is read-only, so nothing here says it is
   ────────────────────────────────────────────────────────────────────────── */

describe("SET-02 §4 — no false read-only language can reach an editor", () => {
  it("the notice for an Admin or Master is nothing at all", () => {
    expect(settingsPermissionNotice(ADMIN_MASTER)).toBeNull();
  });

  it("the screen prints the banner ONLY when a sentence exists", () => {
    const c = CLIENT();
    expect(c).toContain("const permissionNotice = settingsPermissionNotice({ canEdit, canEditBlackout });");
    expect(c).toContain("{permissionNotice && <div");
    // Four, and each one is a different thing: the module PATH in the import, the const, the
    // guard and the text. The imported FUNCTION is `settingsPermissionNotice`, whose upper-case
    // `P` puts it outside this count — which is why the path, not the symbol, is the fourth.
    expect(count(c, "permissionNotice"), "import path, const, guard, text").toBe(4);
    expect(c).toContain('from "@/lib/settings/permissionNotice";');
  });

  it("the screen authors no permission copy of its own any more", () => {
    const c = CLIENT();
    expect(c, "the sentence this slice replaces").not.toContain("only Admin/Master can edit company settings");
    expect(c, "and no read-only claim is left hard-coded in the screen").not.toContain("Read-only");
    expect(c).not.toContain("read-only");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   5 · FINANCE / REGULAR — truthful, and complete about the blackout section too
   ────────────────────────────────────────────────────────────────────────── */

describe("SET-02 §5 — a role that may change nothing is told exactly that", () => {
  const ro = settingsPermissionNotice(READER) as string;

  it("it still opens with the house read-only wording", () => {
    expect(ro.startsWith("Read-only — ")).toBe(true);
    expect(ro).toContain(`only ${SETTINGS_ADMIN_ONLY_WHO} can change the ${SETTINGS_ADMIN_ONLY_SECTIONS}`);
  });

  it("and it now accounts for the blackout calendar, which the old sentence never mentioned", () => {
    expect(ro).toContain("the blackout calendar below is read-only for you as well");
    expect(ro).toContain("Nothing on this page can be changed from your account");
  });

  it("it never invites them to edit anything", () => {
    expect(ro).not.toContain("yours to edit");
    expect(ro).not.toContain("saves it immediately");
    expect(ro).not.toContain("no undo");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   6 · AUTHORISATION — unchanged, and re-proved rather than assumed
   ────────────────────────────────────────────────────────────────────────── */

describe("SET-02 §6 — this slice changed words, not who may write", () => {
  it("the page still derives the same two role lists", () => {
    const p = PAGE();
    expect(p).toContain('const canEdit = ["admin", "master"].includes(profile?.role ?? "");');
    expect(p).toContain('const canEditBlackout = ["admin", "master", "supervisor"].includes(profile?.role ?? "");');
    expect(count(p, '"supervisor"'), "supervisor appears in exactly ONE list on this page").toBe(1);
  });

  it("the seven server-action gates are exactly the ones that were there", () => {
    const a = code("app", "settings", "actions.ts");
    const b = code("app", "settings", "blackoutActions.ts");
    const d = code("app", "settings", "brandActions.ts");
    expect(count(a, '["admin", "master"].includes(role)'), "five tenant-settings writes").toBe(5);
    expect(count(b, '["admin", "master", "supervisor"].includes(ctx.role)'), "one blackout gate").toBe(1);
    expect(count(d, '["admin", "master"].includes(ctx.role)'), "one brand gate").toBe(1);
    const gates = [a, b, d].flatMap((src) =>
      [...src.matchAll(/\[([^\]]*)\]\.includes\((?:ctx\.)?role\)/g)].map((m) => m[1]));
    expect(gates.sort()).toEqual([
      '"admin", "master"', '"admin", "master"', '"admin", "master"', '"admin", "master"',
      '"admin", "master"', '"admin", "master"', '"admin", "master", "supervisor"',
    ]);
  });

  it("only the blackout section is handed the Supervisor permission", () => {
    const c = CLIENT();
    expect(c).toContain("<BlackoutManager blackouts={blackouts} canEdit={canEditBlackout} />");
    expect(count(c, "canEdit={canEditBlackout}"), "one section, and only one").toBe(1);
    expect(count(c, "canEdit={canEdit}"), "FX, quote/doc, commercial, numbering, brands").toBe(5);
    expect(c, "and the six configuration sections are still disabled as one block")
      .toContain('<fieldset disabled={!canEdit} className="space-y-4">');
    expect(count(c, "{canEdit && <button onClick={save}"), "their Save button is still gated").toBe(1);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   7 · THE BLACKOUT MATRIX — one gate, shared by create, update and delete
   ────────────────────────────────────────────────────────────────────────── */

describe("SET-02 §7 — create, update and delete answer to the same role list", () => {
  it("there is ONE gate, and all three actions ask it before doing anything", () => {
    const b = code("app", "settings", "blackoutActions.ts");
    expect(count(b, "async function gate()"), "one gate function").toBe(1);
    expect(count(b, "const { ctx, allowed } = await gate();"), "asked by all three").toBe(3);
    expect(count(b, 'if (!allowed) return { kind: "not_permitted" };'), "and refused the same way").toBe(3);
    for (const fn of ["createBlackout", "updateBlackout", "deleteBlackout"])
      expect(b, fn).toContain(`export async function ${fn}`);
  });

  it("the copy's claim that a Supervisor may edit blackouts is the code's claim too", () => {
    const b = code("app", "settings", "blackoutActions.ts");
    expect(b).toContain('["admin", "master", "supervisor"].includes(ctx.role)');
    expect(settingsPermissionNotice(SUPERVISOR)).toContain("IS yours to edit");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   8 · PERSISTENCE — the auto-save the banner now describes is still exactly that
   ────────────────────────────────────────────────────────────────────────── */

describe("SET-02 §8 — nothing about saving moved; the screen only stopped hiding it", () => {
  it("five fields still commit on blur, and the kind dropdown still commits on change", () => {
    const bm = BLACKOUT();
    expect(count(bm, "onBlur={(e) => run(SETTINGS_WRITE_SUBJECTS.updateBlackout"),
      "country, city, name, from, to").toBe(5);
    expect(count(bm, "onChange={(e) => run(SETTINGS_WRITE_SUBJECTS.updateBlackout"),
      "the kind select").toBe(1);
  });

  it("the section still has no Save button — the sentence says so, so it is proved", () => {
    const bm = BLACKOUT();
    expect(count(bm, "<button"), "only Add and Delete; nothing saves an existing row").toBe(2);
    expect(bm).toContain("+ Add blackout");
    expect(bm).toContain('aria-label="Delete blackout"');
  });

  it("the notice module persists nothing, reads nothing and decides no role", () => {
    const n = NOTICE();
    for (const bad of ["supabase", "createClient", "fetch(", "insert(", "update(", "delete(",
      "upsert(", "revalidate", "useState", "process.env", "Date", "async "])
      expect(n, bad).not.toContain(bad);
    for (const bad of ['"admin"', '"master"', '"supervisor"', "profile?.role", ".includes(role)"])
      expect(n, bad).not.toContain(bad);
    expect(n, "and it imports nothing at all").not.toMatch(/^\s*import\s/m);
  });

  it("the screen gained no new write path", () => {
    const c = CLIENT();
    expect(c).not.toContain('"use server"');
    expect(c).toContain('import { saveSettings } from "./actions";');
    expect(count(c, 'from "./actions"'), "still exactly one server-action module").toBe(1);
  });
});
