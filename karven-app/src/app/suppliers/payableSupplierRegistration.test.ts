// W3-003 — source pins for the payable-supplier registration slice. These modules need the
// Next/Supabase server runtime, so the contract is pinned against the source (the established
// style in this repo: hotelsRepairPack1.test.ts, packCOperatorConfidence.test.ts).
//
// What these guard, in order of how much money is at stake:
//   1. only real public.supplier ids can ever reach supplier_id (no catalogue id path exists);
//   2. registration is always an explicit act — nothing auto-converts a catalogue row;
//   3. ONE real payee keeps ONE row, across every category, so an AP balance cannot split;
//   4. every mistake made at registration is correctable in place, not by a second identity;
//   5. no message claims success it did not deliver;
//   6. no finance/contact/private field is written or exposed;
//   7. only controls the database would actually accept are rendered;
//   8. no security drift (no policy/DDL/grant/service-role/admin-client strings anywhere).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (rel: string) => readFileSync(resolve(HERE, rel), "utf8");
const stripComments = (src: string) => src.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, "");

const actions = stripComments(read("./actions.ts"));
const page = stripComments(read("./page.tsx"));
const client = stripComments(read("./PayableSuppliersClient.tsx"));
const panel = stripComments(read("../reservations/[id]/DirectServicesPanel.tsx"));
const detailPage = stripComments(read("../reservations/[id]/page.tsx"));
const vocab = stripComments(read("../../lib/supplier/payable.ts"));
const dashboard = stripComments(read("../dashboard/page.tsx"));

describe("W3-003 — the registration writes public.supplier, and only that", () => {
  it("inserts into public.supplier through the signed-in client", () => {
    expect(actions).toContain('.from("supplier")');
    expect(actions).toContain('import { actionContext as context } from "@/lib/supabase/actionContext"');
    expect(actions).toContain(".insert({");
  });

  it("writes the minimal identity payload and nothing commercial", () => {
    expect(actions).toContain("tenant_id: tenantId,");
    expect(actions).toContain("office_id: officeId,");
    expect(actions).toContain("category,");
    expect(actions).toContain("name,");
    expect(actions).toContain("city,");
    expect(actions).toContain("active: true,");
    expect(actions).toContain("created_by: userId,");
  });

  it("never writes a finance, contract, contact or private field", () => {
    for (const banned of [
      "payment_terms", "credit_limit", "margin", "commission", "contract_until", "contract_ref",
      "currency:", "stars:", "notes:", "contact:", "private_notes", "phone:", "email:", "address:",
      "website:", "child_policy", "room_types", "occupancy",
    ]) {
      expect(actions).not.toContain(banned);
    }
  });

  it("returns a public.supplier id — the only kind reservation_cost.supplier_id accepts", () => {
    expect(actions).toContain('.select("id, name, category")');
    expect(actions).toContain("return { id: data.id as string, created: true, name: data.name as string, category: data.category as string, active: true };");
  });

  it("writes no other table", () => {
    const tables = [...actions.matchAll(/\.from\("([a-z_]+)"\)/g)].map((m) => m[1]);
    expect([...new Set(tables)]).toEqual(["supplier"]);
  });
});

describe("W3-003 — category is rejected, never defaulted", () => {
  it("throws on an unknown category instead of falling back", () => {
    expect(actions).toContain("if (!isPayableSupplierCategory(input.category))");
    expect(actions).toContain("Choose what KARVEN pays this supplier for.");
    // oneOf(..., fallback) would silently file a payee under the wrong heading.
    expect(actions).not.toContain("oneOf(input.category");
  });

  it("cannot register, change or hide a hotel from this screen", () => {
    expect(vocab).toContain('export const PAYABLE_SUPPLIER_CATEGORIES = ["transport", "restaurant", "guide", "entrance", "other"] as const;');
    // once for updatePayableSupplier, once for setPayableSupplierActive
    expect([...actions.matchAll(/\.neq\("category", "hotel"\)/g)].length).toBe(2);
    // and a supplier cannot be converted INTO a hotel by the update path
    expect(actions).toContain("A supplier cannot be changed into a hotel here.");
  });
});

describe("W3-003 — no automatic conversion of catalogue rows", () => {
  it("the action never reads a catalogue table", () => {
    for (const t of ["transport_company", "restaurant", "guide", "vehicle_type", "extra_service", "landmark"]) {
      expect(actions).not.toContain(`.from("${t}")`);
    }
  });

  it("the action has no bulk write path — one named payee per call", () => {
    expect(actions).not.toContain("insert([");
    expect(actions).not.toContain("upsert(");
  });

  it("registration happens only after an explicit in-page review step", () => {
    // window.confirm is NOT used for registration: a browser told to block extra dialogs makes
    // confirm() return false forever, and the button would then do nothing at all, silently.
    expect(client).toContain("const [pending, setPending] = useState<{ name: string; city: string; category: PayableSupplierCategory } | null>(null);");
    expect(client).toContain("function reviewRegistration()");
    expect(client).toContain("setPending({ name: clean, city: city.trim(), category: cat });");
    expect(client).toContain("Check before you register");
    expect(client).toContain("Yes, register this supplier");
    // the review panel must be the only caller of the write
    const writeCalls = [...client.matchAll(/await registerPayableSupplier\(/g)].length;
    expect(writeCalls).toBe(1);
    expect(client.indexOf("async function confirmRegistration()")).toBeLessThan(client.indexOf("await registerPayableSupplier("));
  });

  it("the review step shows the facts the decision needs, including the office", () => {
    for (const fact of ["Name:", "City:", "We pay them for:", "Office:"]) expect(client).toContain(fact);
    expect(client).toContain("Register it only if KARVEN pays this company");
  });

  it("the button says what it does, in the owner's words", () => {
    expect(client).toContain("Register as payable supplier");
  });
});

describe("W3-003 — a catalogue id can never reach supplier_id", () => {
  it("the page sends catalogue NAMES and CITIES to the browser, never catalogue ids", () => {
    expect(page).toContain('supabase.from("transport_company").select("name, city")');
    expect(page).toContain('supabase.from("restaurant").select("name, city")');
    expect(page).toContain('supabase.from("guide").select("first_name, last_name")');
    expect(page).not.toContain('from("transport_company").select("id');
    expect(page).not.toContain('from("restaurant").select("id');
    expect(page).not.toContain('from("guide").select("id');
  });

  it("the client's catalogue type carries no id field at all", () => {
    expect(client).toContain("export interface CatalogName { name: string; city: string | null }");
  });

  it("picking a catalogue name only fills two text boxes", () => {
    expect(client).toContain("setName(c.name);");
    expect(client).toContain("setCity(c.city ?? \"\");");
    expect(client).toContain("The catalogue entry and the supplier stay separate");
  });

  it("clearing the catalogue picker does not silently prefill the first company", () => {
    // Number("") === 0, so without this guard the placeholder resolves to catalogList[0].
    expect(client).toContain('if (v === "") return;');
    expect(client.indexOf('if (v === "") return;')).toBeLessThan(client.indexOf("const c = catalogList[Number(v)];"));
  });

  it("a guide's hometown is not copied into the payee's city", () => {
    expect(page).toContain("city: null,");
    expect(page).not.toContain("hometown");
  });
});

describe("W3-003 — one real payee keeps ONE row", () => {
  it("the duplicate guard spans EVERY category in the caller's own office", () => {
    expect(actions).toContain('.eq("office_id", officeId)');
    // a per-category guard would let the same firm be registered again under another heading
    expect(actions).not.toContain('.eq("category", category)');
    expect(actions).toContain("const existing = directory.find((r) => normalizeSupplierName(r.name) === key);");
  });

  it("compares in JS, not with ilike — a name may contain % or _", () => {
    expect(actions).not.toContain(".ilike(");
    expect(actions).not.toContain(".like(");
  });

  it("the lookup runs before the insert", () => {
    expect(actions.indexOf("const directory = await officeDirectory(")).toBeLessThan(actions.indexOf(".insert({"));
  });

  it("the guard refuses rather than truncating past the PostgREST page cap", () => {
    expect(actions).toContain("const DUP_SCAN_LIMIT = 1000;");
    expect(actions).toContain(".limit(DUP_SCAN_LIMIT + 1)");
    expect(actions).toContain("if (rows.length > DUP_SCAN_LIMIT) {");
    expect(actions).toContain("so nothing was saved");
  });

  it("renaming into an existing payee is refused too", () => {
    expect(actions).toContain("export async function updatePayableSupplier(");
    expect(actions).toContain("(r) => r.id !== id && normalizeSupplierName(r.name) === key,");
    expect(actions).toContain("their payments would be divided between two records");
  });

  it("the client claims name-level safety, not company-level safety", () => {
    expect(client).toContain("If you register the same name twice, KARVEN keeps the first record — it does not create a second");
    // the earlier, false claim must not come back
    expect(client).not.toContain("Registering the same company twice is safe");
  });

  it("the catalogue quick-copy list marks and disables what is already registered", () => {
    expect(client).toContain("const already = registeredInMyOffice.get(normalizeSupplierName(c.name));");
    expect(client).toContain("disabled={!!already}");
    // the marker leads, so a narrow select cannot truncate it away
    expect(client).toContain("{already ? `[already a supplier · ${labelOf(already)}] ` : \"\"}");
  });

  it("a profile with no office claims nothing about what is already registered", () => {
    expect(client).toContain("if (!props.myOfficeId) return m;");
  });
});

describe("W3-003 — every registration mistake is correctable in place", () => {
  it("name, city AND category can be changed on the existing row", () => {
    expect(actions).toContain("const patch: { name: string; city: string | null; category?: string } = { name, city };");
    expect(actions).toContain("patch.category = input.category;");
    expect(actions).toContain(".update(patch)");
    expect(client).toContain("await updatePayableSupplier({ id: editId, name: clean, city: editCity.trim() || undefined, category: editCat });");
  });

  it("the row editor offers the category, not only the name", () => {
    expect(client).toContain("const [editCat, setEditCat] = useState<string>(\"other\");");
    expect(client).toContain("<select value={editCat} onChange={(e) => setEditCat(e.target.value)}");
  });

  it("switching rows mid-edit cannot silently discard a typed correction", () => {
    expect(client).toContain("Finish the change you started: press save or cancel on the other supplier first.");
    expect(client).toContain("editName !== editOriginal.name || editCity !== editOriginal.city || editCat !== editOriginal.category");
  });

  it("opening the editor moves focus into the field being changed", () => {
    expect(client).toContain("useEffect(() => { if (editId) editRef.current?.focus(); }, [editId]);");
    expect(client).toContain("ref={editRef}");
  });

  it("the success message reports what actually changed, not just the name", () => {
    expect(client).toContain("and KARVEN pays it for ${labelOf(editCat)}");
    expect(client).toContain("All costs and payments already saved for this supplier now show the new name.");
  });
});

describe("W3-003 — no message claims success it did not deliver", () => {
  it("the action reports whether the matched row is hidden", () => {
    expect(actions).toContain('.select("id, name, category, active")');
    expect(actions).toContain("active: boolean;");
    expect(actions).toContain("return { id: existing.id, created: false, name: existing.name, category: existing.category, active: existing.active };");
  });

  it("a match on a HIDDEN supplier is not shown as success", () => {
    expect(client).toContain("} else if (!r.active) {");
    expect(client).toContain("but it is hidden from the supplier lists");
    expect(client).toContain("press “show again” before you use it");
    // green is reserved for "something was created"
    expect(client).toContain("if (r.created) {");
    expect(client).toContain("is now a supplier. You can choose it when you enter a supplier cost on a reservation.");
  });

  it("an already-existing row lands in the neutral channel, never the green one", () => {
    expect(client).toContain("KARVEN kept the first record and did not create a second one.");
    expect(client).toContain("const [warn, setWarn] = useState<string | null>(null);");
  });

  it("raw Postgres text never reaches the operator unwrapped", () => {
    expect(actions).toContain("function dbFailure(what: string, message: string): Error {");
    expect(actions).toContain("send this text to your administrator: ${message}");
    expect(actions).not.toContain("throw new Error(error.message)");
  });
});

describe("W3-003 — un-registering never destroys money history", () => {
  it("there is no delete path — only hidden/shown", () => {
    expect(actions).not.toContain(".delete()");
    expect(actions).toContain(".update({ active })");
  });

  it("the operator is told existing references survive", () => {
    // NATIVE-CATALOGUE-DIALOGS-01 — the hide confirmation is now an in-page dialog, so the
    // sentence lives in the words module the dialog reads, exactly as COST-DIALOG-01 does.
    const words = stripComments(read("../../lib/ui/catalogueDialogs.ts"));
    expect(words).toContain("Costs and payments you already saved keep this supplier. Only new service lines are affected.");
    expect(client).toContain("HIDE_SUPPLIER_BODY");
  });

  it("uses words an operator of this product cannot misread as a client quotation", () => {
    // "offer" means a price proposal to a client in a DMC; a supplier is hidden or shown.
    expect(client).not.toContain("stop offering");
    expect(client).not.toContain("offer again");
    expect(client).not.toContain("Offered");
    expect(client).toContain("In supplier lists");
    expect(client).toContain(">Hidden<");
  });
});

describe("W3-003 — only controls the database would accept are rendered", () => {
  it("the page mirrors auth_can_manage_office instead of a flat role list", () => {
    expect(page).toContain('if (role === "admin") return null;');
    expect(page).toContain('if (myOfficeId && (role === "master" || role === "supervisor")) {');
    expect(page).toContain("const manageableOfficeIds: string[] | null");
    // the old always-true role list would render a failing button for finance on a child office
    expect(page).not.toContain('const canEdit = ["admin", "master", "supervisor", "regular", "finance"]');
  });

  it("the client gates every write control on that mirror", () => {
    expect(client).toContain("const canManage = (row: PayableSupplierRow) =>");
    expect(client).toContain('row.category !== "hotel" &&');
    expect(client).toContain("props.manageableOfficeIds === null || (!!row.office_id && props.manageableOfficeIds.includes(row.office_id))");
  });

  it("a row the operator cannot change says why, and names the office", () => {
    expect(client).toContain("Belongs to office ${props.officeLabels[s.office_id] ?? \"—\"} — you cannot change it here.");
    expect(client).toContain("No office — ask your administrator.");
  });

  it("the table shows which office each payee belongs to", () => {
    expect(page).toContain('supabase.from("supplier").select("id, name, category, city, active, office_id")');
    expect(client).toContain("{(s.office_id && props.officeLabels[s.office_id]) || \"—\"}");
  });
});

describe("W3-003 — the picker stays on public.supplier ids and keeps its selection", () => {
  it("the panel still receives supplier rows from the reservation page's supplier query", () => {
    expect(detailPage).toContain('supabase.from("supplier").select("id, name, category, city, active").order("name")');
  });

  it("the supplier query is still gated behind `direct` — quote pages issue no extra query", () => {
    // The rule is the GUARD, not the batch length. The typical-meal quick-add added a third read
    // inside the same `direct ?`, so the pin follows the guard — and still fails the moment any of
    // those reads escapes it onto the quote path, which is what this test is actually for.
    expect(detailPage).toContain("const [{ data: directSuppliers }, { data: directCatalog }, { data: directMealLabels }] = direct");
    expect(detailPage).toContain(": [{ data: null }, { data: null }, { data: null }];");
  });

  it("the active and category stages keep an already-selected supplier visible", () => {
    expect(panel).toContain("props.suppliers.filter((s) => s.active || s.id === d.supplierId)");
    expect(panel).toContain("supplierPool.filter((s) => s.category === cat || s.id === d.supplierId)");
  });

  it("the option value is the supplier row id, never a catalogue id", () => {
    expect(panel).toContain("{filteredSuppliers.map((s) => <option key={s.id} value={s.id}>");
  });
});

describe("W3-003 — honest empty state on the direct-services picker", () => {
  it("names the bucket it is empty for, not the service category the operator picked", () => {
    expect(panel).toContain("No payable suppliers registered for ${supplierBucketLabel(d.category)} yet.");
    expect(panel).toContain("supplierBucketLabel");
  });

  it("drops the bucket name when 'show all' is on and the whole directory is empty", () => {
    expect(panel).toContain('? "No payable suppliers registered yet."');
  });

  it("explains the catalogue/supplier difference and points at the way out", () => {
    expect(panel).toContain("A supplier is a company or a person that KARVEN pays.");
    expect(panel).toContain("catalogues are not suppliers until someone registers them");
    expect(panel).toContain('<Link href="/suppliers"');
    expect(panel).toContain("Register the company or person as a payable supplier");
  });

  it("sends the HOTEL bucket to /hotels, the one place that can register a hotel", () => {
    expect(panel).toContain('const hotelBucket = supplierFilterCategory(d.category) === "hotel";');
    expect(panel).toContain("{hotelBucket ? (");
    expect(panel).toContain('<Link href="/hotels"');
    expect(panel).toContain("Add the hotel on Hotels &amp; Rates");
  });

  it("does not claim an empty directory when a search term is doing the hiding", () => {
    expect(panel).toContain("searchHidesAll");
    expect(panel).toContain('pickerEmpty && supplierSearchTerm !== "" && (showAllSuppliers ? supplierPool.length : bucketSuppliers.length) > 0');
  });

  it("does not promise 'the whole list' when clearing the search only restores one category", () => {
    expect(panel).toContain("Clear the search box to see the whole list.");
    expect(panel).toContain("list again, or turn on the “show all” box to search");
    expect(panel).toContain("showAllSuppliers ? (");
  });

  it("mentions 'show all' only when other categories actually have suppliers", () => {
    expect(panel).toContain("const otherCategoriesHaveSuppliers = !showAllSuppliers && supplierPool.length > bucketSuppliers.length;");
    expect(panel).toContain("{otherCategoriesHaveSuppliers && <> Other categories already have suppliers");
  });

  it("the 'show all' escape hatch and the search box are still there", () => {
    expect(panel).toContain("checked={showAllSuppliers}");
    expect(panel).toContain('aria-label="Search suppliers"');
  });

  it("the empty state is announced to the select via aria-describedby", () => {
    expect(panel).toContain('aria-describedby={pickerEmpty ? "direct-supplier-empty" : undefined}');
    expect(panel).toContain('id="direct-supplier-empty"');
  });
});

describe("W3-003 — the screen teaches the rule to a non-native reader", () => {
  it("defines the word in the first line under the title, not in small print", () => {
    expect(client).toContain('description="A supplier is a company or a person that KARVEN pays.');
    expect(client).toContain("Only the companies and people on this page can be chosen when you enter a supplier cost");
  });

  it("carries the owner's guide decision, including which category the agency goes under", () => {
    expect(client).toContain("register the agency here and choose the category <b>Guide</b>");
    expect(vocab).toContain("If you pay a guide company or agency, register the company instead — still under Guide");
  });

  it("says catalogue rows are working lists that KARVEN never copies over", () => {
    expect(client).toContain("A company in those lists is not a supplier.");
    expect(client).toContain("KARVEN never copies it here for you");
  });

  it("routes hotels to their own screen instead of offering a second edit path", () => {
    expect(client).toContain("change on Hotels &amp; Rates");
    expect(client).toContain("Hotels are suppliers too, but they are registered on");
  });

  it("labels the count strip with the scope it actually covers", () => {
    expect(client).toContain("Can be chosen on a service line (not hidden) · all offices you can see");
  });

  it("uses one name for one concept", () => {
    expect(client).toContain("What we pay them for");
    expect(client).toContain("What we pay for: all");
  });

  it("does not override a visible label with a different spoken one", () => {
    // every form control in the register card is wrapped in a <label> carrying its visible text
    expect(client).not.toContain('aria-label="Supplier category"');
    expect(client).not.toContain('aria-label="Supplier name"');
    expect(client).not.toContain('aria-label="Supplier city"');
  });

  it("is reachable — the dashboard lists it", () => {
    expect(dashboard).toContain('{ href: "/suppliers", label: "Payable suppliers", desc: "Who KARVEN actually pays" },');
  });
});

describe("W3-003 — no supplier finance leak", () => {
  it("the page selects identity columns only", () => {
    expect(page).toContain('supabase.from("supplier").select("id, name, category, city, active, office_id")');
    expect(page).not.toContain("payment_terms");
    expect(page).not.toContain("credit_limit");
    expect(page).not.toContain('select("*")');
  });

  it("the supplier row type the client receives carries identity fields only", () => {
    for (const field of ["id: string;", "name: string;", "category: string;", "city: string | null;", "active: boolean;", "office_id: string | null;"]) {
      expect(client).toContain(field);
    }
  });

  it("the client reads no supplier property outside that identity set", () => {
    // Property-level, not word-level: a word ban would trip on prose like "cost lines" and would
    // still miss `s["payment_terms"]`. This enumerates what the code actually touches on a row.
    const allowed = new Set(["id", "name", "category", "city", "active", "office_id"]);
    const touched = new Set([...client.matchAll(/\bs\.([a-z_]+)/g)].map((m) => m[1]));
    for (const p of touched) expect(allowed.has(p), `client reads supplier.${p}`).toBe(true);
    expect(touched.size).toBeGreaterThan(0);
    expect(client).not.toContain('s["');
    expect(client).not.toContain("s['");
  });
});

describe("W3-003 — no security drift", () => {
  const sources: [string, string][] = [
    ["actions.ts", actions], ["page.tsx", page], ["PayableSuppliersClient.tsx", client],
    ["payable.ts", vocab], ["DirectServicesPanel.tsx", panel],
  ];
  const BANNED = [
    "create policy", "alter policy", "drop policy", "alter table", "create table", "drop table",
    "grant ", "revoke ", "service_role", "createadminclient", "supabase_admin",
    "service-role", "servicerolekey", "service_role_key", "auth.admin",
  ];
  for (const [label, src] of sources) {
    it(`${label} contains no policy/DDL/grant/service-role string`, () => {
      const low = src.toLowerCase();
      for (const b of BANNED) expect(low).not.toContain(b);
    });
  }

  it("no migration file was added by this slice", () => {
    // 0078 is the production top; anything higher must not appear in these sources.
    for (const [, src] of sources) {
      expect(src).not.toContain("0079");
      expect(src).not.toContain("0080");
      expect(src).not.toContain("supabase/migrations");
    }
  });
});
