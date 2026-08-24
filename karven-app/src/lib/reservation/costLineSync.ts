// DR-B — THE COST TABLE STOPS BEING BLIND TO ITS OWN SAVES. Pure, import-free.
//
// THE DEFECT. `ReservationDetailClient` held the supplier cost lines in a `useState` INITIALIZER:
//
//     const [lines, setLines] = useState<Cost[]>(props.costs.map(...));
//
// An initializer runs ONCE, at mount. Every money action on that screen already ended with
// `router.refresh()`, the server really did re-render, and the fresh `props.costs` really did
// arrive — but `lines` never looked at them again. So `+ Add cost line` and `Draft from quotation`
// committed on the server and changed NOTHING on screen. CC-26 could only tell the truth about
// that by asking the operator to reload the page, and its own comment named this module's job:
// "Re-seeding `lines` from props would be the better fix and is a separate slice."
//
// The overnight alpha then found the consequence: operators concluded the buttons did not work,
// which is the likeliest reason Supplier Cost / P&L looked unused across reservations.
//
// WHY A MERGE AND NOT A PLAIN RE-SEED. The freeze was also load-bearing. `wrap` refreshes in
// `finally`, so a refresh lands after EVERY action on the screen — including ones that have
// nothing to do with cost lines. A naive `setLines(props.costs)` would then wipe an amount the
// operator had typed and not yet saved, every time any other panel saved anything. That trades a
// silent no-op for silent data loss, which is worse.
//
// So the rule is: THE SERVER OWNS THE ROW SET, THE OPERATOR OWNS THEIR UNSAVED EDITS.
//   · a row the server added        → appears
//   · a row the server removed      → disappears
//   · a row the server CHANGED      → the server's values win (someone else saved it, or we did)
//   · a row the server left alone   → the local copy is kept, typed edits and all
//
// Nothing here talks to React, the router or the database; the screen decides WHEN to call it.

/**
 * Delimiters, built from their CODE POINTS and never written as literal characters.
 *
 * They are REQUIRED, not decoration. Concatenating field values with nothing between them makes
 * {description: "ab", currency: ""} and {description: "a", currency: "b"} produce the same string,
 * and a table that cannot tell those two apart silently keeps a stale row. ASCII 31 (unit
 * separator) and 30 (record separator) are what the encoding reserves for exactly this, and
 * neither can occur in a cost row's own text.
 *
 * `String.fromCharCode` rather than an inline literal because the literal is INVISIBLE — in the
 * editor, in review, and in a diff. This module was first written as `.join("")` and the tooling
 * that wrote it put a raw 0x1F and 0x1E inside those empty strings: the file READ as "join on
 * nothing" while BEHAVING as "join on a separator". Nothing on screen showed the difference, and
 * it surfaced only because a mutation test that should have failed did not. Nothing here may
 * depend on a byte a reader cannot see.
 */
const UNIT_SEP = String.fromCharCode(31);
const RECORD_SEP = String.fromCharCode(30);

/** The identity + content fingerprint of one row, used only to compare server states with each
 *  other. Field order is fixed, so the string is stable across renders. `undefined` and `null`
 *  both render as empty on purpose: a column absent from a legacy row and one explicitly null are
 *  the same fact here, and treating them as different would re-seed on every render forever. */
/** ONE normalisation, used by the fingerprint AND by the field-level merge below.
 *
 *  They must not drift. If the merge decided a field had changed while the signature decided the
 *  row had not, the screen would keep a value it had already been told to replace — or re-seed a
 *  table it had just been told was identical. Both are silent, and both are money. */
function fieldValue(row: Record<string, unknown>, field: string): string {
  const v = row[field];
  return v === null || v === undefined ? "" : String(v);
}

function rowFingerprint(row: Record<string, unknown>, fields: readonly string[]): string {
  return fields.map((f) => fieldValue(row, f)).join(UNIT_SEP);
}

/** The fields a cost row is compared on. `id` leads so the signature also encodes the row SET.
 *  Deliberately explicit rather than `Object.keys`: a key order that varies between the server
 *  payload and a locally-patched row would make identical rows compare unequal, and the table
 *  would re-seed — discarding typed edits — on renders where nothing had actually changed. */
export const COST_COMPARE_FIELDS = [
  "id", "supplier_id", "office_id", "category", "description",
  "amount", "expected_amount", "currency", "status", "cost_date", "variance_reason",
] as const;

/** A stable signature of a whole server-sent cost table. Two calls return the same string exactly
 *  when the server is telling us the same thing, so the screen can ask "did anything change?"
 *  without an effect and without a render loop. Row ORDER is part of it: the server returns cost
 *  lines in a defined order and a reorder is a real change the table should show. */
export function costRowsSignature(rows: readonly unknown[] | null | undefined): string {
  if (!Array.isArray(rows)) return "";
  return (rows as Record<string, unknown>[])
    .map((r) => rowFingerprint(r ?? {}, COST_COMPARE_FIELDS))
    .join(RECORD_SEP);
}

/**
 * The new visible table, given three inputs:
 *   `seed`  what the server said LAST time we looked
 *   `local` what is on screen now (`seed` plus whatever the operator has typed since)
 *   `next`  what the server is saying NOW
 *
 * THE RULE IS PER FIELD, and COST-OFFICE-01 is why. It used to be per ROW: the local copy was
 * kept only when the server's copy of the whole row had not moved, and any server move replaced
 * the row entire. That honoured the doctrine above only for rows nobody had saved. The screen has
 * two controls — the OFFICE dropdown and the VARIANCE REASON dropdown — that save ONE field
 * inline and then refresh, so the server's copy of that row HAS moved; the operator's unsaved
 * description and amount on the same row were thrown away with it. A green "Office saved" printed
 * over the loss. That is a data-entry loss bug, and the doctrine already said it must not happen.
 *
 * So, for each compared field:
 *   the SERVER moved it since `seed`   → the server's value. It is the record, and this is also
 *                                        how the field the operator just saved comes back.
 *   only the OPERATOR moved it         → their value. The server has never heard of this edit and
 *                                        is not contradicting it.
 *   neither moved it                   → identical either way; the server's is used.
 *
 * A CONFLICT — both moved the same field — resolves to the SERVER, deliberately and silently, for
 * the same reason the old row-level rule did: keeping a local value the server has contradicted is
 * the worse of the two failures on a money screen. This module does not surface conflicts; if that
 * is ever wanted it is a different slice, because it needs UI, not a merge rule.
 *
 * Rows are matched by `id`, never by position: `Draft from quotation` can insert several rows at
 * once and an index-matched merge would paste one row's typed amount onto another row's line.
 */
export function mergeCostLines<T extends { id: string }>(
  seed: readonly T[],
  local: readonly T[],
  next: readonly T[],
): T[] {
  const seedById = new Map(seed.map((row) => [row.id, row]));
  const localById = new Map(local.map((row) => [row.id, row]));
  return next.map((server) => {
    const before = seedById.get(server.id);
    const mine = localById.get(server.id);
    if (!before || !mine) return server;                    // new to this screen — nothing to keep
    const b = before as Record<string, unknown>;
    const s = server as Record<string, unknown>;
    const m = mine as Record<string, unknown>;
    let kept: Record<string, unknown> | null = null;
    for (const field of COST_COMPARE_FIELDS) {
      if (field === "id") continue;                         // identity, never an edit
      if (fieldValue(b, field) !== fieldValue(s, field)) continue;   // the server moved it: it wins
      if (fieldValue(b, field) === fieldValue(m, field)) continue;   // nobody moved it
      kept ??= { ...s };                                    // …only now is a copy worth making
      kept[field] = m[field];                               // the operator's unsaved edit survives
    }
    return kept === null ? server : (kept as T);            // untouched rows keep their identity
  });
}

/** Which compared fields the operator has changed on this row since the server last spoke.
 *
 *  The screen uses it to answer a question the merge cannot: after an inline single-field save,
 *  does this row STILL hold unsaved work? Without that, the operator reads "Office saved", quite
 *  reasonably concludes the row is saved, navigates away, and loses the typing the merge just went
 *  to the trouble of keeping — the same loss through a politer door.
 *
 *  `id` is excluded because it is identity, and the comparison is `fieldValue`'s, so null, empty
 *  and absent are one fact here exactly as they are everywhere else in this module. */
export function costRowDirtyFields<T extends { id: string }>(seedRow: T, localRow: T): string[] {
  const a = seedRow as Record<string, unknown>;
  const b = localRow as Record<string, unknown>;
  return COST_COMPARE_FIELDS.filter(
    (field) => field !== "id" && fieldValue(a, field) !== fieldValue(b, field),
  );
}
