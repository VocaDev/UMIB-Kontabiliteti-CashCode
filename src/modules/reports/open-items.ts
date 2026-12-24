// What the business is owed and what it owes today, line by line (#219). Pure logic on integer cents, so it can be
// tested without a database. Each side's lines always add up to its ledger accounts: what has a name is listed by
// name, and what has none (a balance from before Kontix, wages, taxes) gets a line of its own.

const ZERO = BigInt(0);
const min = (a: bigint, b: bigint) => (a < b ? a : b);
const positive = (value: bigint) => (value > ZERO ? value : ZERO);

export type Month = { year: number; month: number };
/** What is owed month by month and paid with pay_payroll_balance: a payroll, the tax held back from rent and the tax of a quarter (#392). */
export type PayrollKind = "wages" | "wage_tax" | "pension" | "rent_tax" | "income_tax";
/** What pay_payroll_balance pays: the months above, and what is owed to suppliers abroad (4020), which has no invoice. */
export type OwedKind = PayrollKind | "foreign_suppliers";

/** `name` is the partner's or the account's. The kinds with no name get their words from the messages. */
export type OpenItem = {
  key: string;
  kind: "invoice" | "balance" | "opening" | "noPartner" | "unmatched" | "account" | "vat" | PayrollKind;
  amount: bigint;
  name: string | null;
  partnerId: string | null;
  number: string | null;
  /** The month of a tax or a payroll; null for what is left from earlier months. */
  month: Month | null;
  dueDate: string | null;
  /** The amount is on the posting account, so "Arkëto" or "Paguaj" can settle it without an invoice. */
  settles: boolean;
  /** Owed to suppliers abroad (4020) with no partner on it, as an advert or an import is booked: "Paguaj" settles the account. */
  abroad?: true;
};

export type InvoiceRow = { id: string; partnerId: string; name: string; number: string; dueDate: string | null; amount: bigint };
/** One row of open_partner_balances, with the partner's name; without a partner, the name of an account that says more. */
export type PartnerRow = { accountId: string; partnerId: string | null; name: string | null; opening: bigint; balance: bigint; invoiced: bigint };

const item = (fields: Pick<OpenItem, "key" | "kind" | "amount"> & Partial<OpenItem>): OpenItem => ({
  name: null, partnerId: null, number: null, month: null, dueDate: null, settles: false, ...fields,
});

/**
 * The open invoices, then what each partner owes beyond them, then what has no partner. `total` is the balance of
 * the accounts; when a payment was booked without its invoice, the last line takes the difference.
 */
export function partnerItems(invoices: InvoiceRow[], balances: PartnerRow[], mainAccount: string | undefined, total: bigint, foreignAccount?: string): OpenItem[] {
  const items = invoices.filter(({ amount }) => amount > ZERO).map((row) => item({
    key: `invoice-${row.id}`, kind: "invoice", amount: row.amount, name: row.name, partnerId: row.partnerId,
    number: row.number, dueDate: row.dueDate,
  }));
  for (const row of balances) {
    const rest = row.balance - row.invoiced;
    if (rest <= ZERO) continue;
    const settles = row.accountId === mainAccount;
    if (row.partnerId !== null) {
      items.push(item({ key: `balance-${row.accountId}-${row.partnerId}`, kind: "balance", amount: rest, name: row.name, partnerId: row.partnerId, settles }));
      continue;
    }
    if (row.name !== null) {
      items.push(item({ key: `account-${row.accountId}`, kind: "account", amount: rest, name: row.name,
        ...(row.accountId === foreignAccount && { abroad: true as const }) }));
      continue;
    }
    // Payments with no partner settle the opening balance first.
    const opening = min(positive(row.opening), rest);
    if (opening > ZERO) items.push(item({ key: `opening-${row.accountId}`, kind: "opening", amount: opening, settles }));
    if (rest > opening) items.push(item({ key: `none-${row.accountId}`, kind: "noPartner", amount: rest - opening, settles }));
  }
  const difference = total - sumItems(items);
  return difference === ZERO ? items : [...items, item({ key: "unmatched", kind: "unmatched", amount: difference })];
}

/**
 * A tax or payroll account's balance, split over the months it comes from. The oldest month is paid first, so what
 * is left belongs to the newest ones. `months` is newest first; the rest gets a line without a month.
 */
export function monthItems(kind: "vat" | PayrollKind, balance: bigint, months: { month: Month; amount: bigint; dueDate: string }[]): OpenItem[] {
  const items: OpenItem[] = [];
  let left = positive(balance);
  for (const { month, amount, dueDate } of months) {
    const part = min(left, positive(amount));
    if (part <= ZERO) continue;
    items.push(item({ key: `${kind}-${month.year}-${month.month}`, kind, amount: part, month, dueDate, settles: kind !== "vat" }));
    left -= part;
  }
  if (left > ZERO) items.push(item({ key: `${kind}-earlier`, kind, amount: left, settles: kind !== "vat" }));
  return items.reverse();
}

export type VatMonth = { month: Month; dueDate: string; amount: bigint; result?: bigint; creditBefore?: bigint };

/**
 * The VAT still to pay: the VAT accounts, plus the credits in them that no declared month has used. A credit of this
 * month doesn't lower what last month's return asks for. `months` is newest first, each as getVatDue gives it.
 */
export function vatItems(bookBalance: bigint, months: VatMonth[]): OpenItem[] {
  let toPay = bookBalance + (months.at(-1)?.creditBefore ?? ZERO);
  for (const { amount, result = amount } of months) toPay += positive(amount) - result;
  return monthItems("vat", toPay, months);
}

export const accountItem = (code: string, name: string, amount: bigint) => item({ key: `account-${code}`, kind: "account", amount, name });

export const sumItems = (items: { amount: bigint }[]) => items.reduce((sum, { amount }) => sum + amount, ZERO);

export function addDays(isoDate: string, days: number) {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export const isLate = ({ dueDate }: { dueDate: string | null }, today: string) => dueDate !== null && dueDate < today;
export const lateAmount = (items: OpenItem[], today: string) => sumItems(items.filter((row) => isLate(row, today)));

export const AGES = ["notDue", "to30", "to60", "over60", "noDate"] as const;
export type Aging = Record<(typeof AGES)[number], bigint>;

/** By days after the due date: not due yet, 1–30, 31–60, over 60, and what has no due date. */
export function aging(items: OpenItem[], today: string): Aging {
  const ages: Aging = { notDue: ZERO, to30: ZERO, to60: ZERO, over60: ZERO, noDate: ZERO };
  for (const { dueDate, amount } of items) {
    const age = dueDate === null ? "noDate" : dueDate >= today ? "notDue"
      : dueDate >= addDays(today, -30) ? "to30" : dueDate >= addDays(today, -60) ? "to60" : "over60";
    ages[age] += amount;
  }
  return ages;
}

export type OpenGroup = { key: string; first: OpenItem; amount: bigint; count: number; dueDate: string | null; late: boolean };

/** One row per partner, and one per line that has none. Overdue first, the oldest date on top; then the largest. */
export function groupItems(items: OpenItem[], today: string): OpenGroup[] {
  const groups = new Map<string, OpenGroup>();
  for (const row of items) {
    const key = row.partnerId ?? row.key;
    const group = groups.get(key);
    if (!group) {
      groups.set(key, { key, first: row, amount: row.amount, count: 1, dueDate: row.dueDate, late: isLate(row, today) });
      continue;
    }
    group.amount += row.amount;
    group.count += 1;
    if (row.dueDate && (!group.dueDate || row.dueDate < group.dueDate)) group.dueDate = row.dueDate;
    group.late = isLate(group, today);
  }
  return [...groups.values()].sort((a, b) => {
    if (a.late !== b.late) return a.late ? -1 : 1;
    if (a.late && a.dueDate !== b.dueDate) return a.dueDate! < b.dueDate! ? -1 : 1;
    return a.amount === b.amount ? a.key.localeCompare(b.key) : a.amount > b.amount ? -1 : 1;
  });
}

/**
 * "Paratë në 30 ditët e ardhshme". Money in: only what has a due date within 30 days (late ones included, and shown
 * as such). Money out is counted with more care: supplier debts and wages with no date can be asked for any day, so
 * they count too. What is left out is returned, so the screen can say it.
 */
export function cashForecast(cash: bigint, receivables: OpenItem[], payables: OpenItem[], today: string) {
  const until = addDays(today, 30);
  const byDate = (a: OpenItem, b: OpenItem) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") || a.key.localeCompare(b.key);
  const within = (row: OpenItem) => row.dueDate !== null && row.dueDate <= until;
  // A payment booked without its invoice (below zero) lowers what the listed invoices will still bring.
  const moneyIn = receivables.filter((row) => within(row) || row.amount < ZERO).sort(byDate);
  const moneyOut = payables.filter((row) => within(row) || (row.dueDate === null && row.kind !== "account")).sort(byDate);
  return {
    cash, until, moneyIn, moneyOut,
    result: cash + sumItems(moneyIn) - sumItems(moneyOut),
    lateIn: lateAmount(moneyIn, today),
    leftOutIn: sumItems(receivables) - sumItems(moneyIn),
    leftOutOut: sumItems(payables) - sumItems(moneyOut),
  };
}
