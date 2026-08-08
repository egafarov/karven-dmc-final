// PKGC-01 — THE PARTNER CODE IS UNIQUE PER TENANT, BUT IT WAS CHOSEN FROM WHAT ONE OFFICE CAN SEE.
// Pure, import-free.
//
// THE DEFECT, proven live. A GE Master pressed Create on `/partners` and got an HTTP 500 whose text
// was the Next production mask ("the specific message is omitted in production builds"). The Vercel
// runtime log for the same second carried the real one:
//
//     duplicate key value violates unique constraint "partner_tenant_id_code_key"   (digest 714562137)
//
// `createPartner` picks a code by taking the first letters of the partner's name and walking
// BASE, BASE2, BASE3… until it finds one that is not in a list of codes it read with
//
//     supabase.from("partner").select("code")
//
// That read is scoped by the `partner_select` policy, which since 0053/0066 is
// `private.auth_can_see_office(office_id)` — the caller's own office plus its subtree. The UNIQUE
// constraint, however, is `unique (tenant_id, code)` (0010): the whole tenant.
//
// So the domain the value must be unique in is strictly WIDER than the domain the chooser can see,
// for every role except admin. A Master in GE therefore computes a code that is genuinely free in
// their view and already taken in the tenant, and the database — correctly — refuses it. The
// original alpha asymmetry ("master GE/AM fails, AZ supervisor succeeds") needs no role bug to
// explain it: the AZ supervisor could see the rows whose codes collide, so their walk stepped past
// them. Nothing in the role matrix, the RLS policies or the partner triggers is wrong.
//
// THE RULE THIS MODULE ENCODES. A value that must be unique across a scope you cannot read may not
// be chosen by reading. It must be PROPOSED and then CONFIRMED by the only component that can see
// the whole scope — the database. The visible codes stay useful as a first guess (they make the
// common case a single round-trip), but the authority is the constraint, not the SELECT.
//
// WHAT THIS MODULE DELIBERATELY DOES NOT DO. It does not widen any policy, it does not read with
// elevated rights, and it does not reach for a SECURITY DEFINER allocator in the database — that
// would be the cleaner architecture and it is a MIGRATION, which this slice is not allowed to make.
// Office and tenant isolation are untouched: the retry never learns which code collided or whose it
// is, only that its own proposal was refused.
//
// PURE: no React, no DOM, no database client, no server runtime.

/** The constraint that decides. Named explicitly so a retry can never be triggered by SOME OTHER
 *  unique violation on the same table — a future `unique (tenant_id, name)` would otherwise send
 *  this into a loop that renames a code to fix a duplicate name, and never converge. */
export const PARTNER_CODE_UNIQUE_CONSTRAINT = "partner_tenant_id_code_key";

/** PostgreSQL `unique_violation`. Its PRESENCE is also what makes this a DECISION rather than a
 *  lost answer: postgrest-js reports a dropped socket and a real SQLSTATE in the same `error`
 *  field, and only the one carrying a code proves the statement reached the database and rolled
 *  back. A retry on a lost answer could create a second partner. */
export const UNIQUE_VIOLATION = "23505";

/** How many codes may be proposed for ONE create before giving up. Generous enough that a real
 *  directory never reaches it (BASE, BASE2 … BASE25), small enough that a pathological case ends
 *  in a sentence instead of hammering the database. */
export const PARTNER_CODE_ATTEMPT_CAP = 25;

interface DriverError { code?: unknown; message?: unknown }

/** Is this the tenant-unique partner-code collision, and nothing else?
 *
 *  BOTH halves are required. The SQLSTATE alone would also match a duplicate on any other unique
 *  index this table may grow; the constraint name alone would match a message that merely mentions
 *  it. Anything that fails either half is NOT retried — it is reported. */
export function isPartnerCodeConflict(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const e = error as DriverError;
  if (String(e.code ?? "") !== UNIQUE_VIOLATION) return false;
  return String(e.message ?? "").includes(PARTNER_CODE_UNIQUE_CONSTRAINT);
}

/** Did the database DECIDE, or did the answer go missing? A SQLSTATE means the statement was
 *  judged and rolled back — safe to state plainly that nothing was written. No SQLSTATE means the
 *  write MAY have landed, which is not a decision and must never be reported as one. */
export function isDecidedRefusal(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  return String((error as DriverError).code ?? "") !== "";
}

/** The operator typed this code themselves. It is NOT silently changed — a partner code becomes the
 *  invoice prefix (WGN-2706-03), so quietly saving a different one than the one on screen would put
 *  an unexpected prefix on every invoice that partner ever receives. They are told, and they choose. */
export const PARTNER_CODE_TAKEN =
  "Partner code is already used. Choose another code.";

/** Every proposal in the run was refused. Says what to do rather than what broke, and does not
 *  promise a retry will help — after 25 collisions something about the directory needs a human. */
export const PARTNER_CODE_EXHAUSTED =
  "KARVEN could not find a free partner code for this name. Type a short code yourself (2–5 characters, A–Z or 0–9) and create the partner again.";

/** A decided refusal that is NOT the code collision. Neutral on purpose: the driver sentence behind
 *  it names tables, columns, constraints and sometimes row values, none of which an operator can
 *  act on and none of which may cross to the browser. */
export const PARTNER_CREATE_REFUSED =
  "KARVEN could not save this partner. Nothing was written. Check the values and try again, or ask your administrator.";

/** No usable answer came back. THROWN by the action rather than returned, deliberately: a returned
 *  refusal states "nothing was written", and here that may be false. Thrown, it is masked by the
 *  framework into the generic error the screen already treats as "we do not know" — which is the
 *  correct default. The sentence is authored anyway so that nothing raw can leak if that ever
 *  changes. */
export const PARTNER_CREATE_UNCONFIRMED =
  "KARVEN could not confirm whether the partner was created. Reload the Partners list and check before creating it again.";

/* ── PR #127 ADDENDUM (REVIZOR MINOR-1) — THE LOOP ITSELF LIVES HERE NOW ──────────────────────
 *
 * It used to sit inline in `createPartner`, and the slice's behaviour test executed a TRANSCRIPT of
 * it written in the test file rather than the shipped code. REVIZOR proved what that costs: four
 * mutations of the real loop — dropping the `!` from the conflict check, making `taken.add(code)`
 * dead, moving it after the next proposal, and starting the attempt counter at 0 — all left the
 * suite green, because the transcript was correct even while the shipped loop was not.
 *
 * Moving the loop into this pure module is the smallest change that fixes that. `createPartner`
 * imports `@/lib/...`, and the vitest config resolves no `@/` alias — importing the action into a
 * test would mean editing `vitest.config.ts`, which this addendum is not allowed to touch. Here
 * there is nothing to resolve and nothing to stub: the test calls the real function and hands it a
 * fake insert. Behaviour is unchanged; only its address is.
 *
 * The database is still the authority. This function proposes, the injected `insert` answers, and
 * every decision below is made from that answer alone. */

/** One attempt's answer, shaped exactly like a postgrest-js result so the caller can pass one
 *  through untouched. */
export interface InsertAttempt<T> { readonly data?: T | null; readonly error?: unknown }

/** What the whole run did, as data. The caller maps these onto its own transport — none of them
 *  is an exception, so nothing here can be masked by a framework on the way out. */
export type PartnerCodeResult<T> =
  | { readonly kind: "created"; readonly data: T; readonly code: string; readonly attempts: number }
  | { readonly kind: "typed_code_taken"; readonly code: string; readonly attempts: number }
  | { readonly kind: "exhausted"; readonly attempts: number }
  | { readonly kind: "write_refused"; readonly attempts: number }
  | { readonly kind: "unconfirmed"; readonly attempts: number };

/**
 * Insert with a code the caller PROPOSES and the database CONFIRMS.
 *
 * `seen` is what the caller's RLS-scoped read returned — a first guess, never the authority. On the
 * named tenant-unique collision the refused code is added to that set and `nextCode` is asked for
 * another, which is what guarantees progress: the set grows by exactly the code that just failed, so
 * the next proposal cannot repeat it. Do those two steps in the other order and the suggester is
 * asked with a stale set and hands back the same refused code until the cap — silently turning the
 * fix back into the bug, with no visible edit to the retry itself.
 *
 * The attempt counter starts at ONE because it counts inserts actually made, and the cap is the
 * number of inserts this function may make. Starting at zero spends one more round-trip than the
 * cap allows.
 */
export async function insertWithFreeCode<T>(opts: {
  readonly firstCode: string;
  readonly codeWasTyped: boolean;
  readonly seen: readonly string[];
  readonly nextCode: (taken: string[]) => string;
  readonly insert: (code: string) => Promise<InsertAttempt<T>>;
  readonly attemptCap?: number;
}): Promise<PartnerCodeResult<T>> {
  const cap = opts.attemptCap ?? PARTNER_CODE_ATTEMPT_CAP;
  const taken = new Set<string>(opts.seen.map((c) => String(c).toUpperCase()));
  let code = opts.firstCode;
  for (let attempt = 1; ; attempt++) {
    const { data, error } = await opts.insert(code);
    if (!error) return { kind: "created", data: data as T, code, attempts: attempt };
    // Not the collision we own: a SQLSTATE means the database decided, no SQLSTATE means the
    // answer was lost. Neither is retried — retrying a lost answer could create a second partner.
    if (!isPartnerCodeConflict(error)) {
      return isDecidedRefusal(error)
        ? { kind: "write_refused", attempts: attempt }
        : { kind: "unconfirmed", attempts: attempt };
    }
    // A typed code is the operator's; it is reported, never walked.
    if (opts.codeWasTyped) return { kind: "typed_code_taken", code, attempts: attempt };
    if (attempt >= cap) return { kind: "exhausted", attempts: attempt };
    taken.add(code);
    code = opts.nextCode([...taken]);
  }
}
