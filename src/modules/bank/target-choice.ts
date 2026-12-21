// What a person can pick by hand for an open bank line (#237): an open invoice or bill, or a ledger account.
// Types and rules only, so the client component and the server share them.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { toCents } from "../../lib/money";

/**
 * An open sale, an open purchase, or a "bill": one approved from a document, owed on the payables account with
 * no invoice row (#214), so `id` is its entry. Amounts are decimal strings: the list goes to a client component.
 */
export type OpenTarget = { kind: "sales" | "purchase" | "bill"; id: string; label: string; date: string; amountOpen: string };

export type AccountTarget = { id: string; code: string; name: string; type: "asset" | "liability" | "equity" | "revenue" | "expense" };

export type MatchTargets = { open: OpenTarget[]; accounts: AccountTarget[] };

/** The part of a line the choice depends on. `amount` is signed: above zero is money in. */
export type LineToMatch = { bookingDate: string; amount: string };

/**
 * The open documents a line can pay, as reconcile_bank_line allows: money in for a sale, out for a purchase, not
 * dated after the line, with at least the line's amount open (a bill without an invoice row: exactly that amount).
 * The ones with the exact amount come first, then the newest.
 */
export function fittingTargets(targets: OpenTarget[], line: LineToMatch): OpenTarget[] {
  const cents = toCents(line.amount);
  const zero = BigInt(0);
  const amount = cents < zero ? -cents : cents;
  const exact = (target: OpenTarget) => toCents(target.amountOpen) === amount;
  return targets
    .filter((target) => (target.kind === "sales") === (cents > zero) && target.date <= line.bookingDate
      && (target.kind === "bill" ? exact(target) : toCents(target.amountOpen) >= amount))
    .sort((a, b) => Number(exact(b)) - Number(exact(a)) || b.date.localeCompare(a.date) || a.label.localeCompare(b.label));
}

/** The accounts in the order of the choice: expenses first for money out, income first for money in, then the rest. */
export function accountGroups(accounts: AccountTarget[], line: LineToMatch) {
  const main = toCents(line.amount) > BigInt(0) ? "revenue" as const : "expense" as const;
  const second = main === "revenue" ? "expense" as const : "revenue" as const;
  return [
    { group: main, accounts: accounts.filter((account) => account.type === main) },
    { group: "other" as const, accounts: accounts.filter((account) => account.type !== main && account.type !== second) },
    { group: second, accounts: accounts.filter((account) => account.type === second) },
  ].filter(({ accounts }) => accounts.length > 0);
}
