// Storno on the journal (#154): which entries can be reversed, and how a reversal links to its original.
// Pure, so the rules are tested without a database. The database decides in the end (reverse_entry).

export type Role = "admin" | "accountant" | "owner";
export type Reversal = { id: string; entry_no: string; reversal_of: string };
export type StornoState =
  /** A button. */
  | "available"
  /** The role can't post (owner): a disabled button with the reason. */
  | "noRole"
  /** Already reversed: a tag with a link to the reversal. */
  | "reversed"
  /** The entry is itself a reversal: nothing to do, a link to the original. */
  | "isReversal"
  /** A year's closing entry (#229): never reversed, so no button. The database refuses it too (KX030). */
  | "isClosing";

export function stornoState(entry: { source: string; reversedBy: unknown }, role: Role): StornoState {
  if (entry.source === "reversal") return "isReversal";
  if (entry.source === "closing") return "isClosing";
  if (entry.reversedBy) return "reversed";
  return role === "owner" ? "noRole" : "available";
}

/** Adds to each entry the reversal that cancels it, and for a reversal the number of its original. */
export function linkReversals<E extends { id: string; entry_no: string; reversal_of: string | null }>(
  entries: E[], reversals: Reversal[], originals: { id: string; entry_no: string }[],
) {
  const byOriginal = new Map(reversals.map((r) => [r.reversal_of, r]));
  const original = new Map(originals.map((o) => [o.id, o.entry_no]));
  return entries.map((entry) => {
    const reversedBy = byOriginal.get(entry.id);
    return {
      ...entry,
      reversedBy: reversedBy ? { id: reversedBy.id, entryNo: reversedBy.entry_no } : null,
      reversalOf: entry.reversal_of ? { id: entry.reversal_of, entryNo: original.get(entry.reversal_of) ?? null } : null,
    };
  });
}
