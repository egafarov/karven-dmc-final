import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import PayableSuppliersClient from "./PayableSuppliersClient";

export const dynamic = "force-dynamic";

// W3-003 — Payable suppliers. The directory of who KARVEN actually pays, and the reason the
// supplier picker on a direct reservation has anything in it at all.
//
// The catalogue queries below deliberately select NAME AND CITY ONLY — no ids. A catalogue id
// that never reaches the browser can never be posted back and written into supplier_id, so the
// "catalogue rows are not suppliers" rule is enforced by the shape of the data, not by a review
// comment. The catalogue lists exist purely to save retyping a name into the form.
export default async function PayableSuppliersPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: prof } = await supabase.from("profile").select("role, office_id").eq("id", user.id).single();
  const role = (prof?.role as string) ?? "regular";
  const myOfficeId = (prof?.office_id as string | null) ?? null;

  const [{ data: suppliers }, { data: offices }, { data: companies }, { data: restaurants }, { data: guides }] =
    await Promise.all([
      // identity columns only — no contact, notes, currency, contract or any finance field.
      // office_id is identity, not money: without it the table cannot show WHICH office a payee
      // belongs to, and an admin looking at two identically-named rows cannot tell them apart.
      supabase.from("supplier").select("id, name, category, city, active, office_id").order("category").order("name"),
      supabase.from("office").select("id, code, name, parent_office_id"),
      supabase.from("transport_company").select("name, city").eq("active", true).order("name"),
      supabase.from("restaurant").select("name, city").eq("active", true).order("name"),
      supabase.from("guide").select("first_name, last_name").eq("active", true).order("last_name").order("first_name"),
    ]);

  const officeRows = (offices ?? []) as { id: string; code: string | null; name: string | null; parent_office_id: string | null }[];
  const officeLabels: Record<string, string> = Object.fromEntries(
    officeRows.map((o) => [o.id, (o.code || o.name || "—") as string]),
  );

  // App-layer MIRROR of private.auth_can_manage_office (0066): admin anywhere; every role in its
  // own office; master/supervisor additionally across their own office subtree (finance is NOT in
  // that branch). Used ONLY to decide whether to render a control — the policy stays the real
  // boundary. Erring toward hiding a button is safe; showing one that always fails is not, and
  // that is exactly what a flat "canEdit" list produced for a finance user looking at a child
  // office's supplier.
  const manageableOfficeIds: string[] | null = (() => {
    if (role === "admin") return null; // null = every office this user can see
    const set = new Set<string>();
    if (myOfficeId) set.add(myOfficeId);
    if (myOfficeId && (role === "master" || role === "supervisor")) {
      const children = new Map<string, string[]>();
      for (const o of officeRows) {
        if (!o.parent_office_id) continue;
        children.set(o.parent_office_id, [...(children.get(o.parent_office_id) ?? []), o.id]);
      }
      const queue = [myOfficeId];
      while (queue.length) {
        const cur = queue.shift() as string;
        for (const child of children.get(cur) ?? []) {
          if (set.has(child)) continue;
          set.add(child);
          queue.push(child);
        }
      }
    }
    return [...set];
  })();

  const catalogNames = {
    transport: (companies ?? []).map((c) => ({ name: (c.name as string) ?? "", city: (c.city as string | null) ?? null })),
    restaurant: (restaurants ?? []).map((r) => ({ name: (r.name as string) ?? "", city: (r.city as string | null) ?? null })),
    // A guide's hometown is an operational fact, not an invoicing address, so it is NOT copied
    // into the payee's city — a blank the operator fills beats a plausible wrong value.
    guide: (guides ?? []).map((g) => ({
      name: `${(g.first_name as string) ?? ""} ${(g.last_name as string) ?? ""}`.trim(),
      city: null,
    })),
  };

  return (
    <PayableSuppliersClient
      suppliers={suppliers ?? []}
      catalogNames={catalogNames}
      officeLabels={officeLabels}
      myOfficeId={myOfficeId}
      manageableOfficeIds={manageableOfficeIds}
    />
  );
}
