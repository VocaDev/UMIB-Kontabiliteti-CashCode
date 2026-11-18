// Reads the "new entry" form. It only checks the shape and turns what was typed into the strings
// post_entry takes ("1234.50"). Money is never a float: amounts go through integer cents.
// Balance, accounts, periods and the rest of the rules are the database's job (KX001 to KX013).
// Relative imports: the tests run without the "@/" alias.
import { parseDateInput } from "../../components/ui/postingDate";
import { fromCents, parseMoneyInput } from "../../lib/money";
import type { LedgerErrorCode } from "./errors";

export type EntryLine = { accountId: string; debit: string; credit: string };
export type EntryInput = {
  companyId: string;
  /** One id per form, sent as p_source_id: a double click or a retry then fails with KX010. */
  sourceId: string;
  entryDate: string;
  description: string;
  lines: EntryLine[];
};

export type ParsedEntry = { ok: true; data: EntryInput } | { ok: false; code: LedgerErrorCode };

type FormLike = { get(name: string): unknown; getAll(name: string): unknown[] };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_DESCRIPTION = 500;
const MAX_LINES = 100;

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

/** "" is no amount; anything that is not a clear amount (including "1.234") is rejected, as KX007 would. */
function cents(typed: string): string | null {
  if (typed === "") return fromCents(BigInt(0));
  const parsed = parseMoneyInput(typed);
  return parsed.kind === "ok" ? fromCents(parsed.cents) : null;
}

export function parseEntryForm(form: FormLike): ParsedEntry {
  const companyId = text(form.get("companyId"));
  if (!UUID.test(companyId)) return { ok: false, code: "form.company" };
  const sourceId = text(form.get("sourceId"));
  if (!UUID.test(sourceId)) return { ok: false, code: "form.request" };
  const entryDate = parseDateInput(text(form.get("entryDate")));
  if (!entryDate) return { ok: false, code: "form.date" };
  const description = text(form.get("description"));
  if (!description || description.length > MAX_DESCRIPTION) return { ok: false, code: "form.description" };

  const accounts = form.getAll("account").map(text);
  const debits = form.getAll("debit").map(text);
  const credits = form.getAll("credit").map(text);
  if (accounts.length > MAX_LINES) return { ok: false, code: "KX007" };

  const lines: EntryLine[] = [];
  for (const [i, accountId] of accounts.entries()) {
    const typedDebit = debits[i] ?? "";
    const typedCredit = credits[i] ?? "";
    // A row the accountant left empty is not a line.
    if (!accountId && !typedDebit && !typedCredit) continue;
    if (!UUID.test(accountId)) return { ok: false, code: "KX003" };
    const debit = cents(typedDebit);
    const credit = cents(typedCredit);
    if (debit === null || credit === null) return { ok: false, code: "KX007" };
    lines.push({ accountId, debit, credit });
  }
  return { ok: true, data: { companyId, sourceId, entryDate, description, lines } };
}
