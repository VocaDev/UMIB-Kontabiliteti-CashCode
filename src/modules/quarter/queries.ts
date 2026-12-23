// The reads of the quarter (#392), as the signed-in user: RLS decides.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { toCents } from "../../lib/money";
import { readRows } from "../../lib/supabase/read";
import type { PeriodContext } from "../periods/queries";
import type { CompanyContext } from "../tenancy/queries";
import { quarterDays, type Income, type IncomeSource, type LegalForm, type SmallRates } from "./calc";

type Db = Pick<CompanyContext, "db" | "company">;
const ZERO = BigInt(0);
// numeric(6,3) as text, "9.000": the third decimal of a percent isn't used.
const percent = (value: string) => toCents(value.replace(/(\.\d\d)0+$/, "$1"));

export type TaxStatus = { legalForm: LegalForm; small: boolean };
export async function getTaxStatus({ db, company }: Db): Promise<TaxStatus> {
  const { data, error } = await db.from("companies").select("legal_form,tax_regime").eq("id", company.id)
    .single<{ legal_form: LegalForm; tax_regime: "real" | "small" }>();
  if (error) throw error;
  return { legalForm: data.legal_form, small: data.tax_regime === "small" };
}

type ReturnRow = {
  year: number; quarter: number; legal_form: LegalForm; received: string; trade: string; services: string; rent: string; tax: string;
  pension: string; entry_id: string | null;
};
export type QuarterReturn = {
  year: number; quarter: number; legalForm: LegalForm; received: bigint; trade: bigint; services: bigint; rent: bigint; tax: bigint;
  pension: bigint; entryId: string | null;
};
/** The returns that count: the last one of each quarter that isn't reversed. */
export async function getQuarterReturns({ db, company }: Db): Promise<QuarterReturn[]> {
  const rows = await readRows<ReturnRow>((from, to) => db.rpc("standing_quarter_returns", { p_company_id: company.id })
    .select("year,quarter,legal_form,received::text,trade::text,services::text,rent::text,tax::text,pension::text,entry_id")
    .order("year").order("quarter").range(from, to) as unknown as PromiseLike<{ data: ReturnRow[] | null; error: unknown }>);
  return rows.map((r) => ({
    year: r.year, quarter: r.quarter, legalForm: r.legal_form, received: toCents(r.received), trade: toCents(r.trade),
    services: toCents(r.services), rent: toCents(r.rent), tax: toCents(r.tax), pension: toCents(r.pension), entryId: r.entry_id,
  }));
}

async function getIncome({ db, company }: Db, from: string, to: string): Promise<Income> {
  const { data, error } = await db.rpc("received_income", { p_company_id: company.id, p_from: from, p_to: to }).select("source,amount::text");
  if (error) throw error;
  const income: Income = { products: ZERO, services: ZERO, other: ZERO, debts: ZERO };
  for (const row of data as unknown as { source: IncomeSource; amount: string }[]) income[row.source] = toCents(row.amount);
  return income;
}
export const totalIncome = (income: Income) => income.products + income.services + income.other + income.debts;

type RateRow = Record<"trade_rate" | "service_rate" | "rent_rate" | "rent_deduction" | "minimum" | "company_limit" | "individual_limit" | "pension_minimum_rate", string>
  & { pension_divisor: number };
/** The rates valid on a day, with the minimum wage of that day. */
async function getRates({ db }: Pick<Db, "db">, on: string): Promise<{ rates: SmallRates; limits: Record<LegalForm, bigint> }> {
  const valid = `valid_to.is.null,valid_to.gte.${on}`;
  const [rates, wage] = await Promise.all([
    db.from("small_business_rates").select("trade_rate::text,service_rate::text,rent_rate::text,rent_deduction::text,minimum::text,company_limit::text,individual_limit::text,pension_minimum_rate::text,pension_divisor")
      .lte("valid_from", on).or(valid).order("valid_from", { ascending: false }).limit(1).single(),
    db.from("payroll_rates").select("amount::text").eq("kind", "minimum_wage").lte("valid_from", on).or(valid)
      .order("valid_from", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (rates.error || wage.error) throw rates.error ?? wage.error;
  const r = rates.data as unknown as RateRow;
  return {
    rates: {
      trade: percent(r.trade_rate), services: percent(r.service_rate), rent: percent(r.rent_rate), rentDeduction: percent(r.rent_deduction),
      minimum: toCents(r.minimum), pensionDivisor: BigInt(r.pension_divisor), pensionMinimum: percent(r.pension_minimum_rate),
      minimumWage: wage.data ? toCents((wage.data as unknown as { amount: string }).amount) : null,
    },
    limits: { company: toCents(r.company_limit), individual: toCents(r.individual_limit) },
  };
}

/** The quarter of the chosen month, for a small business. */
export async function getSmallQuarter(context: PeriodContext, legalForm: LegalForm) {
  const { year } = context.period;
  const days = quarterDays(context.period);
  const [income, yearIncome, { rates, limits }, returns] = await Promise.all([
    getIncome(context, days.first, days.last), getIncome(context, `${year}-01-01`, days.last), getRates(context, days.last), getQuarterReturns(context),
  ]);
  return {
    year, ...days, legalForm, income, rates, limit: limits[legalForm], yearIncome: totalIncome(yearIncome),
    declared: returns.find((row) => row.year === year && row.quarter === days.quarter) ?? null,
  };
}
export type SmallQuarter = Awaited<ReturnType<typeof getSmallQuarter>>;

export type SmallBookRow = {
  entry_date: string; document_no: string; partner_name: string | null; partner_nui: string | null; a: string; b?: string; c?: string;
};
/** The sales or the purchases of the quarter of the chosen month, for a business without VAT. */
export function getSmallBook({ db, company, period }: Pick<PeriodContext, "db" | "company" | "period">, book: "sales" | "purchases") {
  const { first, last } = quarterDays(period);
  // The API sorts a function's rows only by columns that are asked for, so entry_id is one of them.
  const columns = `entry_id,entry_date,document_no,partner_name,partner_nui,a::text${book === "sales" ? "" : ",b::text,c::text"}`;
  return readRows<SmallBookRow>((from, to) => db.rpc(book === "sales" ? "small_sales_book" : "small_purchase_book", {
    p_company_id: company.id, p_from: first, p_to: last,
  }).select(columns).order("entry_date").order("document_no").order("entry_id").range(from, to) as unknown as PromiseLike<{ data: SmallBookRow[] | null; error: unknown }>);
}
