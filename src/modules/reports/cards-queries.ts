// The reads behind the three cards of Përmbledhja and the lists of Shitjet and Shpenzimet (#219): what is owed and
// owing today. The totals are the balances of the ledger accounts, from account_balances; open_partner_balances and
// invoice_open_amounts say who they belong to. Everything is read as the signed-in user, so RLS decides.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { toCents } from "../../lib/money";
import { readRows } from "../../lib/supabase/read";
import { getBookCash } from "../bank/queries";
import { todayInKosovo } from "../invoices/payment";
import { getVatDue } from "../invoices/queries";
import type { AmountLine } from "../ledger/figures";
import { getChart, getPostingAccounts, type Chart } from "../ledger/queries";
import { getRentRows, withheldTotal } from "../ledger/rent-queries";
import { periodEnd, periodKey, periodStart, type AccountingPeriod } from "../periods/calendar";
import { monthlyDeadline } from "../periods/filing-deadlines";
import type { PeriodContext } from "../periods/queries";
import { quarterDays } from "../quarter/calc";
import { getQuarterReturns } from "../quarter/queries";
import type { CompanyContext } from "../tenancy/queries";
import {
  accountItem, monthItems, partnerItems, sumItems, vatItems,
  type InvoiceRow, type Month, type OpenItem, type PartnerRow, type PayrollKind,
} from "./open-items";

const ZERO = BigInt(0);
/** Foreign customers and other receivables, next to the posting account (2410). */
const RECEIVABLE_CODES = ["2420", "2430"];
/** Advances from customers are settled with goods or an invoice, not paid back; they are not in the list. */
const ADVANCES = "4510";
const FOREIGN_SUPPLIERS = "4020";
const PAYROLL_CODES: Record<string, PayrollKind> = { "4110": "wages", "4210": "wage_tax", "4310": "pension", "4220": "rent_tax", "4410": "income_tax" };

type InvoiceDbRow = { invoice_id: string; partner_id: string; kind: string; number: string; due_date: string | null; amount_open: string };
type PartnerDbRow = { side: "receivable" | "payable"; account_id: string; partner_id: string | null; opening: string; balance: string; invoiced: string };
type RunRow = { entry_id: string; employee_pension_total: string; wage_tax_total: string; net_total: string; employer_pension_total: string; periods: Month };

const PARTNER_COLUMNS = "side,account_id,partner_id,opening::text,balance::text,invoiced::text";
const RUN_COLUMNS = "entry_id,employee_pension_total::text,wage_tax_total::text,net_total::text,employer_pension_total::text,periods!inner(year,month)";

const readPartnerRows = ({ db, company }: CompanyContext) =>
  readRows<PartnerDbRow>((from, to) => db.rpc("open_partner_balances", { p_company_id: company.id }).select(PARTNER_COLUMNS)
    .order("account_id").order("partner_id").range(from, to) as unknown as PromiseLike<{ data: PartnerDbRow[] | null; error: unknown }>);

const toPartnerRow = (row: PartnerDbRow, nameOf: (id: string) => string): PartnerRow => ({
  accountId: row.account_id, partnerId: row.partner_id, name: row.partner_id && nameOf(row.partner_id),
  opening: toCents(row.opening), balance: toCents(row.balance), invoiced: toCents(row.invoiced),
});

/** The company's partners by id. An amount of a partner that isn't there is a fault, never a nameless row. */
async function getPartnerNames({ db, company }: CompanyContext) {
  const partners = await readRows<{ id: string; name: string }>((from, to) => db.from("partners")
    .select("id,name").eq("company_id", company.id).order("id").range(from, to));
  const names = new Map(partners.map((row) => [row.id, row.name]));
  return (id: string) => {
    const name = names.get(id);
    if (name === undefined) throw new Error("Open amount without a partner");
    return name;
  };
}

/**
 * What is in the books with no invoice behind it: an approved bill, a debt from before Kontix. The CEO's Faturat
 * shows it under the invoices, so nothing he owes is missing from the page.
 */
export async function getUninvoiced(context: CompanyContext, side: PartnerDbRow["side"]): Promise<OpenItem[]> {
  const [rows, nameOf] = await Promise.all([readPartnerRows(context), getPartnerNames(context)]);
  return rows.filter((row) => row.side === side).flatMap((row) => {
    const partner = toPartnerRow(row, nameOf);
    const rest = partner.balance - partner.invoiced;
    return rest > ZERO ? partnerItems([], [partner], undefined, rest) : [];
  });
}

/** The months with a posted payroll that still stands, newest first: where the payroll accounts' balances come from. */
async function getPayrollMonths({ db, company }: PeriodContext) {
  const { data, error } = await db.from("payroll_runs").select(RUN_COLUMNS).eq("company_id", company.id)
    .order("created_at", { ascending: false }).limit(12).overrideTypes<RunRow[], { merge: false }>();
  if (error) throw error;
  if (!data.length) return [];
  const { data: reversed, error: failed } = await db.from("journal_entries").select("reversal_of")
    .eq("company_id", company.id).in("reversal_of", data.map((run) => run.entry_id));
  if (failed) throw failed;
  const cancelled = new Set(reversed.map((row) => row.reversal_of));
  return data.filter((run) => !cancelled.has(run.entry_id))
    .sort((a, b) => periodKey(b.periods).localeCompare(periodKey(a.periods)))
    .map((run) => {
      // Wage tax (WM) and pension (CM) are due on the 15th of the next month, as payroll_preview says; the net pay with the month.
      const taxes = monthlyDeadline(run.periods, "payroll");
      return {
        month: run.periods,
        wages: { amount: toCents(run.net_total), dueDate: periodEnd(run.periods) },
        wage_tax: { amount: toCents(run.wage_tax_total), dueDate: taxes },
        pension: { amount: toCents(run.employee_pension_total) + toCents(run.employer_pension_total), dueDate: taxes },
      };
    });
}

/** The months with tax held back from rent (#392), newest first. */
async function getRentMonths(context: PeriodContext) {
  const months = [...context.periods].sort((a, b) => periodKey(b).localeCompare(periodKey(a)));
  if (!months.length) return [];
  const rows = await getRentRows(context, periodStart(months[months.length - 1]), periodEnd(months[0]));
  return months.map((month) => ({
    month: { year: month.year, month: month.month }, dueDate: monthlyDeadline(month, "rent"),
    amount: withheldTotal(rows.filter((row) => row.periodId === month.id)),
  })).filter(({ amount }) => amount > ZERO);
}

/** The declared quarters of a small business (#392), newest first, each by its last month. */
async function getTaxQuarters(context: PeriodContext) {
  const returns = await getQuarterReturns(context);
  return returns.reverse().map(({ year, quarter, tax, pension }) => {
    const month = { year, month: quarter * 3 };
    return { month, amount: tax + pension, dueDate: quarterDays(month).dueDate };
  });
}

/** The last months whose VAT can still be unpaid, newest first, each with the amount every screen shows. */
async function getVatMonths(context: PeriodContext, today: string) {
  const months = context.periods.filter((row) => periodKey(row) <= today.slice(0, 7))
    .sort((a, b) => periodKey(b).localeCompare(periodKey(a))).slice(0, 4);
  const found = await Promise.all(months.map(async (period) => {
    const vat = await getVatDue({ ...context, period });
    return vat && { ...vat, month: { year: period.year, month: period.month } };
  }));
  return found.filter((row) => row !== null);
}

/**
 * Who owes the company and whom it owes, today: every posted entry, whichever month the page shows.
 * `chart` is the chosen month's; its balances of the same accounts come back too, as Raportet shows them.
 */
export async function getOpenAmounts(context: PeriodContext, chart: Chart, lang: "sq" | "en") {
  const { db, company, period, periods } = context;
  const today = todayInKosovo();
  const latest = periods.reduce<AccountingPeriod>((last, row) => (periodKey(row) > periodKey(last) ? row : last), period);
  const [now, posting, invoices, balances, nameOf] = await Promise.all([
    latest.id === period.id ? chart : getChart({ ...context, period: latest }),
    getPostingAccounts(context),
    readRows<InvoiceDbRow>((from, to) => db.from("invoice_open_amounts")
      .select("invoice_id,partner_id,kind,number,due_date,amount_open::text").eq("company_id", company.id).gt("amount_open", 0)
      .order("invoice_id").range(from, to).overrideTypes<InvoiceDbRow[], { merge: false }>()),
    readPartnerRows(context), getPartnerNames(context),
  ]);
  const [ar, ap, vatOut, vatIn] = (["receivables", "payables", "vat_output", "vat_input"] as const).map((purpose) => posting.get(purpose));
  const openInvoices = (kind: string): InvoiceRow[] => invoices.filter((row) => row.kind === kind).map((row) => ({
    id: row.invoice_id, partnerId: row.partner_id, name: nameOf(row.partner_id), number: row.number,
    dueDate: row.due_date, amount: toCents(row.amount_open),
  }));
  const partnerRows = (side: PartnerDbRow["side"]) => balances.filter((row) => row.side === side).map((row) => {
    const partner = toPartnerRow(row, nameOf);
    // "Të arkëtueshme të tjera" (2430), such as the price of a sold machine, is named by its account.
    const account = row.partner_id === null && row.account_id !== ar && row.account_id !== ap && now.balances.find(({ id }) => id === row.account_id);
    return account ? { ...partner, name: lang === "sq" ? account.nameSq : account.nameEn } : partner;
  });

  // One rule for today and for the chosen month, so the two can't differ in which accounts they count.
  type Balance = Chart["balances"][number];
  const isReceivable = (row: Balance) => row.id === ar || (row.type === "asset" && RECEIVABLE_CODES.includes(row.code));
  const isSupplier = (row: Balance) => row.id === ap || row.code === FOREIGN_SUPPLIERS;
  const isPayable = (row: Balance) => row.type === "liability" && row.id !== vatOut && row.code !== ADVANCES;
  const lines = (source: Chart, wanted: (row: Balance) => boolean, sign: 1 | -1): AmountLine[] => source.balances
    .filter((row) => wanted(row) && row.closing !== ZERO)
    .map((row) => ({ accountCode: row.code, nameSq: row.nameSq, nameEn: row.nameEn, amount: row.closing * BigInt(sign) }));

  const receivableAccounts = lines(now, isReceivable, 1);
  const payableAccounts = lines(now, isPayable, -1);
  const receivables = partnerItems(openInvoices("sales"), partnerRows("receivable"), ar, sumItems(receivableAccounts));

  const suppliers = partnerItems(openInvoices("purchase"), partnerRows("payable"), ap, sumItems(lines(now, isSupplier, -1)),
    now.balances.find((row) => row.code === FOREIGN_SUPPLIERS)?.id);
  const others = lines(now, (row) => isPayable(row) && !isSupplier(row), -1);
  const vatBalance = -sumItems(now.balances.filter((row) => row.id === vatOut || row.id === vatIn).map((row) => ({ amount: row.closing })));
  const owes = (wanted: (kind: PayrollKind) => boolean) => others.some((row) => row.accountCode in PAYROLL_CODES && wanted(PAYROLL_CODES[row.accountCode]));
  const [payroll, rentMonths, taxQuarters, vatMonths] = await Promise.all([
    owes((kind) => kind !== "rent_tax" && kind !== "income_tax") ? getPayrollMonths(context) : [],
    owes((kind) => kind === "rent_tax") ? getRentMonths(context) : [],
    owes((kind) => kind === "income_tax") ? getTaxQuarters(context) : [],
    company.vat_registered ? getVatMonths(context, today) : [],
  ]);
  const vat = vatItems(vatBalance, vatMonths);
  const payables: OpenItem[] = [
    ...suppliers,
    ...others.flatMap((row) => {
      const kind = PAYROLL_CODES[row.accountCode];
      if (!kind || row.amount < ZERO) return [accountItem(row.accountCode, lang === "sq" ? row.nameSq : row.nameEn, row.amount)];
      if (kind === "rent_tax") return monthItems(kind, row.amount, rentMonths);
      if (kind === "income_tax") return monthItems(kind, row.amount, taxQuarters);
      return monthItems(kind, row.amount, payroll.map((run) => ({ month: run.month, ...run[kind] })));
    }),
    ...vat,
  ];
  return {
    today, receivables, payables, receivableAccounts, payableAccounts,
    receivableTotal: sumItems(receivables), payableTotal: sumItems(payables), vatToPay: sumItems(vat),
    monthEnd: { receivables: sumItems(lines(chart, isReceivable, 1)), payables: sumItems(lines(chart, isPayable, -1)) },
    cash: await getBookCash(context, now, true),
  };
}

export type OpenAmounts = Awaited<ReturnType<typeof getOpenAmounts>>;
