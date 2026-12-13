// The payroll reads (#215). Every read runs as the signed-in user: RLS returns only the user's companies, and
// payroll_preview refuses a period of another company.
// Relative imports, so the tests can load this file (vitest has no "@/" alias).
import type { createClient } from "../../lib/supabase/server";
import type { PayrollRateRow } from "./calc";

type Db = Awaited<ReturnType<typeof createClient>>;

export type Employee = { id: string; name: string; gross: string; startDate: string; endDate: string | null };

export type PayrollPerson = {
  employeeId: string; name: string; gross: string; employeePension: string; wageTax: string; net: string;
  employerPension: string; belowMinimum: boolean;
};
export type PayrollPayment = { kind: "wm" | "cm" | "net"; amount: string; due: string | null };
export type PayrollMonth = {
  periodId: string; year: number; month: number; status: "open" | "sealed";
  runId: string | null; entryId: string | null; minimumWage: string | null;
  people: PayrollPerson[];
  totals: { gross: string; employeePension: string; wageTax: string; net: string; employerPension: string };
  payments: PayrollPayment[];
};

export async function listEmployees(db: Db, companyId: string): Promise<Employee[]> {
  const { data, error } = await db.from("employees").select("id, name, gross::text, start_date, end_date")
    .eq("company_id", companyId).order("name").order("id");
  if (error) throw new Error(`employees failed (${error.code ?? "unknown"})`);
  return (data as unknown as { id: string; name: string; gross: string; start_date: string; end_date: string | null }[])
    .map((e) => ({ id: e.id, name: e.name, gross: e.gross, startDate: e.start_date, endDate: e.end_date }));
}

export async function getPayrollRates(db: Db): Promise<PayrollRateRow[]> {
  const { data, error } = await db.from("payroll_rates")
    .select("kind, valid_from, valid_to, from_amount::text, rate::text, amount::text").order("valid_from");
  if (error) throw new Error(`payroll_rates failed (${error.code ?? "unknown"})`);
  return data as unknown as PayrollRateRow[];
}

/** The accounts post_payroll uses, with their names in the company's chart, for "Në libra". */
export const PAYROLL_ACCOUNTS = ["6100", "6110", "4110", "4210", "4310"] as const;
export type PayrollAccount = { code: string; nameSq: string; nameEn: string };

export async function getPayrollAccounts(db: Db, companyId: string): Promise<PayrollAccount[]> {
  const { data, error } = await db.from("accounts").select("code, name_sq, name_en")
    .eq("company_id", companyId).in("code", [...PAYROLL_ACCOUNTS]);
  if (error) throw new Error(`accounts failed (${error.code ?? "unknown"})`);
  return (data as { code: string; name_sq: string; name_en: string | null }[])
    .map((a) => ({ code: a.code, nameSq: a.name_sq, nameEn: a.name_en ?? a.name_sq }));
}

type RawPerson = {
  employee_id: string; name: string; gross: string; employee_pension: string; wage_tax: string; net: string;
  employer_pension: string; below_minimum: boolean;
};
type RawMonth = {
  period_id: string; year: number; month: number; status: "open" | "sealed"; run_id: string | null; entry_id: string | null;
  minimum_wage: string | null; employees: RawPerson[];
  totals: { gross: string; employee_pension: string; wage_tax: string; net: string; employer_pension: string };
  payments: PayrollPayment[];
};

/** The month's payroll: what was posted, or what would be posted now. Null if the period isn't the user's. */
export async function getPayrollMonth(db: Db, periodId: string): Promise<PayrollMonth | null> {
  const { data, error } = await db.rpc("payroll_preview", { p_period_id: periodId });
  if (error) {
    if (/\bKX006\b/.test(error.message ?? "")) return null;
    throw new Error(`payroll_preview failed (${error.code ?? "unknown"})`);
  }
  const m = data as RawMonth;
  return {
    periodId: m.period_id, year: m.year, month: m.month, status: m.status, runId: m.run_id, entryId: m.entry_id,
    minimumWage: m.minimum_wage,
    people: m.employees.map((p) => ({
      employeeId: p.employee_id, name: p.name, gross: p.gross, employeePension: p.employee_pension, wageTax: p.wage_tax,
      net: p.net, employerPension: p.employer_pension, belowMinimum: p.below_minimum,
    })),
    totals: {
      gross: m.totals.gross, employeePension: m.totals.employee_pension, wageTax: m.totals.wage_tax, net: m.totals.net,
      employerPension: m.totals.employer_pension,
    },
    payments: m.payments,
  };
}
