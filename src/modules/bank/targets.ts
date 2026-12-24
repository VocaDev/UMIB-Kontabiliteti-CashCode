// The open invoices and the ledger accounts that a bank line can be matched with by hand (#237), for the lines
// no rule found anything for. reconcile_bank_line checks the choice again.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { fromCents, toCents } from "../../lib/money";
import { readRows } from "../../lib/supabase/read";
import { getPostingAccounts, getUnbilledPayables, type PostingPurpose } from "../ledger/queries";
import type { CompanyContext } from "../tenancy/queries";
import type { AccountTarget, MatchTargets, OpenTarget } from "./target-choice";

type InvoiceRow = { invoice_id: string; kind: "sales" | "purchase"; partner_id: string; number: string; issue_date: string; amount_open: string };
type BillRow = { entry_id: string; partner_id: string | null; credit: string;
  journal_entries: { entry_no: string; entry_date: string; description: string } };
type RentTaxRow = { entry_id: string; tax_entry_id: string; tax: string };
type BalanceRow = { account_id: string; debit: string; credit: string };
type AccountRow = { id: string; code: string; name_sq: string; name_en: string | null; type: AccountTarget["type"] };

/**
 * Not offered for "Regjistro në llogari": receivables and payables need a partner (picking the invoice does that),
 * and the year's result comes only from closing the year. The VAT account stays: the VAT paid to ATK goes there.
 */
const NOT_BY_HAND: readonly PostingPurpose[] = ["receivables", "payables", "current_year_result"];

/** The active accounts a bank line may be written to, by code. The line's own bank account is left out by the caller. */
export async function getMatchAccounts(context: CompanyContext, language: "sq" | "en" = "sq"): Promise<AccountTarget[]> {
  const { db, company } = context;
  const [accounts, posting] = await Promise.all([
    readRows<AccountRow>((from, to) => db.from("accounts").select("id,code,name_sq,name_en,type")
      .eq("company_id", company.id).eq("is_active", true).eq("is_postable", true).order("code").order("id").range(from, to)),
    getPostingAccounts(context),
  ]);
  const kept = new Set(NOT_BY_HAND.map((purpose) => posting.get(purpose)));
  return accounts.filter((account) => !kept.has(account.id)).map(({ id, code, type, name_sq, name_en }) => ({
    id, code, type, name: language === "en" && name_en ? name_en : name_sq,
  }));
}

// Customers abroad and other receivables. The customers in Kosovo are matched by invoice, not here.
const DUE = /^24[23]/;

/** What is owed on each liability and due on each receivable today, over every month. */
async function withOwed({ db, company }: CompanyContext, accounts: AccountTarget[]): Promise<AccountTarget[]> {
  const open = accounts.filter((account) => account.type === "liability" || DUE.test(account.code)).map((account) => account.id);
  if (!open.length) return accounts;
  const rows = await readRows<BalanceRow>((from, to) => db.from("account_balances")
    .select("account_id,debit::text,credit::text").eq("company_id", company.id).in("account_id", open)
    .order("account_id").order("period_id").range(from, to).overrideTypes<BalanceRow[], { merge: false }>());
  const owed = new Map<string, bigint>();
  for (const row of rows) owed.set(row.account_id, (owed.get(row.account_id) ?? BigInt(0)) + toCents(row.credit) - toCents(row.debit));
  return accounts.map((account) => {
    const amount = owed.get(account.id) ?? BigInt(0);
    if (DUE.test(account.code)) return amount < BigInt(0) ? { ...account, due: fromCents(-amount) } : account;
    return amount > BigInt(0) ? { ...account, owed: fromCents(amount) } : account;
  });
}

/** Bills approved from a document while their supplier is still owed that much without an invoice row. */
async function openBills(context: CompanyContext): Promise<OpenTarget[]> {
  const { db, company } = context;
  const [owed, posting] = await Promise.all([getUnbilledPayables(context), getPostingAccounts(context)]);
  const payables = posting.get("payables");
  if (!owed?.length || !payables) return [];
  const owedTo = new Map(owed.map((row) => [row.partnerId, toCents(row.amount)]));
  const [bills, reversals, rentTaxes] = await Promise.all([
    readRows<BillRow>((from, to) => db.from("journal_lines")
      .select("entry_id,partner_id,credit::text,journal_entries!inner(entry_no,entry_date,description)")
      .eq("company_id", company.id).eq("account_id", payables).gt("credit", 0).eq("journal_entries.source", "ai")
      .order("id").range(from, to).overrideTypes<BillRow[], { merge: false }>()),
    readRows<{ reversal_of: string }>((from, to) => db.from("journal_entries").select("reversal_of")
      .eq("company_id", company.id).eq("source", "reversal").order("seq").range(from, to)
      .overrideTypes<{ reversal_of: string }[], { merge: false }>()),
    readRows<RentTaxRow>((from, to) => db.from("rent_tax_decisions").select("entry_id,tax_entry_id,tax::text")
      .eq("company_id", company.id).eq("decision", "withheld").order("id").range(from, to)
      .overrideTypes<RentTaxRow[], { merge: false }>()),
  ]);
  const reversed = new Set(reversals.map((row) => row.reversal_of));
  // The landlord is paid the bill less the rent tax held back from it, as rent_tax_held says in the database (#330).
  const held = new Map(rentTaxes.filter((row) => !reversed.has(row.tax_entry_id)).map((row) => [row.entry_id, toCents(row.tax)]));
  const left = (bill: BillRow) => toCents(bill.credit) - (held.get(bill.entry_id) ?? BigInt(0));
  return bills
    .filter((bill) => !reversed.has(bill.entry_id) && left(bill) <= (owedTo.get(bill.partner_id) ?? BigInt(0)))
    .map((bill) => ({ kind: "bill", id: bill.entry_id, label: bill.journal_entries.description || bill.journal_entries.entry_no,
      date: bill.journal_entries.entry_date, amountOpen: fromCents(left(bill)) }));
}

export async function getMatchTargets(context: CompanyContext, language: "sq" | "en" = "sq"): Promise<MatchTargets> {
  const { db, company } = context;
  const [invoices, partners, bills, accounts] = await Promise.all([
    readRows<InvoiceRow>((from, to) => db.from("invoice_open_amounts")
      .select("invoice_id,kind,partner_id,number,issue_date,amount_open::text").eq("company_id", company.id).gt("amount_open", 0)
      .order("issue_date").order("invoice_id").range(from, to).overrideTypes<InvoiceRow[], { merge: false }>()),
    readRows<{ id: string; name: string }>((from, to) => db.from("partners").select("id,name")
      .eq("company_id", company.id).order("id").range(from, to)),
    openBills(context),
    getMatchAccounts(context, language).then((list) => withOwed(context, list)),
  ]);
  const names = new Map(partners.map((partner) => [partner.id, partner.name]));
  return {
    open: [...invoices.map((row): OpenTarget => ({
      kind: row.kind, id: row.invoice_id, label: [row.number, names.get(row.partner_id)].filter(Boolean).join(" · "),
      date: row.issue_date, amountOpen: fromCents(toCents(row.amount_open)),
    })), ...bills],
    accounts,
  };
}
