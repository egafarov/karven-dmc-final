// HOTEL-ROLES-01 — WHO MAY CHANGE THE HOTEL CATALOGUE. One named predicate, one authored refusal.
//
// THE DEFECT THIS CLOSES. `hotels/page.tsx` computed its edit right from a list of ALL FIVE roles,
// so `canEdit` was a constant `true` wearing the costume of a role check: Finance and Regular could
// rewrite supplier cost data. ROLE-AFF-01 §8 pinned that as DECISION A and was explicitly forbidden
// to take it. The owner has now taken it: /hotels stays READABLE for every authenticated role and
// MUTABLE only for Admin, Master and Supervisor — the same line /landmarks, /restaurants,
// /transport, /extra-services, /guides and /optionals already draw.
//
// WHY A MODULE AND NOT A CAPABILITY ROW. `capabilities.ts` is a documentation table whose thirteen
// rows three other specs count; none of them expresses "may edit a catalogue", and adding one would
// move a pinned number without teaching any code anything. So this reuses the shape ROLE-USERS-01
// used for /users instead: one small pure module imported by BOTH the page and the server actions,
// so the screen and the door cannot drift apart.
//
// PURE. No React, no Supabase, no server runtime — importable from a "use client" screen, from a
// "use server" action file, and from a node-environment test alike.

/** The three operational roles that may change hotel data. Frozen, so a caller cannot widen the
 *  policy by mutating the array it was handed. */
export const HOTEL_CATALOGUE_EDIT_ROLES: readonly string[] = Object.freeze(["admin", "master", "supervisor"]);

/** May this role create, change, deactivate or delete anything in the hotel catalogue — the hotel
 *  profile, its rates, its stop-sales and its contacts alike?
 *
 *  DENY BY DEFAULT, and deliberately total: it takes `unknown` because the value reaching it is a
 *  database column that may be null, may be missing, and may one day hold a role string nobody has
 *  added to the union yet. Anything that is not one of the three listed strings — "Admin" in the
 *  wrong case included — is a no. */
export function canEditHotelCatalogue(role: unknown): boolean {
  return HOTEL_CATALOGUE_EDIT_ROLES.includes(typeof role === "string" ? role : "");
}

/** What the SERVER says when it refuses a hotel write.
 *
 *  RETURNED, never thrown — the A-008 lesson this repo paid for twice. In a production build Next
 *  replaces a THROWN server-action message with a generic sentence plus a digest, so a thrown
 *  refusal reaches the operator as "we do not know" over a write that certainly never happened.
 *  Carried as ordinary return data this sentence arrives intact, and it says the three things an
 *  operator needs: who may do this, that nothing changed, and how to get it done.
 *
 *  Plain words only. No role identifiers, no SQLSTATE, no policy names — nothing a reader would
 *  have to be an engineer to parse. */
export const HOTEL_CATALOGUE_WRITE_DENIED =
  "Hotel details, rates, stop-sales and contacts are maintained by Admin, Master and Supervisor users. "
  + "Nothing was changed. You can still read everything on this screen; ask an Admin, Master or your "
  + "office Supervisor to make the change.";

/** What the SCREEN says to a role that may read but not edit.
 *
 *  /offices set this precedent and ROLE-AFF-01 §8 named it the opposite of a dead door: a page that
 *  explains its own read-only state is worth opening. Without this line a Finance user simply finds
 *  buttons missing and has to guess whether that is a permission or a bug. */
export const HOTEL_CATALOGUE_READ_ONLY_NOTE =
  "Read-only view. Hotel details, rates, stop-sales and contacts are maintained by Admin, Master and "
  + "Supervisor users. Everything on this screen stays readable.";
