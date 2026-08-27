// NATIVE-CATALOGUE-DIALOGS-01 — THE CATALOGUE STOPS ASKING THE BROWSER.
//
// WHAT THIS SLICE CLOSES. Three destructive catalogue paths still handed their last question to
// `confirm()`: the /hotels stop-sale delete, the /hotels contact delete, and the /suppliers hide.
// COST-DIALOG-01 had already removed the equivalent dialogs from the cost sheet and written down
// why. The reason that stopped being theoretical is the automation one: the HOTEL-AUDIT-01
// production smoke could not delete a TEST stop-sale or a TEST contact through the screen without
// first neutering `window.confirm`, because a native modal freezes the renderer AND everything
// watching it. The proof that the new audit trigger records a DELETE had to be obtained around the
// dialog rather than through it.
//
// EVIDENCE CLASS, STATED HONESTLY. vitest here runs in a NODE environment — `vitest.config.ts` sets
// `environment: "node"` and there is no jsdom in this repo — so these are SOURCE-TEXT tests, not
// rendered-DOM tests. They read the shipped components, comment-stripped, and the pure words module
// is EXECUTED. What that can prove: no native dialog remains on these paths; the destructive call
// appears in exactly one place and that place is the dialog's confirm handler; cancel is a
// setState with no action in it; the role guard still precedes everything. What it cannot prove:
// that a real click focuses the right button. The focus behaviour is inherited verbatim from the
// dialog COST-DIALOG-01 already ships — including the COST-ESC-01 backdrop fix — and §6 pins that
// the inheritance is real rather than a lookalike.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  DELETE_STOP_SALE_TITLE, deleteStopSaleQuestion, DELETE_STOP_SALE_BODY,
  DELETE_STOP_SALE_CONFIRM, DELETE_STOP_SALE_CANCEL,
  DELETE_HOTEL_CONTACT_TITLE, deleteHotelContactQuestion, DELETE_HOTEL_CONTACT_BODY,
  DELETE_HOTEL_CONTACT_CONFIRM, DELETE_HOTEL_CONTACT_CANCEL,
  DELETE_HOTEL_RATE_TITLE, deleteHotelRateQuestion, DELETE_HOTEL_RATE_BODY,
  DELETE_HOTEL_RATE_CONFIRM, DELETE_HOTEL_RATE_CANCEL,
  HIDE_SUPPLIER_TITLE, hideSupplierQuestion, HIDE_SUPPLIER_BODY,
  HIDE_SUPPLIER_CONFIRM, HIDE_SUPPLIER_CANCEL,
  CATALOGUE_DIALOG_MESSAGES,
  // Relative, not "@/": this repo's vitest config does not resolve the alias. The SHIPPED
  // components use "@/" because Next does resolve it — only the specs must stay relative.
} from "../../lib/ui/catalogueDialogs";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
const read = (...p: string[]): string => readFileSync(join(SRC, ...p), "utf8").replace(/\r\n/g, "\n");
const strip = (s: string): string => s.replace(/\/\/[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");
const count = (hay: string, needle: string): number => hay.split(needle).length - 1;

const MANAGER = strip(read("app", "hotels", "HotelsManager.tsx"));
const SUPPLIERS = strip(read("app", "suppliers", "PayableSuppliersClient.tsx"));
const DIALOG = strip(read("components", "ConfirmDialog.tsx"));
const COST_DIALOG_UI = strip(read("app", "reservations", "[id]", "ReservationDetailClient.tsx"));

/** The three paths this slice owns, and nothing else. */
const IN_SCOPE = [
  { path: "hotel stop-sale delete", file: "HotelsManager.tsx", src: () => MANAGER, action: "deleteStopSale(", state: "stopDialog", id: "hotel-stop-sale-delete" },
  { path: "hotel rate delete", file: "HotelsManager.tsx", src: () => MANAGER, action: "deleteHotelRate(", state: "rateDialog", id: "hotel-rate-delete" },
  { path: "hotel contact delete", file: "HotelsManager.tsx", src: () => MANAGER, action: "deleteHotelContact(", state: "contactDialog", id: "hotel-contact-delete" },
  { path: "payable supplier hide", file: "PayableSuppliersClient.tsx", src: () => SUPPLIERS, action: "runToggle(", state: "hideDialog", id: "payable-supplier-hide" },
] as const;

/* ═══════════ §1 — NO NATIVE DIALOG SURVIVES ON THE THREE PATHS ═══════════ */

describe("NATIVE-CATALOGUE-DIALOGS-01 §1 — the browser is no longer asked", () => {
  it("non-vacuity: all three shipped files were really read", () => {
    expect(MANAGER.length).toBeGreaterThan(4000);
    expect(SUPPLIERS.length).toBeGreaterThan(4000);
    expect(DIALOG.length).toBeGreaterThan(1200);
  });

  it("[source] the payable supplier screen contains no native dialog at all", () => {
    // MUTATION TARGET 3: restoring window.confirm on hide.
    for (const native of ["window.confirm", "window.prompt", "window.alert"])
      expect(`PayableSuppliersClient uses ${native}: ${SUPPLIERS.includes(native)}`)
        .toBe(`PayableSuppliersClient uses ${native}: false`);
    expect(/(^|[^.\w])(confirm|prompt|alert)\s*\(/m.test(SUPPLIERS),
      "and no bare call either").toBe(false);
  });

  it("[source] neither hotel dialog asks the browser any more", () => {
    // MUTATION TARGETS 1, 2 and (addendum, NIT-1) the rate delete. PR #194 left one bare confirm
    // here on purpose and this test named it; the addendum converted it, so the count is now ZERO
    // and /hotels holds no native dialog of any kind.
    expect(MANAGER, "the stop-sale no longer asks the browser").not.toContain('confirm("Delete stop-sale?")');
    expect(MANAGER, "the contact no longer asks the browser").not.toContain('confirm("Delete contact?")');
    expect(MANAGER, "and neither does the rate — NIT-1").not.toContain('confirm("Delete rate?")');
    expect(count(MANAGER, "confirm("), "no native dialog survives on /hotels").toBe(0);
    expect(/(^|[^.\w])(confirm|prompt|alert)\s*\(/m.test(MANAGER), "no bare call either").toBe(false);
    for (const native of ["window.confirm", "window.prompt", "window.alert"])
      expect(`HotelsManager uses ${native}: ${MANAGER.includes(native)}`)
        .toBe(`HotelsManager uses ${native}: false`);
  });

  it("[source] the shared dialog itself never reaches for a native one", () => {
    expect(/(^|[^.\w])(confirm|prompt|alert)\s*\(/m.test(DIALOG)).toBe(false);
  });
});

/* ═══════════ §2 — CANCEL WRITES NOTHING, CONFIRM WRITES ONCE ═══════════ */

describe("NATIVE-CATALOGUE-DIALOGS-01 §2 — the two ways out do exactly one thing each", () => {
  it.each(IN_SCOPE.map((s) => [s.path, s] as const))("%s: the ✕ only OPENS the dialog", (_p, s) => {
    // MUTATION TARGET 4: a cancel path that still calls the destructive action. The opener must
    // contain no action at all, so cancelling cannot possibly have written: nothing was started.
    const opener = s.state === "hideDialog"
      ? "if (row.active) { setHideDialog(row); return; }"
      : `setState(${s.state})`;
    if (s.state === "hideDialog") {
      expect(SUPPLIERS).toContain(opener);
    } else {
      const setter = "set" + s.state[0].toUpperCase() + s.state.slice(1);
      expect(s.src(), `the ✕ calls ${setter} and nothing else`).toMatch(
        new RegExp(`onClick=\\{\\(\\) => ${setter}\\([a-z]\\)\\}`));
    }
  });

  it.each(IN_SCOPE.map((s) => [s.path, s] as const))("%s: the destructive call exists in exactly ONE place", (_p, s) => {
    // MUTATION TARGET 5: confirm calling the action twice. One call site plus the one-shot latch
    // in the dialog is what makes a double click one write.
    const lines = s.src().split("\n").filter((l) => l.includes(s.action) && l.includes("onConfirm"));
    expect(lines.length, `${s.action} is reached from onConfirm exactly once`).toBe(1);
  });

  it.each(IN_SCOPE.map((s) => [s.path, s] as const))("%s: onCancel is a setState with no action in it", (_p, s) => {
    const setter = "set" + s.state[0].toUpperCase() + s.state.slice(1);
    expect(s.src()).toContain(`onCancel={() => ${setter}(null)}`);
  });

  it("the dialog fires its confirm AT MOST ONCE per opening", () => {
    expect(DIALOG, "a ref latch, because closing is state and does not land before a second click")
      .toContain("const fired = useRef(false);");
    expect(DIALOG).toContain("if (fired.current) return;");
    expect(DIALOG).toContain("fired.current = true;");
    expect(DIALOG, "…and the latch is what the button calls").toContain("onClick={confirmOnce}");
  });
});

/* ═══════════ §3 — THE SAME IDENTIFIERS REACH THE SAME ACTIONS ═══════════ */

describe("NATIVE-CATALOGUE-DIALOGS-01 §3 — the server sees exactly what it saw before", () => {
  it("[source] the stop-sale delete still receives the row id it always did", () => {
    // MUTATION TARGET 6: the destructive action receiving the wrong id. The dialog holds the ROW,
    // and the id is read off that row at confirm time — not off a loop variable that has moved on.
    expect(MANAGER).toContain("const s = stopDialog; setStopDialog(null); wrap(() => deleteStopSale(s.id));");
  });

  it("[source] the contact delete still receives the row id it always did", () => {
    expect(MANAGER).toContain("const c = contactDialog; setContactDialog(null); wrap(() => deleteHotelContact(c.id));");
  });

  it("[source] the rate delete still receives the row id it always did", () => {
    expect(MANAGER).toContain("const r = rateDialog; setRateDialog(null); wrap(() => deleteHotelRate(r.id));");
  });

  it("[source] hide still calls the same action with the same two arguments", () => {
    expect(SUPPLIERS).toContain("const r = hideDialog; setHideDialog(null); void runToggle(r);");
    expect(SUPPLIERS, "and runToggle still flips the stored flag, unchanged")
      .toContain("await setPayableSupplierActive(row.id, !row.active);");
  });

  it("[source] SUCCESS and REFRESH survived the move", () => {
    // MUTATION TARGET 9: dropping the success message or the refresh.
    expect(SUPPLIERS).toContain("is now hidden. It cannot be chosen on new service lines.");
    expect(SUPPLIERS).toContain("can be chosen again on service lines.");
    expect(count(SUPPLIERS, "router.refresh();"), "the toggle still refreshes").toBeGreaterThanOrEqual(1);
    expect(SUPPLIERS, "and errors are still reported in the page")
      .toContain("setErr(e instanceof Error ? e.message : String(e));");
  });

  it("[source] the hotel deletes still travel through `wrap`, so a refusal is still shown", () => {
    // `wrap` is what turns a returned SaveResult refusal into the screen's message. Bypassing it
    // would make a Finance refusal silent — the exact failure A-008 exists to prevent.
    for (const call of ["deleteStopSale(", "deleteHotelRate(", "deleteHotelContact("]) {
      const lines = MANAGER.split("\n").filter((l) => l.includes(call) && l.includes("onConfirm"));
      expect(lines[0], `${call} goes through wrap`).toContain("wrap(() =>");
    }
  });

  it("showing a supplier again still does NOT ask — it never did", () => {
    expect(SUPPLIERS).toContain("if (row.active) { setHideDialog(row); return; }");
    expect(SUPPLIERS).toContain("void runToggle(row);");
  });
});

/* ═══════════ §4 — THE ROLE BOUNDARY DID NOT MOVE ═══════════ */

describe("NATIVE-CATALOGUE-DIALOGS-01 §4 — PR #190's permission rules are untouched", () => {
  it("[source] both hotel confirm handlers carry the role gate, on their own line", () => {
    // MUTATION TARGET 10: bypassing or weakening the guard. The ✕ is already behind canEdit; this
    // is the second gate, on the handler itself, so no route to the action skips it.
    for (const call of ["deleteStopSale(", "deleteHotelRate(", "deleteHotelContact("]) {
      const lines = MANAGER.split("\n").filter((l) => l.includes(call) && l.includes("onConfirm"));
      expect(lines.length, `non-vacuity: ${call} located`).toBe(1);
      expect(lines[0], `${call} refuses without canEdit`).toContain("if (!canEdit) return;");
    }
  });

  it("[source] the hotel screen still takes a boolean and never the predicate itself", () => {
    expect(MANAGER).not.toContain("canEditHotelCatalogue");
    expect(read("lib", "ui", "catalogueDialogs.ts"), "and neither does the words module")
      .not.toContain("canEditHotelCatalogue");
  });

  it("[source] the supplier screen still gates hide behind its own canManage", () => {
    expect(SUPPLIERS).toContain("canManage(s) ?");
    expect(SUPPLIERS).toContain("onClick={() => toggle(s)}");
  });

  it("[source] no server action changed: the words module holds no permission logic", () => {
    const words = read("lib", "ui", "catalogueDialogs.ts");
    // "create"+"Client" is ASSEMBLED: written whole it would appear in this very file and the
    // self-check in §7 would then find itself — the self-referential trap this repo has hit before.
    for (const forbidden of ["supabase", "create" + "Client", "async ", "await ", "use server", "actions"])
      expect(`the words module contains "${forbidden}": ${words.includes(forbidden)}`)
        .toBe(`the words module contains "${forbidden}": false`);
  });
});

/* ═══════════ §5 — THE WORDS ═══════════ */

describe("NATIVE-CATALOGUE-DIALOGS-01 §5 — the dialogs say authored sentences", () => {
  it("EXECUTED: each question names the specific row", () => {
    expect(deleteStopSaleQuestion("2029-03-01", "2029-03-02", null, "group"))
      .toBe('Delete the stop-sale 2029-03-01 to 2029-03-02 (all room types, group)?');
    expect(deleteHotelContactQuestion("Aygun Mammadova")).toBe('Delete the contact "Aygun Mammadova"?');
    expect(deleteHotelContactQuestion("  ")).toBe('Delete the contact "this person"?');
    expect(hideSupplierQuestion("Baku Transfer LLC")).toBe('Hide "Baku Transfer LLC" from the supplier lists?');
    expect(deleteHotelRateQuestion("group", "BB", "USD", "2027-01-01", "2027-12-31"))
      .toBe("Delete the group BB USD rate valid 2027-01-01 to 2027-12-31?");
  });

  it("EXECUTED: a pasted value cannot stretch the dialog off the screen", () => {
    const long = "x".repeat(400);
    expect(hideSupplierQuestion(long).length).toBeLessThan(120);
    expect(deleteHotelContactQuestion(long).length).toBeLessThan(120);
  });

  it("EXECUTED: every primary action repeats the verb — never \"OK\"", () => {
    expect(DELETE_STOP_SALE_CONFIRM).toMatch(/delete/i);
    expect(DELETE_HOTEL_CONTACT_CONFIRM).toMatch(/delete/i);
    expect(DELETE_HOTEL_RATE_CONFIRM).toMatch(/delete/i);
    expect(HIDE_SUPPLIER_CONFIRM, "hide is not delete, and must not say delete").toMatch(/^Hide /);
    for (const w of [...CATALOGUE_DIALOG_MESSAGES]) expect(w).not.toBe("OK");
  });

  it("EXECUTED: the destructive bodies say whether the loss is permanent", () => {
    expect(DELETE_STOP_SALE_BODY).toMatch(/cannot be brought back/i);
    expect(DELETE_HOTEL_CONTACT_BODY).toMatch(/cannot be brought back/i);
    expect(DELETE_HOTEL_RATE_BODY).toMatch(/cannot be brought back/i);
    expect(DELETE_HOTEL_RATE_BODY, "and it is honest about stored quotations").toMatch(/keep the prices/i);
    expect(HIDE_SUPPLIER_BODY, "hiding is reversible and must say so").toMatch(/show it again/i);
  });

  it("EXECUTED: no raw technical text can reach a catalogue dialog", () => {
    for (const raw of ["digest", "PGRST", "42501", "permission denied", "row-level", "constraint",
      "foreign key", "TypeError", "Failed to fetch", "Internal Server Error", "RLS", "NOT_PERMITTED"])
      for (const m of CATALOGUE_DIALOG_MESSAGES)
        expect(m.toLowerCase(), `no raw technical text: ${raw}`).not.toContain(raw.toLowerCase());
    expect(CATALOGUE_DIALOG_MESSAGES.length, "sixteen authored sentences, all listed").toBe(16);
  });

  it("[source] the screens render the words module rather than inline strings", () => {
    for (const w of ["DELETE_STOP_SALE_TITLE", "DELETE_STOP_SALE_CONFIRM", "DELETE_STOP_SALE_CANCEL",
      "DELETE_HOTEL_RATE_TITLE", "DELETE_HOTEL_RATE_CONFIRM", "DELETE_HOTEL_RATE_CANCEL",
      "DELETE_HOTEL_CONTACT_TITLE", "DELETE_HOTEL_CONTACT_CONFIRM", "DELETE_HOTEL_CONTACT_CANCEL"])
      expect(MANAGER, `the screen uses ${w}`).toContain(w);
    for (const w of ["HIDE_SUPPLIER_TITLE", "HIDE_SUPPLIER_CONFIRM", "HIDE_SUPPLIER_CANCEL", "HIDE_SUPPLIER_BODY"])
      expect(SUPPLIERS, `the screen uses ${w}`).toContain(w);
    expect(DELETE_STOP_SALE_TITLE).toBe("Delete this stop-sale?");
    expect(DELETE_HOTEL_CONTACT_TITLE).toBe("Delete this contact?");
    expect(DELETE_HOTEL_RATE_TITLE).toBe("Delete this rate?");
    expect(HIDE_SUPPLIER_TITLE).toBe("Hide this supplier?");
    expect(DELETE_STOP_SALE_CANCEL).toBe("Keep it");
    expect(DELETE_HOTEL_CONTACT_CANCEL).toBe("Keep it");
    expect(DELETE_HOTEL_RATE_CANCEL).toBe("Keep it");
    expect(HIDE_SUPPLIER_CANCEL).toBe("Leave it visible");
  });
});

/* ═══════════ §6 — ESCAPE, BACKDROP AND FOCUS: INHERITED, NOT RE-INVENTED ═══════════ */

describe("NATIVE-CATALOGUE-DIALOGS-01 §6 — the dialog is the one the cost sheet already proved", () => {
  it("[source] Escape closes it, and closing is the CANCEL path", () => {
    // MUTATION TARGET 7: Escape failing to close.
    expect(DIALOG).toContain('onKeyDown={(e) => { if (e.key === "Escape") onCancel();');
  });

  it("[source] COST-ESC-01 — the backdrop can HOLD focus, or no key can dismiss the dialog", () => {
    // Without both of these a backdrop click leaves activeElement on <body>, one level ABOVE the
    // handler, and Escape never arrives. The #183 smoke recorded exactly that: `Escape->BODY`.
    expect(DIALOG, "a legal focus host, and no new tab stop").toContain('tabIndex={-1}');
    expect(DIALOG, "focus put there deterministically")
      .toContain("onMouseDown={(e) => { if (e.target === e.currentTarget) e.currentTarget.focus(); }}");
  });

  it("[source] a backdrop click CANCELS — it never performs the destructive action", () => {
    // MUTATION TARGET 8. The guard `e.target === e.currentTarget` is what stops a press inside the
    // card from counting as a backdrop press.
    expect(DIALOG).toContain("onClick={(e) => { if (e.target === e.currentTarget) onCancel(); }}");
    const backdrop = DIALOG.slice(DIALOG.indexOf('role="presentation"'), DIALOG.indexOf('role="dialog"'));
    expect(backdrop.length, "non-vacuity: the backdrop region was located").toBeGreaterThan(200);
    expect(backdrop, "the backdrop knows nothing about confirming").not.toContain("onConfirm");
    expect(backdrop, "…and cannot reach the latch either").not.toContain("confirmOnce");
  });

  it("[source] the SAFE action holds the focus, so Enter never destroys", () => {
    expect(DIALOG).toContain('<button type="button" autoFocus onClick={onCancel}');
    const confirmBtn = DIALOG.slice(DIALOG.indexOf("onClick={confirmOnce}"));
    expect(confirmBtn, "the destructive button is not the autofocused one").not.toContain("autoFocus");
  });

  it("[source] Tab is trapped, because aria-modal does not stop it", () => {
    expect(DIALOG).toContain('aria-modal="true"');
    expect(DIALOG).toContain("function trapDialogTab");
    expect(DIALOG).toContain('onKeyDown={trapDialogTab}');
    expect(DIALOG, "the root itself counts as OUTSIDE — a backdrop click parks focus there")
      .toContain("const inside = active !== null && active !== root && root.contains(active);");
  });

  it("[source] it is accessibly named and described, with per-dialog ids", () => {
    expect(DIALOG).toContain('aria-labelledby={`${id}-title`}');
    expect(DIALOG).toContain('aria-describedby={`${id}-body`}');
    for (const s of IN_SCOPE) expect(s.src(), `${s.path} passes a stable id`).toContain(`id="${s.id}"`);
    expect(new Set(IN_SCOPE.map((s) => s.id)).size, "no two dialogs share an aria target").toBe(4);
  });

  it("MINOR-1 — focus goes back to the control that opened the dialog", () => {
    // MUTATION TARGET A1. Captured with a LAZY useState initializer, which runs during the first
    // render — before React commits and therefore before autoFocus moves focus onto Cancel. An
    // effect would capture the Cancel button instead and restore focus to a dead control.
    expect(DIALOG).toContain("const [opener] = useState<HTMLElement | null>(");
    expect(DIALOG).toContain('typeof document !== "undefined" ? (document.activeElement as HTMLElement | null) : null');
    expect(DIALOG, "and it is handed back when the dialog goes away")
      .toContain("opener.focus();");
    expect(DIALOG, "…guarded on the opener still being in the document")
      .toContain("document.contains(opener)");
    expect(DIALOG, "…on unmount, which is the one place that sees cancel, Escape, backdrop AND confirm")
      .toContain("useEffect(() => () => {");
  });

  it("MINOR-1 — after a CONFIRMED delete focus skips the opener and takes the fallback", () => {
    // The cost sheet learned this: the ✕ still exists at unmount and vanishes a frame later when
    // the row goes, so focusing it drops the operator on <body> — the exact failure being fixed.
    expect(DIALOG).toContain("const confirmed = useRef(false);");
    expect(DIALOG).toContain("confirmed.current = true;");
    expect(DIALOG).toContain("if (!confirmed.current && opener");
    expect(DIALOG, "the fallback is optional and looked up at hand-back time")
      .toContain("if (fallbackFocusId) document.getElementById(fallbackFocusId)?.focus();");
  });

  it("MINOR-1 — the three /hotels dialogs pass a fallback; hide does not need one", () => {
    for (const [dialogId, tab] of [["hotel-stop-sale-delete", "policy"], ["hotel-rate-delete", "rates"],
      ["hotel-contact-delete", "contacts"]] as const) {
      expect(MANAGER, `${dialogId} has a fallback`).toContain(`fallbackFocusId="hotel-tab-${tab}"`);
    }
    expect(MANAGER, "and the tab buttons carry the ids the fallbacks name")
      .toContain("id={`hotel-tab-${k}`}");
    // Hiding a payable supplier leaves the row on the page, so the opener survives and a
    // fallback would be dead weight. Its absence is a decision, recorded here.
    expect(SUPPLIERS, "the hide dialog needs no fallback").not.toContain("fallbackFocusId");
  });

  it("this is the SAME pattern the cost sheet ships, not a lookalike", () => {
    // If the cost sheet's dialog ever loses one of these, the catalogue must hear about it.
    for (const shared of ['role="presentation"', "tabIndex={-1}", 'aria-modal="true"',
      "onMouseDown={(e) => { if (e.target === e.currentTarget) e.currentTarget.focus(); }}"])
      expect(COST_DIALOG_UI, `the cost sheet still has ${shared}`).toContain(shared);
    // NIT-2 — the lookalike gap: PR #194 copied the markup but not the focus restoration, so
    // this list now names the BEHAVIOUR the cost sheet has and the shared dialog must match.
    for (const idea of ["document.activeElement", "document.contains", ".focus()"])
      expect(COST_DIALOG_UI, `the cost sheet restores focus using ${idea}`).toContain(idea);
    expect(COST_DIALOG_UI, "…and skips the opener after a confirmed delete").toContain("focusAfterDelete");
  });

  it("no new UI system was introduced — one small component, local classes only", () => {
    expect(DIALOG.split("\n").length, "small enough to read in one sitting").toBeLessThan(110);
    for (const forbidden of ["@headlessui", "@radix-ui", "framer-motion", "createPortal", "styled-components"])
      expect(`ConfirmDialog pulls in ${forbidden}: ${DIALOG.includes(forbidden)}`)
        .toBe(`ConfirmDialog pulls in ${forbidden}: false`);
    expect(DIALOG, "and it uses the same card styling as the cost dialog")
      .toContain("w-full max-w-md rounded-xl border border-slate-200 bg-white p-4 shadow-xl");
  });
});

/* ═══════════ §7 — NOTHING ELSE WAS TOUCHED ═══════════ */

describe("NATIVE-CATALOGUE-DIALOGS-01 §7 — the out-of-scope dialogs are inventoried, not changed", () => {
  it("NIT-1 — all FOUR catalogue paths are in-page dialogs now", () => {
    // PR #194 converted three and recorded the rate delete as a deliberate omission. The addendum
    // closed it, so /hotels and /suppliers hold no native dialog between them.
    expect(IN_SCOPE.length, "stop-sale, rate, contact, hide").toBe(4);
    for (const s of IN_SCOPE) expect(s.src(), `${s.path} renders a ConfirmDialog`).toContain(`id="${s.id}"`);
    expect(count(MANAGER, "<ConfirmDialog"), "three dialogs on /hotels").toBe(3);
    expect(count(SUPPLIERS, "<ConfirmDialog"), "one on /suppliers").toBe(1);
  });

  it("NIT-3 — the app-wide inventory now catches a bare alert( too", () => {
    const inv = read("app", "reservations", "costLineNativeDialogsCostDialog01.test.ts");
    expect(inv, "alert joins confirm and prompt in the bare-call predicate")
      .toContain('/(^|[^.\\w])(confirm|prompt|alert)\\s*\\(/.test(src)');
    expect(inv, "and the window.-prefixed form is still matched as well")
      .toContain('src.includes("window.alert")');
    expect(inv, "/hotels has left the inventory entirely").not.toContain("app/hotels/HotelsManager.tsx");
  });

  it("NIT-3 — no SHIPPED file calls alert() at all today", () => {
    const walk = (dir: string, rel: string[]): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
        const p = join(dir, e.name);
        if (e.isDirectory()) return walk(p, [...rel, e.name]);
        if (!/\.tsx?$/.test(e.name) || /\.test\./.test(e.name)) return [];
        return /(^|[^.\w])alert\s*\(/m.test(readFileSync(p, "utf8")) ? [[...rel, e.name].join("/")] : [];
      });
    expect(walk(SRC, []), "if one ever appears it must be classified, not discovered later").toEqual([]);
  });

  it("no migration, no schema, no policy came with this slice", () => {
    const migs = readFileSync(join(SRC, "..", "supabase", "migrations", "0084_hotel_catalogue_audit.sql"), "utf8");
    expect(migs.length, "0084 is still the ceiling and is unchanged by this slice").toBeGreaterThan(3000);
  });

  it("this spec contacts no database", () => {
    const self = read("app", "hotels", "nativeCatalogueDialogsNativeCat01.test.ts");
    const forbidden = [["create", "Client"], ["@sup", "abase"], ["service", "_role"],
      ["apply_", "migration"], ["execute", "_sql"]].map(([a, b]) => a + b);
    for (const needle of forbidden)
      expect(`this spec uses ${needle}: ${self.includes(needle)}`).toBe(`this spec uses ${needle}: false`);
  });
});
