import type { MessageKey } from "../shell/messages";

// The class of an account is the first digit of its code, as in the Kosovo chart of accounts.
// Classes 3, 4, 6 and 7 hold one account type each, so they share its name.
const CLASS_NAMES: Record<string, MessageKey> = {
  "1": "books.class.1",
  "2": "books.class.2",
  "3": "books.type.equity",
  "4": "books.type.liability",
  "6": "books.type.expense",
  "7": "books.type.revenue",
};

/** The message key that names a class, or null for a class without a name of its own. */
export function classLabelKey(accountClass: string): MessageKey | null {
  return CLASS_NAMES[accountClass] ?? null;
}

/** Accounts grouped by class, the classes and the accounts in each in code order. */
export function groupByClass<A extends { code: string }>(accounts: A[]): { accountClass: string; accounts: A[] }[] {
  const sorted = [...accounts].sort((a, b) => a.code.localeCompare(b.code, "en", { numeric: true }));
  const groups = new Map<string, A[]>();
  for (const account of sorted) {
    const accountClass = account.code.charAt(0);
    groups.set(accountClass, [...(groups.get(accountClass) ?? []), account]);
  }
  return [...groups].map(([accountClass, accounts]) => ({ accountClass, accounts }));
}
