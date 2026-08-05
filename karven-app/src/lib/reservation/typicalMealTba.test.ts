// TYPICAL MEAL / TBA quick-add — alpha MVP, owner decision "option C: name only".
//
// The feature is small; the thing that needs guarding is what it must NOT do. A direct service line
// has no settable sell currency (0073 derives it from the reservation), while meal defaults are
// deliberately priced in free-form local currencies. Copying `price_pp` into `sellUnitPrice` would
// denominate 45 AZN as 45 USD — inventing roughly 2.5x revenue on the COMMON path for a Caucasus
// DMC. So most of this file exists to prove the price cannot get in.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  TBA_SUFFIX, TYPICAL_MEAL_CATEGORY, TYPICAL_MEAL_NAME_MAX,
  TYPICAL_MEAL_COUNTRY_MAX, TYPICAL_MEAL_LABEL_SEP,
  typicalMealTbaName, typicalMealOptionLabel, mealTbaDraft, type TypicalMealOption,
} from "./typicalMealTba";
import { emptyServiceLineDraft, validateServiceLineDraft, lineTotal, type ServiceLineDraft } from "./directUi";
import { SERVICE_LINE_CATEGORIES } from "./direct";

const SRC = join(process.cwd(), "src");
const read = (...p: string[]) => readFileSync(join(SRC, ...p), "utf8");
const HELPER = read("lib", "reservation", "typicalMealTba.ts");
const PANEL = read("app", "reservations", "[id]", "DirectServicesPanel.tsx");
const PAGE = read("app", "reservations", "[id]", "page.tsx");
const FINAL = read("app", "reservations", "[id]", "final-itinerary", "page.tsx");

const strip = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").split(/\r?\n/).filter((l) => !l.trim().startsWith("//")).join("\n");

const opt = (o: Partial<TypicalMealOption>): TypicalMealOption =>
  ({ id: "m1", meal_kind: "Lunch", label: null, ...o });

describe("the name: <MEAL LABEL OR KIND> - TBA", () => {
  it("uses the label when there is one, uppercased", () => {
    expect(typicalMealTbaName(opt({ label: "Asian lunch", meal_kind: "Lunch" }))).toBe("ASIAN LUNCH - TBA");
  });

  it("falls back to the meal kind when there is no label", () => {
    expect(typicalMealTbaName(opt({ meal_kind: "Dinner" }))).toBe("DINNER - TBA");
    expect(typicalMealTbaName(opt({ meal_kind: "Lunch", label: "   " })), "blank label is not a label").toBe("LUNCH - TBA");
  });

  it("'Both' becomes the generic MEAL — it is not a noun a client would read", () => {
    expect(typicalMealTbaName(opt({ meal_kind: "Both" }))).toBe("MEAL - TBA");
    expect(typicalMealTbaName(opt({ meal_kind: "both" })), "case-insensitive").toBe("MEAL - TBA");
  });

  it("survives junk without producing a nameless line", () => {
    expect(typicalMealTbaName(opt({ meal_kind: "" }))).toBe("MEAL - TBA");
    expect(typicalMealTbaName({ id: "x", meal_kind: undefined as unknown as string })).toBe("MEAL - TBA");
  });

  it("the - TBA suffix is never truncated away, even by a very long label", () => {
    // Truncating the suffix would turn a placeholder into what reads like a real, booked service.
    const long = typicalMealTbaName(opt({ label: "x".repeat(400) }));
    expect(long.endsWith(TBA_SUFFIX)).toBe(true);
    expect(long.length).toBeLessThanOrEqual(TYPICAL_MEAL_NAME_MAX);
  });

  it("always ends in the suffix, for every kind", () => {
    for (const k of ["Lunch", "Dinner", "Both"])
      expect(typicalMealTbaName(opt({ meal_kind: k })).endsWith(TBA_SUFFIX)).toBe(true);
  });
});

describe("the draft: category, empty supplier, zero money", () => {
  const base = (): ServiceLineDraft => emptyServiceLineDraft(24);
  const made = () => mealTbaDraft(base(), opt({ label: "Asian lunch" }));

  it("files under restaurant, and that is a real category", () => {
    expect(made().category).toBe("restaurant");
    expect(TYPICAL_MEAL_CATEGORY).toBe("restaurant");
    expect((SERVICE_LINE_CATEGORIES as readonly string[]).includes(TYPICAL_MEAL_CATEGORY)).toBe(true);
    expect(TYPICAL_MEAL_CATEGORY, "a gala is its own category and a different commercial animal").not.toBe("gala");
  });

  it("leaves the supplier empty — a promised meal has no supplier yet", () => {
    expect(made().supplierId).toBe("");
  });

  it("sets BOTH prices to zero", () => {
    expect(made().sellUnitPrice).toBe(0);
    expect(made().costUnitPrice).toBe(0);
  });

  it("clears a price the operator typed for a different service", () => {
    // Picking a meal must not inherit a stale number from the draft it lands in.
    const dirty: ServiceLineDraft = { ...base(), name: "Gala dinner", sellUnitPrice: 95, costUnitPrice: 60, supplierId: "abc" };
    const out = mealTbaDraft(dirty, opt({ label: "Asian lunch" }));
    expect(out.sellUnitPrice).toBe(0);
    expect(out.costUnitPrice).toBe(0);
    expect(out.supplierId).toBe("");
    expect(out.name).toBe("ASIAN LUNCH - TBA");
  });

  it("keeps everything the operator already set — it PATCHES, it does not rebuild", () => {
    const started: ServiceLineDraft = {
      ...base(), serviceDate: "2026-09-14", sellBasis: "pp", sellQty: 24,
      costBasis: "total", costQty: 1, costCurrency: "AZN", note: "vegetarian x3",
    };
    const out = mealTbaDraft(started, opt({ label: "Asian lunch" }));
    expect(out.serviceDate).toBe("2026-09-14");
    expect(out.sellBasis).toBe("pp");
    expect(out.sellQty, "the pax count survives").toBe(24);
    expect(out.costBasis).toBe("total");
    expect(out.costCurrency, "an untouched field stays untouched").toBe("AZN");
    expect(out.note).toBe("vegetarian x3");
  });

  it("the result is SAVEABLE — zero cost is what keeps it supplier-less and valid", () => {
    // validateServiceLineDraft demands a supplier once cost > 0. That rule is why this MVP holds
    // cost at 0, and this asserts the two agree rather than assuming it.
    expect(validateServiceLineDraft(made())).toBeNull();
    expect(lineTotal(made().costBasis, made().costQty, made().costUnitPrice)).toBe(0);
    const withCost: ServiceLineDraft = { ...made(), costUnitPrice: 40 };
    expect(validateServiceLineDraft(withCost), "…and the rule really does bite when cost appears")
      .toBe("Supplier is required when the service has a supplier cost.");
  });

  it("produces ONE draft — never a list, never a batch", () => {
    const out = mealTbaDraft(base(), opt({}));
    expect(Array.isArray(out)).toBe(false);
    expect(typeof out).toBe("object");
  });

  it("does not mutate the draft it was given", () => {
    const b = base();
    const snapshot = JSON.stringify(b);
    mealTbaDraft(b, opt({ label: "Asian lunch" }));
    expect(JSON.stringify(b), "a pure patch must leave its input alone").toBe(snapshot);
  });
});

describe("NO PRICE CAN GET IN — the owner's blocking condition, held open by construction", () => {
  it("the option type carries no price and no currency", () => {
    // Not "unused" — ABSENT. There is nothing to redenominate because nothing arrives.
    const iface = HELPER.slice(HELPER.indexOf("export interface TypicalMealOption"));
    const body = iface.slice(0, iface.indexOf("}"));
    for (const banned of ["price", "currency", "cur", "amount", "pp"])
      expect(body.toLowerCase(), `TypicalMealOption must not carry ${banned}`).not.toContain(banned + ":");
    expect(body).toContain("id:");
    expect(body).toContain("meal_kind:");
    expect(body).toContain("label?:");
    // ADDENDUM — country is text and is allowed; it must not have smuggled a money field in with it.
    expect(body).toContain("country?:");
  });

  it("the helper never reads a price field, whatever it is handed", () => {
    const code = strip(HELPER);
    for (const banned of ["price_pp", ".price", "currency", "sellUnitPrice: Number", "Number(d.price"])
      expect(code, `the helper must not touch ${banned}`).not.toContain(banned);
    // the only two money writes are literal zeros
    expect(code).toContain("sellUnitPrice: 0,");
    expect(code).toContain("costUnitPrice: 0,");
  });

  it("even a price smuggled onto the option cannot reach the draft", () => {
    // Executed, not merely pinned: hand it an object that DOES carry a price and prove it is ignored.
    const sneaky = { id: "m9", meal_kind: "Lunch", label: "Asian lunch", price_pp: 45, currency: "AZN" } as unknown as TypicalMealOption;
    const out = mealTbaDraft(emptyServiceLineDraft(10), sneaky);
    expect(out.sellUnitPrice).toBe(0);
    expect(out.costUnitPrice).toBe(0);
    expect(JSON.stringify(out), "no stray field rides along either").not.toContain("45");
    expect(JSON.stringify(out)).not.toContain("AZN");
  });

  it("cross-currency redenomination is impossible: no FX, and no sell currency exists to set", () => {
    const code = strip(HELPER);
    for (const fx of ["fx", "rate", "convert", "toUSD", "sumCostUSD"])
      expect(code.toLowerCase(), `no FX in this slice: ${fx}`).not.toContain(fx.toLowerCase() + "(");
    // The draft type itself has no sell currency — this is the structural reason, asserted.
    const draftIface = read("lib", "reservation", "directUi.ts");
    const di = draftIface.slice(draftIface.indexOf("export interface ServiceLineDraft"));
    const dbody = di.slice(0, di.indexOf("}"));
    expect(dbody, "cost currency exists…").toContain("costCurrency:");
    expect(dbody, "…and sell currency deliberately does not").not.toContain("sellCurrency");
    const out = mealTbaDraft(emptyServiceLineDraft(10), opt({ label: "Asian lunch" }));
    expect(Object.keys(out)).not.toContain("sellCurrency");
  });

  it("the price columns are never even selected from the database", () => {
    // The strongest form of the guarantee: the accounting value does not reach the browser at all.
    const sel = PAGE.match(/from\("meal_price_default"\)\.select\("([^"]+)"\)/);
    expect(sel, "the reservation page must fetch meal labels").toBeTruthy();
    const cols = sel![1].split(",").map((c) => c.trim());
    // ADDENDUM — `country` joined this list. It is a TEXT disambiguator for the dropdown, not a
    // money column, and the exhaustive `toEqual` is the point of the assertion: any future column
    // added to this query has to come past this line and be argued for. `price_pp` and `currency`
    // are still named explicitly below, because they are the two that would do actual harm.
    expect(cols.sort()).toEqual(["country", "id", "label", "meal_kind"]);
    for (const banned of ["price_pp", "currency"])
      expect(cols, `${banned} must not be selected`).not.toContain(banned);
  });

  it("the quote-side money helper is not imported anywhere near this", () => {
    // mealDefaultToLine builds a QUOTE Line, which carries its own currency. Importing it here is
    // the exact mistake this slice exists to avoid.
    // Comment-stripped: the helper's own header NAMES mealDefaultToLine while explaining why it is
    // not used here. A guard that punishes a file for writing down its rule teaches people to
    // delete the explanation.
    for (const [name, src] of [["panel", PANEL], ["page", PAGE], ["helper", HELPER]] as const) {
      const code = strip(src);
      expect(code, `${name} must not import the quote meal helper`).not.toContain("mealDefaultToLine");
      expect(code, `${name} must not import the quote pricing Line`).not.toContain('from "@/lib/pricing/engine"');
    }
    // …and the prose reference really is only prose — non-vacuity for the stripper above.
    expect(HELPER, "the header explains the decision").toContain("mealDefaultToLine");
  });
});

describe("the control: fills one draft, saves nothing, seeds nothing", () => {
  const panel = strip(PANEL);

  it("the picker only fills the open draft — it never calls the save action", () => {
    const fn = panel.slice(panel.indexOf("function applyMealPick("));
    const body = fn.slice(0, fn.indexOf("\n  }") + 4);
    expect(body).toContain("setD((cur) => mealTbaDraft(cur, o));");
    for (const save of ["upsertServiceLine", "cancelServiceLine", "saveExtra", "router.refresh"])
      expect(body, `${save} would make this an auto-save`).not.toContain(save);
  });

  it("no bulk seeding: one option is looked up, one draft is written", () => {
    const fn = panel.slice(panel.indexOf("function applyMealPick("));
    const body = fn.slice(0, fn.indexOf("\n  }") + 4);
    expect(body).toContain(".find((m) => m.id === id)");
    for (const bulk of [".map(", ".forEach(", "for (", "Promise.all"])
      expect(body, `${bulk} would seed more than the one line the operator picked`).not.toContain(bulk);
    expect((body.match(/setD\(/g) ?? []).length, "exactly one draft write").toBe(1);
  });

  it("an unknown id changes nothing", () => {
    const fn = panel.slice(panel.indexOf("function applyMealPick("));
    const body = fn.slice(0, fn.indexOf("\n  }") + 4);
    expect(body).toContain("if (!o) return;");
    expect(body.indexOf("if (!o) return;"), "the guard precedes the draft write").toBeLessThan(body.indexOf("setD("));
  });

  it("it lives in the service-lines editor, NOT in the restaurant supplier dropdown", () => {
    // The product rule: a typical meal is a promised service, not a restaurant supplier.
    expect(panel, "shown only while composing a NEW service line").toContain('{editingId === "" && (props.mealDefaults ?? []).length > 0 && (');
    // Anchor on the supplier picker's own JSX, not on the import line that merely mentions it —
    // the first draft sliced from the import and swept up the props interface, passing for the
    // wrong reason in one direction and failing in the other.
    const iSearch = panel.indexOf("setSupplierSearch(e.target.value)");
    expect(iSearch, "the supplier search input must exist to anchor on").toBeGreaterThan(0);
    // Widened BACKWARDS as well: a mutant that injected the meal list as an attribute on the search
    // input itself sat just BEFORE the anchor and survived a forward-only slice.
    const supplierBlock = panel.slice(Math.max(0, iSearch - 1500), iSearch + 2500);
    expect(supplierBlock, "the anchor really is the supplier picker").toContain("supplierBucketLabel");
    expect(supplierBlock, "no meal option may be injected into the supplier picker").not.toContain("mealDefaults");
    expect(supplierBlock, "…nor a TBA name").not.toContain("mealTbaDraft");

    // Belt and braces, and position-proof: the meal list is referenced in exactly the places this
    // feature owns — the prop, the lookup, the render guard and the option map. Any NEW reference,
    // wherever it is, moves this count.
    expect((panel.match(/mealDefaults/g) ?? []).length, "prop + lookup + guard + map").toBe(4);
  });

  it("the operator is told what it did and did not do", () => {
    expect(PANEL).toContain("the restaurant stays unassigned");
    expect(PANEL, "and that no price was filled in").toContain("no price is filled in");
  });
});

describe("supplier assignment and restaurant readiness are untouched", () => {
  it("this slice adds nothing to the assignment or readiness modules", () => {
    for (const f of ["supplierAssignment.ts", "documentReadiness.ts"]) {
      const src = read("lib", "reservation", f);
      for (const token of ["typicalMealTba", "mealTbaDraft", "TBA", "meal_price_default"])
        expect(src, `${f} must not learn about typical meals`).not.toContain(token);
    }
  });

  it("readiness is computed from ASSIGNMENTS, which a service line is not", () => {
    // The invariant holds structurally: there is no path from a service line to a category state.
    const dr = read("lib", "reservation", "documentReadiness.ts");
    expect(dr).toContain("isSupplierCategoryReady");
    expect(dr).toContain("activeAssignmentsForCategory");
    expect(dr, "no service-line input exists to make Restaurants look ready").not.toContain("reservation_service_line");
    expect(dr).not.toContain("ServiceLineDraft");
  });

  it("the helper cannot fabricate the identifiers an assignment would need", () => {
    const code = strip(HELPER);
    for (const id of ["restaurant_id", "supplier_id", "restaurantId", "assignment"])
      expect(code, `${id} must never be produced here`).not.toContain(id);
    const out = mealTbaDraft(emptyServiceLineDraft(8), opt({ label: "Asian lunch" }));
    expect(out.supplierId).toBe("");
    expect(Object.keys(out)).not.toContain("restaurantId");
  });

  it("nothing is written to the restaurant catalogue", () => {
    for (const [name, src] of [["helper", HELPER], ["panel", PANEL]] as const) {
      expect(src, `${name} must not write the restaurant catalogue`).not.toContain('from("restaurant")');
      expect(src).not.toContain('from("restaurant_menu")');
      expect(src, `${name} must not write meal defaults either`).not.toContain('from("meal_price_default").insert');
    }
  });
});

describe("the Final itinerary shows the TBA line honestly", () => {
  it("booked services select name/category/date/status — no price column, no amount filter", () => {
    // This is why a zero-price line is VISIBLE to the client rather than silently dropped, and why
    // this slice needed no change to the final-itinerary renderer.
    const sel = FINAL.match(/from\("reservation_service_line"\)\s*\.select\("([^"]+)"\)/);
    expect(sel, "the booked-services read must exist").toBeTruthy();
    const cols = sel![1].split(",").map((c) => c.trim()).sort();
    expect(cols).toEqual(["category", "name", "service_date", "status"]);
    for (const money of ["sell_unit_price", "sell_qty", "cost_unit_price", "sell_currency"])
      expect(cols, `${money} is client-unsafe and must stay out`).not.toContain(money);
  });

  it("nothing filters booked services by amount", () => {
    // An `amount > 0` filter — the rule the INVOICE builder uses — would hide every TBA line.
    const region = FINAL.slice(FINAL.indexOf('from("reservation_service_line")'));
    const block = region.slice(0, 700);
    for (const drop of ["lineAmount", "> 0", "sell_unit_price"])
      expect(block, `a ${drop} filter would hide the planned meal`).not.toContain(drop);
    expect(block, "only cancelled lines are excluded, by status").toMatch(/status/);
  });

  it("the invoice builder's zero-amount rule is unchanged — a TBA line is not billed by accident", () => {
    // Deliberate asymmetry: the client's PROGRAMME shows the promise, the INVOICE does not bill a
    // zero. Pinned so nobody "fixes" one into the other.
    const lines = read("lib", "invoice", "lines.ts");
    expect(lines).toContain("lineAmount(l) > 0");
  });
});

// ================================================================================================
// ADDENDUM (Revisor, two MINORs on PR #112)
//
// 1. The TBA selector was not reset when a service row was opened. `openNew()`/`openEdit()` cleared
//    `pickId`, `saveToCatalog`, `showAllSuppliers`, `supplierSearch` and the message box — but not
//    `mealPickId`. The consequence is worse than a cosmetic leftover: a native <select> fires
//    `change` only when the value CHANGES, so a selector still showing the meal that was just saved
//    CANNOT re-emit it. The operator picks the same meal again, nothing happens, and the control
//    reads as broken.
//
// 2. Two meal defaults from two countries can carry word-for-word identical labels, and the picker
//    showed no way to tell an Azerbaijani "Local set lunch" from a Georgian one. `country` is a
//    plain text column on 0076 and is now selected and shown — while `price_pp` and `currency`
//    remain unselected, because those are the two that would redenominate money.
// ================================================================================================

describe("ADDENDUM 1 — the meal selector is reset on BOTH open paths", () => {
  /** The body of one function, from the shipped source. Read from RAW (not stripped) and then
   *  comment-stripped locally, so a reset hidden in a comment could never satisfy these. */
  const fnBody = (name: string): string => {
    const at = PANEL.indexOf(`function ${name}(`);
    expect(at, `${name} must exist in the panel`).toBeGreaterThan(-1);
    const rest = PANEL.slice(at);
    // functions here are top-level in the component and closed by a line that is exactly "  }"
    const end = rest.search(/\r?\n {2}\}/);
    return strip(rest.slice(0, end === -1 ? rest.length : end));
  };

  it("openNew resets the meal picker", () => {
    expect(fnBody("openNew")).toContain('setMealPickId("")');
  });

  it("openEdit resets the meal picker", () => {
    expect(fnBody("openEdit")).toContain('setMealPickId("")');
  });

  it("it is reset in the SAME statement group as the catalog picker, in both", () => {
    // The two pickers are siblings; if one is cleared and the other is not, the screen is
    // inconsistent in exactly the way this MINOR describes. Pinning them adjacent keeps a future
    // edit from silently dropping one again.
    for (const fn of ["openNew", "openEdit"]) {
      expect(fnBody(fn), `${fn} clears both pickers together`).toContain('setPickId(""); setMealPickId("");');
    }
  });

  it("the reset really is in the shipped code, exactly twice - not once, not in a comment", () => {
    const code = strip(PANEL);
    expect((code.match(/setMealPickId\(""\)/g) ?? []).length, "openNew + openEdit").toBe(2);
    // Non-vacuity: the setter exists and is also used for real by the pick handler, so a count of
    // two here cannot be an accident of the state declaration.
    expect(code).toContain("const [mealPickId, setMealPickId] = useState(\"\");");
    expect(code, "applyMealPick still records the choice").toContain("setMealPickId(id);");
  });

  it("the selector is a CONTROLLED select bound to that state - which is why the reset matters", () => {
    // If it were uncontrolled, clearing state would not move the visible value and this fix would
    // be theatre. The binding is the reason the one-line reset is sufficient.
    expect(strip(PANEL)).toContain("<select value={mealPickId} onChange={(e) => applyMealPick(e.target.value)}");
  });

  it("a blank value is a no-op, so resetting cannot itself add a meal", () => {
    // applyMealPick("") finds no option and returns before touching the draft. Proven on the real
    // lookup rule rather than pinned: this is what makes the reset safe to run on every open.
    const options: TypicalMealOption[] = [opt({ id: "m1", label: "Asian lunch" })];
    expect(options.find((m) => m.id === "")).toBeUndefined();
  });
});

describe("ADDENDUM 2 — the dropdown label distinguishes country, and still carries no money", () => {
  it("appends the country when the row has one", () => {
    expect(typicalMealOptionLabel(opt({ label: "Local set lunch", country: "AZ" }))).toBe("Local set lunch · AZ");
    expect(typicalMealOptionLabel(opt({ label: "Local set lunch", country: "GE" }))).toBe("Local set lunch · GE");
  });

  it("THE POINT: two identically-labelled rows become distinguishable", () => {
    const az = typicalMealOptionLabel(opt({ id: "a", label: "Local set lunch", country: "Azerbaijan" }));
    const ge = typicalMealOptionLabel(opt({ id: "g", label: "Local set lunch", country: "Georgia" }));
    expect(az).not.toBe(ge);
    expect(az).toContain("Azerbaijan");
    expect(ge).toContain("Georgia");
  });

  it("falls back to the meal kind when there is no label, and still shows the country", () => {
    expect(typicalMealOptionLabel(opt({ label: null, meal_kind: "Dinner", country: "GE" }))).toBe("Dinner · GE");
    expect(typicalMealOptionLabel(opt({ label: "   ", meal_kind: "Lunch", country: "AZ" }))).toBe("Lunch · AZ");
  });

  it("stays readable when the country is null, missing, blank or whitespace - no dangling separator", () => {
    for (const c of [null, undefined, "", "   ", "\t", "\n"]) {
      const out = typicalMealOptionLabel(opt({ label: "Local set lunch", country: c as string | null }));
      expect(out, `country=${JSON.stringify(c)}`).toBe("Local set lunch");
      expect(out.trim().endsWith("·"), "never ends in a separator").toBe(false);
      expect(out, "and never contains the separator at all").not.toContain(TYPICAL_MEAL_LABEL_SEP);
    }
  });

  it("never renders an empty option, whatever the row holds", () => {
    expect(typicalMealOptionLabel({ id: "x", meal_kind: "" })).toBe("Meal");
    expect(typicalMealOptionLabel({ id: "x", meal_kind: undefined as unknown as string })).toBe("Meal");
    expect(typicalMealOptionLabel({ id: "x", meal_kind: "", label: "  ", country: "AZ" })).toBe("Meal · AZ");
  });

  it("a very long free-text country is capped so one bad row cannot stretch the select", () => {
    const out = typicalMealOptionLabel(opt({ label: "Lunch", country: "z".repeat(400) }));
    expect(out.length).toBe("Lunch".length + TYPICAL_MEAL_LABEL_SEP.length + TYPICAL_MEAL_COUNTRY_MAX);
    expect(out.startsWith("Lunch · ")).toBe(true);
  });

  it("the country is shown AS TYPED - 0076 stores free text, so no case is invented", () => {
    // The controlled `country_code` is deferred to S2. Upper-casing here would display something
    // the catalogue does not contain.
    expect(typicalMealOptionLabel(opt({ label: "Lunch", country: "azerbaijan" }))).toBe("Lunch · azerbaijan");
    expect(typicalMealOptionLabel(opt({ label: "Lunch", country: "Gürcüstan" }))).toBe("Lunch · Gürcüstan");
  });

  it("it matches the separator the quote-side meal helper already uses", () => {
    // lib/restaurant/mealPriceDefault renders "Typical dinner · Georgia". Two conventions for the
    // same idea on the same screen is how an operator learns to distrust both.
    expect(TYPICAL_MEAL_LABEL_SEP).toBe(" · ");
  });

  /* ---- the country must NOT leak into the saved, client-facing name ---- */

  it("the SAVED service name is unchanged by country - it is a picker tag, not a document string", () => {
    // This is the invariant that makes the two functions worth having separately. The saved name is
    // printed on a voucher and shown to a partner; "· AZ" has no business there.
    const withCountry = typicalMealTbaName(opt({ label: "Asian lunch", country: "AZ" }));
    const without = typicalMealTbaName(opt({ label: "Asian lunch" }));
    expect(withCountry).toBe(without);
    expect(withCountry).toBe("ASIAN LUNCH - TBA");
    expect(withCountry).not.toContain("AZ");
    expect(withCountry).not.toContain("·");
  });

  it("...and the DRAFT the pick produces carries no country either", () => {
    const out = mealTbaDraft(emptyServiceLineDraft(10), opt({ label: "Asian lunch", country: "Azerbaijan" }));
    expect(out.name).toBe("ASIAN LUNCH - TBA");
    expect(JSON.stringify(out)).not.toContain("Azerbaijan");
    expect(JSON.stringify(out)).not.toContain("·");
  });

  /* ---- the money guarantee still holds, with country present ---- */

  it("a price smuggled alongside the country still cannot reach the draft", () => {
    const sneaky = {
      id: "m9", meal_kind: "Lunch", label: "Asian lunch", country: "AZ", price_pp: 45, currency: "AZN",
    } as unknown as TypicalMealOption;
    const out = mealTbaDraft(emptyServiceLineDraft(10), sneaky);
    expect(out.sellUnitPrice).toBe(0);
    expect(out.costUnitPrice).toBe(0);
    expect(JSON.stringify(out)).not.toContain("45");
    expect(JSON.stringify(out)).not.toContain("AZN");
    // ...and the label helper does not print it either.
    expect(typicalMealOptionLabel(sneaky)).toBe("Asian lunch · AZ");
  });

  it("the label helper reads nothing but label, meal_kind and country", () => {
    const body = strip(HELPER).slice(strip(HELPER).indexOf("export function typicalMealOptionLabel"));
    const fn = body.slice(0, body.indexOf("\n}"));
    for (const banned of ["price", "currency", "amount", "cost", "sell", "fx", "rate"])
      expect(fn.toLowerCase(), `the label helper must not touch ${banned}`).not.toContain(banned);
    expect(fn).toContain("o.label");
    expect(fn).toContain("o.meal_kind");
    expect(fn).toContain("o.country");
  });

  /* ---- wiring ---- */

  it("the page selects country and passes it down, without filtering on it", () => {
    const code = strip(PAGE);
    expect(code).toContain('.select("id, meal_kind, label, country")');
    expect(code, "the option really receives it").toContain("country: (m.country as string | null) ?? null,");
    // NOT filtered — the addendum is explicit that scoping is out of scope. A country/office filter
    // would hide rows an operator may legitimately need.
    const sel = code.slice(code.indexOf('from("meal_price_default")'));
    const stmt = sel.slice(0, sel.indexOf("\n"));
    expect(stmt, "no country filter").not.toContain('.eq("country"');
    expect(stmt, "no office filter").not.toContain('.eq("office_id"');
    expect(stmt, "the active filter is the only one, as before").toContain('.eq("active", true)');
  });

  it("the panel renders the label through the helper, not by hand", () => {
    const code = strip(PANEL);
    expect(code).toContain("<option key={m.id} value={m.id}>{typicalMealOptionLabel(m)}</option>");
    expect(code, "imported, not re-implemented").toContain("typicalMealOptionLabel");
    // The old hand-rolled label is gone — it is what could not show a country.
    expect(code).not.toContain("{(m.label && m.label.trim()) || m.meal_kind}");
  });

  it("the meal picker is still absent from the supplier dropdown, and still shows only on a NEW line", () => {
    // Re-asserted here because this addendum touched the same JSX block: the two invariants the
    // owner set for the whole feature must survive an edit made for a different reason.
    const code = strip(PANEL);
    expect(code).toContain('{editingId === "" && (props.mealDefaults ?? []).length > 0 && (');
    const supplierBlock = code.slice(
      Math.max(0, code.indexOf('aria-label="Supplier"') - 1500),
      code.indexOf('aria-label="Supplier"') + 800,
    );
    expect(supplierBlock, "no meal option may be injected into the supplier picker").not.toContain("mealDefaults");
  });
});
