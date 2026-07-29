"use server";

// W3-003 — manual registration of a PAYABLE supplier: the company or person KARVEN actually
// pays. This is the ONLY new write path, and it writes exactly one existing table
// (public.supplier) through the signed-in client, under the `supplier_write` policy that
// /hotels has always used. No migration, no policy edit, no service_role, no admin client.
//
// What this deliberately does NOT do:
//   * it does not convert catalogue rows (transport_company / restaurant / guide) into
//     suppliers — every registration is one explicit operator action on one named payee;
//   * it never writes a catalogue id anywhere: the id it returns comes from public.supplier;
//   * it invents no finance data — no payment terms, no contract, no margin, no cost, no
//     contact and no private notes are set by registering someone. `supplier.currency` keeps
//     its column default ('USD', 0006:25); it is read only by the hotel rate screens
//     (quote/page.tsx and /hotels both filter category='hotel'), never for a payable
//     non-hotel supplier, whose money always carries its own per-line currency.

import { revalidatePath } from "next/cache";
import { actionContext as context } from "@/lib/supabase/actionContext";
import { cap } from "@/lib/validate";
import { cleanSupplierName, isPayableSupplierCategory, normalizeSupplierName } from "@/lib/supplier/payable";

/** Bound on the duplicate-guard scan. The repo treats 1000 as the hard PostgREST page, so a
 *  bigger office directory would silently truncate the scan and let a duplicate through. We
 *  ask for one row more than the page and refuse loudly if the cap is reached: a blocked
 *  registration is recoverable, a split AP balance is not. */
const DUP_SCAN_LIMIT = 1000;

/** Postgres speaks to developers, not to operators. A raw policy or constraint message in the
 *  amber box tells a Baku operator nothing they can act on, so every database error is wrapped
 *  in a sentence that says what happened and what to do — with the technical text kept at the
 *  end, because that is what an administrator will ask them to forward. */
function dbFailure(what: string, message: string): Error {
  return new Error(
    `KARVEN could not ${what}. Refresh the page and try again. If it happens again, send this text to your administrator: ${message}`,
  );
}

export interface PayableSupplierInput {
  category: string;
  name: string;
  city?: string;
}

export interface RegisterPayableSupplierResult {
  /** A real public.supplier id — the only kind reservation_cost.supplier_id accepts. */
  id: string;
  /** false when this payee was already registered, so the caller can say so honestly. */
  created: boolean;
  name: string;
  /** The category the existing row is filed under; equals the requested one on a fresh insert. */
  category: string;
  /** Whether that row is currently offered in supplier lists. A match on a HIDDEN supplier is
   *  not good news: the operator would go back to the reservation and still not find it. */
  active: boolean;
}

type DirectoryRow = { id: string; name: string; category: string; active: boolean };

/** Every payee this office already has. Read once, used by both the register and the update
 *  paths so they cannot disagree about what counts as a duplicate. */
async function officeDirectory(
  supabase: Awaited<ReturnType<typeof context>>["supabase"],
  officeId: string,
): Promise<DirectoryRow[]> {
  const { data, error } = await supabase
    .from("supplier")
    .select("id, name, category, active")
    .eq("office_id", officeId)
    .limit(DUP_SCAN_LIMIT + 1);
  if (error) throw dbFailure("check the supplier list", error.message);
  const rows = (data ?? []) as DirectoryRow[];
  if (rows.length > DUP_SCAN_LIMIT) {
    throw new Error(
      `This office has more than ${DUP_SCAN_LIMIT} suppliers. KARVEN cannot check for duplicates in a list this long, so nothing was saved. Ask your administrator to clean up the supplier list first.`,
    );
  }
  return rows;
}

export async function registerPayableSupplier(input: PayableSupplierInput): Promise<RegisterPayableSupplierResult> {
  const { supabase, userId, tenantId, officeId } = await context();

  // The category is REJECTED, never defaulted. Quietly filing a payee under a fallback category
  // would hide it from the picker that needs it and misfile it in AP reporting — a wrong answer
  // that looks like a right one. 'hotel' is not in the set: hotels are registered on /hotels.
  if (!isPayableSupplierCategory(input.category)) {
    throw new Error("Choose what KARVEN pays this supplier for. Hotels are registered on the Hotels & Rates screen.");
  }
  const category = input.category;

  const name = cleanSupplierName(input.name);
  if (!name) throw new Error("Write the supplier name exactly as it appears on their invoice.");
  const city = cap(input.city, 80) || null;

  // Duplicate guard, scoped to the caller's OWN office and spanning EVERY category. One real
  // company is ONE payable identity: the same firm that drives the coach may also invoice the
  // gala AV, and registering it a second time under another category would split its AP balance
  // in half. The categories differ only in which list it appears in first — "show all" reaches
  // the rest. Own office only, because this action can only ever CREATE in the caller's own
  // office, so handing back another office's row would return an id this office does not own.
  // Compared on the normalized name in JS rather than with ilike, because a name may legitimately
  // contain % or _ .
  const directory = await officeDirectory(supabase, officeId);
  const key = normalizeSupplierName(name);
  const existing = directory.find((r) => normalizeSupplierName(r.name) === key);
  if (existing) {
    return { id: existing.id, created: false, name: existing.name, category: existing.category, active: existing.active };
  }

  // Minimal identity only.
  const { data, error } = await supabase
    .from("supplier")
    .insert({
      tenant_id: tenantId,
      office_id: officeId,
      category,
      name,
      city,
      active: true,
      created_by: userId,
    })
    .select("id, name, category")
    .single();
  if (error) throw dbFailure("save this supplier", error.message);

  revalidatePath("/suppliers");
  return { id: data.id as string, created: true, name: data.name as string, category: data.category as string, active: true };
}

export interface UpdatePayableSupplierInput {
  id: string;
  name: string;
  city?: string;
  /** Optional: correct what KARVEN pays them for. Same closed set as registration. */
  category?: string;
}

/** Correct a payee's name, city or category.
 *  Without this, a mistake made at registration is permanent, and the only remedy an operator
 *  has is to register a second, differently-spelled row — which is exactly the split AP balance
 *  this module exists to prevent. Two mistakes are equally likely and equally damaging: a typo
 *  in the name ("Baku Transfer LCC"), and leaving the category on its first value, which files
 *  a restaurant under Transport and hides it from every Restaurant service line. Editing in
 *  place means every cost line and payment already saved for this supplier follows the fix. */
export async function updatePayableSupplier(input: UpdatePayableSupplierInput): Promise<void> {
  const { supabase, officeId } = await context();
  const id = String(input.id ?? "").trim();
  if (!id) throw new Error("KARVEN does not know which supplier to change. Refresh the page and try again.");
  const name = cleanSupplierName(input.name);
  if (!name) throw new Error("Write the supplier name exactly as it appears on their invoice.");
  const city = cap(input.city, 80) || null;

  const patch: { name: string; city: string | null; category?: string } = { name, city };
  if (input.category !== undefined) {
    if (!isPayableSupplierCategory(input.category)) {
      throw new Error("Choose what KARVEN pays this supplier for. A supplier cannot be changed into a hotel here.");
    }
    patch.category = input.category;
  }

  // Renaming INTO an existing payee's name would create the very duplicate registration
  // refuses, so the same guard runs here — excluding the row being changed.
  const key = normalizeSupplierName(name);
  const clash = (await officeDirectory(supabase, officeId)).find(
    (r) => r.id !== id && normalizeSupplierName(r.name) === key,
  );
  if (clash) {
    throw new Error(
      `“${clash.name}” already exists in this office. KARVEN cannot keep two suppliers with the same name, because their payments would be divided between two records. Press cancel, or write a different spelling.`,
    );
  }

  // `neq('hotel')` keeps this screen out of the hotel directory: a hotel's name is edited on
  // /hotels, where its rates and contract live with it.
  const { data, error } = await supabase
    .from("supplier")
    .update(patch)
    .eq("id", id)
    .neq("category", "hotel")
    .select("id");
  if (error) throw dbFailure("change this supplier", error.message);
  if (!data?.length) {
    throw new Error(
      "KARVEN could not change this supplier. Your page may be out of date, or the supplier may belong to an office you cannot change. Refresh the page and try again. Hotel names are changed on the Hotels & Rates screen.",
    );
  }
  revalidatePath("/suppliers");
}

/** Hide (or show again) a payable supplier in the supplier lists.
 *  There is no delete: the row may already be referenced by a cost line or a supplier payment,
 *  and removing a payee would orphan real money. `active=false` hides it from new selections
 *  while every existing reference — and any line that already selected it — keeps resolving. */
export async function setPayableSupplierActive(id: string, active: boolean): Promise<void> {
  const { supabase } = await context();
  // The `neq('hotel')` guard keeps this screen out of the hotel directory: hotels are switched
  // on /hotels, and a second switch for the same row is how two operators disagree silently.
  const { data, error } = await supabase
    .from("supplier")
    .update({ active })
    .eq("id", id)
    .neq("category", "hotel")
    .select("id");
  if (error) throw dbFailure("change this supplier", error.message);
  if (!data?.length) {
    throw new Error(
      "KARVEN could not change this supplier. Your page may be out of date, or the supplier may belong to an office you cannot change. Refresh the page and try again. Hotels are hidden and shown on the Hotels & Rates screen.",
    );
  }
  revalidatePath("/suppliers");
}
