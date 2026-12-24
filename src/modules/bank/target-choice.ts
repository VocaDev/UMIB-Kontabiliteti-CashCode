// What a person can pick by hand for an open bank line (#237): an open invoice or bill, or a ledger account.
// Types and rules only, so the client component and the server share them.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { toCents } from "../../lib/money";

/**
 * An open sale, an open purchase, or a "bill": one approved from a document, owed on the payables account with
 * no invoice row (#214), so `id` is its entry. Amounts are decimal strings: the list goes to a client component.
 */
export type OpenTarget = { kind: "sales" | "purchase" | "bill"; id: string; label: string; date: string; amountOpen: string };

export type AccountTarget = { id: string; code: string; name: string; type: "asset" | "liability" | "equity" | "revenue" | "expense";
  /** What the books say is still owed on a liability (wages, taxes, a loan): a payment out usually settles it. */
  owed?: string;
  /** What the books say customers abroad or others still owe: money in usually pays it, it isn't new income. */
  due?: string };

export type MatchTargets = { open: OpenTarget[]; accounts: AccountTarget[] };

/** The part of a line the choice depends on. `amount` is signed: above zero is money in. `words`: its text and its partner. */
export type LineToMatch = { bookingDate: string; amount: string; words?: string };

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

/**
 * The accounts in the order of the choice. For money out what is already owed comes first (paying the wages isn't
 * a new expense), then the expenses; for money in what is already due (a client abroad who pays an invoice), then
 * the income; then the rest.
 */
export function accountGroups(accounts: AccountTarget[], line: LineToMatch) {
  const main = toCents(line.amount) > BigInt(0) ? "revenue" as const : "expense" as const;
  const second = main === "revenue" ? "expense" as const : "revenue" as const;
  const open = accounts.filter((account) => main === "expense" ? account.owed : account.due);
  return [
    { group: main === "expense" ? "owed" as const : "due" as const, accounts: open },
    { group: main, accounts: accounts.filter((account) => account.type === main) },
    { group: "other" as const, accounts: accounts.filter((account) => account.type !== main && account.type !== second && !open.includes(account)) },
    { group: second, accounts: accounts.filter((account) => account.type === second) },
  ].filter(({ accounts }) => accounts.length > 0);
}

// Wages and what goes to ATK: another payment can have the same amount by chance (an advert of 70 € is not the
// pension of 70 €), so the line has to name them too.
const NAMED: readonly [RegExp, RegExp][] = [
  [/^41/, /\b(paga|pagat|page|rrog\w*|neto|wages?|salar\w*)\b/],
  [/^4[234]/, /\b(atk|tatim\w*|tax\w*|pension\w*|kontribut\w*|trust\w*|wm|cm|qira\w*|rent)\b/],
];

/** The one account whose open amount is exactly what the line pays; none when two fit, so nothing is guessed. */
export function owedExactly(accounts: AccountTarget[], line: LineToMatch): AccountTarget | null {
  const cents = toCents(line.amount);
  const [amount, open] = cents < BigInt(0) ? [-cents, "owed" as const] : [cents, "due" as const];
  const fits = accounts.filter((account) => account[open] && toCents(account[open]) === amount);
  if (fits.length !== 1) return null;
  const words = (line.words ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const rule = NAMED.find(([code]) => code.test(fits[0].code));
  return !rule || rule[1].test(words) ? fits[0] : null;
}
