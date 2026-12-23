// The months before the company started. create_company opens every month of the year, but nobody declares or
// works on the ones before the company's first real month (firm_workload has the same rule).
// Relative imports, so vitest can load this file (it has no "@/" alias).
import type { CompanyContext } from "../tenancy/queries";
import { firstRealMonth, periodKey, type AccountingPeriod } from "./calendar";

export async function getFirstRealMonth(db: CompanyContext["db"], companyId: string) {
  const [added, first] = await Promise.all([
    db.from("companies").select("created_at").eq("id", companyId).single(),
    db.from("journal_entries").select("entry_date").eq("company_id", companyId).neq("source", "opening")
      .order("entry_date").limit(1).maybeSingle(),
  ]);
  if (added.error) throw added.error;
  if (first.error) throw first.error;
  return firstRealMonth(added.data.created_at, first.data?.entry_date ?? null);
}

/** The open months before `start` and before `period`, oldest first: the order in which they are sealed. */
export function openMonthsBefore(periods: AccountingPeriod[], period: AccountingPeriod, start: string) {
  return periods.filter((p) => p.status === "open" && periodKey(p) < start && periodKey(p) < periodKey(period))
    .sort((a, b) => periodKey(a).localeCompare(periodKey(b)));
}
