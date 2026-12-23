import { cache } from "react";
import { fromCents, sumCents, toCents } from "../../lib/money";
import { readRows } from "../../lib/supabase/read";
import type { CompanyContext } from "../tenancy/queries";
import type { AccountingPeriod } from "../periods/calendar";
import type { PeriodContext } from "../periods/queries";
import type { AccountBalance, AccountType, AmountLine } from "./figures";
import { RENT_ACCOUNT, rentRateOn, type TaxRateRow } from "./rent-schema";
import { linkReversals, type Reversal } from "./storno";

const zero = BigInt(0);
type BalanceRow = { account_id: string; period_id: string; debit: string; credit: string };

type ClosingLine = { account_id: string; debit: string; credit: string; accounts: { type: AccountType }; journal_entries: { period_id: string } };

/**
 * What the years' closing entries moved, per line, debit − credit. They are in account_balances like every
 * entry, but they aren't activity of December: the income figures leave them out, as the annual statements do.
 * close_year posts on 31 December only, so without a December there is nothing to read.
 */
export async function getClosingLines({ db, company }: CompanyContext, periods: AccountingPeriod[]) {
  const decembers = periods.filter(({ month }) => month === 12).map(({ id }) => id);
  if (!decembers.length) return [];
  const lines = await readRows<ClosingLine>((from, to) => db.from("journal_lines")
    .select("account_id,debit::text,credit::text,accounts!inner(type),journal_entries!inner(period_id)")
    .eq("company_id", company.id).eq("journal_entries.source", "closing").in("journal_entries.period_id", decembers)
    .order("id").range(from, to).overrideTypes<ClosingLine[], { merge: false }>());
  return lines.map((line) => ({
    accountId: line.account_id, type: line.accounts.type, periodId: line.journal_entries.period_id,
    amount: toCents(line.debit) - toCents(line.credit),
  }));
}

export async function getChart(context: PeriodContext) {
  const { db, company, period, periods } = context;
  const [accounts, movements, closingLines] = await Promise.all([
    readRows<{ id: string; code: string; name_sq: string; name_en: string | null; type: AccountType }>((from, to) =>
      db.from("accounts").select("id,code,name_sq,name_en,type").eq("company_id", company.id).order("code").range(from, to)),
    readRows<BalanceRow>((from, to) => db.from("account_balances")
      .select("account_id,period_id,debit::text,credit::text,periods!inner(year,month)")
      .eq("company_id", company.id)
      .or(`year.lt.${period.year},and(year.eq.${period.year},month.lte.${period.month})`, { referencedTable: "periods" })
      .order("account_id").order("period_id").range(from, to)),
    getClosingLines(context, [period]),
  ]);
  const closed = new Map(closingLines.map((line) => [line.accountId, line.amount]));
  const periodIds = new Set(periods.filter((row) => row.year < period.year || (row.year === period.year && row.month <= period.month)).map((row) => row.id));
  const totals = new Map<string, Pick<AccountBalance, "opening" | "debit" | "credit">>();
  for (const line of movements) {
    if (!periodIds.has(line.period_id)) continue;
    const total = totals.get(line.account_id) ?? { opening: zero, debit: zero, credit: zero };
    const debit = toCents(line.debit);
    const credit = toCents(line.credit);
    if (line.period_id === period.id) {
      total.debit += debit;
      total.credit += credit;
    } else {
      total.opening += debit - credit;
    }
    totals.set(line.account_id, total);
  }
  return {
    hasMovements: totals.size > 0,
    balances: accounts.map((account): AccountBalance & { id: string } => {
      const { opening, debit, credit } = totals.get(account.id) ?? { opening: zero, debit: zero, credit: zero };
      return {
        id: account.id, code: account.code, type: account.type,
        nameSq: account.name_sq, nameEn: account.name_en ?? account.name_sq,
        opening, debit, credit, closing: opening + debit - credit, closed: closed.get(account.id) ?? zero,
      };
    }),
  };
}

export type Chart = Awaited<ReturnType<typeof getChart>>;
export type PostingPurpose = "receivables" | "payables" | "vat_output" | "vat_input" | "bank" | "cash" | "retained_earnings" | "current_year_result";

export const getPostingAccounts = cache(async ({ db, company }: CompanyContext) => {
  const { data, error } = await db.from("posting_accounts").select("purpose,account_id").eq("company_id", company.id);
  if (error) throw error;
  return new Map<PostingPurpose, string>(data.map(({ purpose, account_id }) => [purpose, account_id]));
});

type EntryRow = { id: string; entry_no: string; entry_date: string; description: string };
type JournalRow = EntryRow & { source: string; reversal_of: string | null };
type LineRow = { entry_id: string; line_no: number; debit: string; credit: string; account: { code: string; name_sq: string; name_en: string | null } };

export async function getJournal({ db, company, period }: Pick<PeriodContext, "db" | "company" | "period">) {
  const [entries, lines, reversals] = await Promise.all([
    readRows<JournalRow>((from, to) => db.from("journal_entries")
      .select("id,entry_no,entry_date,description,source,reversal_of").eq("company_id", company.id).eq("period_id", period.id)
      .order("entry_date").order("seq").range(from, to)),
    readRows<LineRow>((from, to) => db.from("journal_lines")
      .select("entry_id,line_no,debit::text,credit::text,account:accounts!inner(code,name_sq,name_en),journal_entries!inner(period_id)")
      .eq("company_id", company.id).eq("journal_entries.period_id", period.id)
      .order("entry_id").order("line_no").range(from, to).overrideTypes<LineRow[], { merge: false }>()),
    // Every reversal of the company, in any month: an entry and its Storno can be in different months.
    readRows<Reversal>((from, to) => db.from("journal_entries")
      .select("id,entry_no,reversal_of").eq("company_id", company.id).eq("source", "reversal")
      .order("seq").range(from, to).overrideTypes<Reversal[], { merge: false }>()),
  ]);
  const wanted = new Set(entries.flatMap((entry) => (entry.reversal_of ? [entry.reversal_of] : [])));
  const originals = wanted.size
    ? await readRows<{ id: string; entry_no: string }>((from, to) => db.from("journal_entries")
      .select("id,entry_no").eq("company_id", company.id).in("id", [...wanted]).order("seq").range(from, to))
    : [];
  const byEntry = new Map<string, { lineNo: number; account: LineRow["account"]; debit: bigint; credit: bigint }[]>();
  for (const line of lines) {
    const list = byEntry.get(line.entry_id) ?? [];
    list.push({ lineNo: line.line_no, account: line.account, debit: toCents(line.debit), credit: toCents(line.credit) });
    byEntry.set(line.entry_id, list);
  }
  return linkReversals(entries, reversals, originals).map((entry) => {
    const entryLines = byEntry.get(entry.id);
    if (!entryLines || entryLines.length < 2) throw new Error("Incomplete journal entry");
    return {
      ...entry, lines: entryLines,
      totalDebit: sumCents(entryLines.map((line) => line.debit)),
      totalCredit: sumCents(entryLines.map((line) => line.credit)),
    };
  });
}

type Category = { account_id: string; label_sq: string; label_en: string | null };

export async function getExpenseCategories({ db, company }: PeriodContext, chart: Chart, lines: AmountLine[]) {
  const categories = await readRows<Category>((from, to) => db.from("categories")
    .select("account_id,label_sq,label_en").eq("company_id", company.id).eq("direction", "in").eq("is_active", true)
    .order("id").range(from, to));
  const labels = new Map<string, Category | null>();
  for (const category of categories) {
    const code = chart.balances.find((account) => account.id === category.account_id)?.code;
    if (code) labels.set(code, labels.has(code) ? null : category);
  }
  // Multiple categories can point to one account. In that case the ledger's
  // account balance is the most specific amount available.
  return lines.map((line) => ({ line, category: labels.get(line.accountCode) }));
}

export function getAiActivity({ db, company, period }: PeriodContext) {
  return readRows<Pick<EntryRow, "id" | "entry_no" | "entry_date" | "description">>((from, to) => db.from("journal_entries")
    .select("id,entry_no,entry_date,description").eq("company_id", company.id).eq("period_id", period.id).eq("source", "ai")
    .order("entry_date", { ascending: false }).order("seq", { ascending: false }).range(from, to));
}

type FormCategoryRow = { id: string; direction: "in" | "out"; label_sq: string; label_en: string | null; default_vat_code_id: string | null; account_id?: string };
type FormPeriodRow = { year: number; month: number; status: "open" | "sealed" };

/** Today in Kosovo, "2026-11-26": the date the forms and "Paguaj" use. */
export const kosovoToday = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Belgrade", dateStyle: "short" }).format(new Date());

const monthKey = ({ year, month }: { year: number; month: number }) => `${year}-${String(month).padStart(2, "0")}`;

/**
 * What the owner's plain form needs (#118): the company's active categories, the VAT codes with
 * their ids, the partners, and which months are open or sealed. `directions` limits the
 * categories: Shpenzimet asks "in" only (purchases and expenses), Para në dorë both.
 */
export async function getPlainFormData(
  { db, company }: CompanyContext,
  directions: ("in" | "out")[],
  today = kosovoToday(),
) {
  const [categories, codes, rates, partners, periods, rentAccounts, rentRates] = await Promise.all([
    readRows<FormCategoryRow>((from, to) => db.from("categories")
      .select("id,direction,label_sq,label_en,default_vat_code_id,account_id").eq("company_id", company.id).eq("is_active", true)
      .in("direction", directions).order("label_sq").order("id").range(from, to)),
    readRows<{ id: string; code: string; vat_rate_code: string | null }>((from, to) => db.from("vat_codes").select("id,code,vat_rate_code").order("code").range(from, to)),
    // Rates are configuration (AGENTS.md rule 6): the form shows an unpaid bill's net and VAT with the rate valid today.
    readRows<{ code: string; rate: number | string; valid_from: string; valid_to: string | null }>((from, to) => db.from("vat_rates")
      .select("code,rate,valid_from,valid_to").order("code").order("valid_from").range(from, to)),
    // The kind, so a sale not paid yet (B95) lists customers only.
    readRows<{ id: string; name: string; kind: string }>((from, to) => db.from("partners")
      .select("id,name,kind").eq("company_id", company.id).order("name").order("id").range(from, to)),
    readRows<FormPeriodRow>((from, to) => db.from("periods")
      .select("year,month,status").eq("company_id", company.id).order("year").order("month").range(from, to)),
    // Rent (#392): the form asks whether the tax is held back, and shows it with the rate valid today.
    readRows<{ id: string }>((from, to) => db.from("accounts")
      .select("id").eq("company_id", company.id).eq("code", RENT_ACCOUNT).order("id").range(from, to)),
    readRows<TaxRateRow>((from, to) => db.from("tax_rates")
      .select("rate::text,valid_from,valid_to").eq("kind", "rent_withheld").order("valid_from").range(from, to) as unknown as PromiseLike<{ data: TaxRateRow[] | null; error: unknown }>),
  ]);
  const rentRate = rentRateOn(rentRates, today);
  return {
    companyId: company.id,
    categories: categories.map((c) => ({
      id: c.id, direction: c.direction, labelSq: c.label_sq, labelEn: c.label_en, defaultVatCodeId: c.default_vat_code_id,
    })),
    vatCodes: codes.map(({ id, code, vat_rate_code }) => {
      const valid = rates.filter((r) => r.code === vat_rate_code && r.valid_from <= today && (r.valid_to === null || r.valid_to >= today)).at(-1);
      return { id, code, rate: valid ? String(valid.rate) : null };
    }),
    partners,
    vatRegistered: company.vat_registered,
    rent: rentRate === null ? null : {
      rate: fromCents(rentRate),
      categoryIds: categories.filter((c) => c.direction === "in" && rentAccounts.some((a) => a.id === c.account_id)).map((c) => c.id),
    },
    posting: postingContext(periods, today),
  };
}

/** Which months a date may be posted in, for a DateField: today, the open months and the sealed ones. */
export function postingContext(periods: FormPeriodRow[], today = kosovoToday()) {
  return {
    today,
    openMonths: periods.filter((p) => p.status === "open").map(monthKey),
    // The form's message names only the month; who sealed it is not shown.
    sealedMonths: periods.filter((p) => p.status === "sealed").map((p) => ({ month: monthKey(p), sealedBy: "" })),
  };
}

type OpenBillRow = { invoice_id: string; partner_id: string; number: string; issue_date: string; due_date: string | null; amount_open: string };
/** amountOpen is a decimal string ("54.00"): the list goes to a client component, and a bigint can't cross. */
export type OpenBill = { id: string; partnerName: string; number: string; issueDate: string; dueDate: string | null; amountOpen: string };

/**
 * The company's supplier bills that are not fully paid (#157, part C), oldest first, from invoice_open_amounts (#155).
 * Returns null while that view is not on the database yet: the form then hides "Ende s'e kam paguar".
 */
export async function getOpenBills({ db, company }: CompanyContext): Promise<OpenBill[] | null> {
  const { data, error } = await db.from("invoice_open_amounts")
    .select("invoice_id,partner_id,number,issue_date,due_date,amount_open::text")
    .eq("company_id", company.id).eq("kind", "purchase").gt("amount_open", 0)
    .order("issue_date").order("invoice_id").limit(200).overrideTypes<OpenBillRow[], { merge: false }>();
  // PGRST205 / 42P01: the view doesn't exist yet. Any other error is a real failure.
  if (error) {
    if (error.code === "PGRST205" || error.code === "42P01") return null;
    throw error;
  }
  const ids = [...new Set(data.map((row) => row.partner_id))];
  const names = new Map<string, string>();
  if (ids.length) {
    const partners = await db.from("partners").select("id,name").eq("company_id", company.id).in("id", ids);
    if (partners.error) throw partners.error;
    for (const p of partners.data) names.set(p.id, p.name);
  }
  return data.map((row) => ({
    id: row.invoice_id, partnerName: names.get(row.partner_id) ?? "", number: row.number,
    issueDate: row.issue_date, dueDate: row.due_date, amountOpen: fromCents(toCents(row.amount_open)),
  }));
}

type UnbilledRow = { partner_id: string | null; amount: string };
/** amount is a decimal string, as in OpenBill. partnerId null is what is owed with no supplier on the line ("Pa furnitor"). */
export type UnbilledPayable = { partnerId: string | null; partnerName: string | null; amount: string };

/**
 * What each supplier is owed on the payables account that no open purchase invoice covers (#214): bills approved
 * with "Po", which have no invoice to pay. The same amounts pay_supplier_balance allows, from supplier_unbilled_balances.
 * Largest first, "Pa furnitor" last. Returns null while the function is not on the database yet.
 */
export async function getUnbilledPayables({ db, company }: CompanyContext): Promise<UnbilledPayable[] | null> {
  const { data, error } = await db.rpc("supplier_unbilled_balances", { p_company_id: company.id })
    .select("partner_id,amount::text");
  // PGRST202 / 42883: the function doesn't exist yet. Any other error is a real failure.
  if (error) {
    if (error.code === "PGRST202" || error.code === "42883") return null;
    throw error;
  }
  const rows = (data ?? []) as UnbilledRow[];
  const ids = rows.flatMap((row) => (row.partner_id ? [row.partner_id] : []));
  const names = new Map<string, string>();
  if (ids.length) {
    const partners = await db.from("partners").select("id,name").eq("company_id", company.id).in("id", ids);
    if (partners.error) throw partners.error;
    for (const p of partners.data) names.set(p.id, p.name);
  }
  return rows
    .map((row) => ({ partnerId: row.partner_id, partnerName: row.partner_id ? names.get(row.partner_id) ?? "" : null, cents: toCents(row.amount) }))
    .sort((a, b) => (a.partnerId === null) !== (b.partnerId === null) ? (a.partnerId === null ? 1 : -1)
      : a.cents === b.cents ? (a.partnerName ?? "").localeCompare(b.partnerName ?? "") : a.cents > b.cents ? -1 : 1)
    .map(({ partnerId, partnerName, cents }) => ({ partnerId, partnerName, amount: fromCents(cents) }));
}
