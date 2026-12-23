// The rent of some days and the tax held back from it (#392), from rent_tax_rows, read as the signed-in user.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { toCents } from "../../lib/money";
import { readRows } from "../../lib/supabase/read";
import type { CompanyContext } from "../tenancy/queries";

type DbRow = {
  entry_id: string; period_id: string; entry_no: string; entry_date: string; description: string; partner_name: string | null;
  state: "withheld" | "exempt" | "open"; base: string; tax: string; mode: "owed" | "paid";
};
/** `tax` is what is held back, or what would be while the state isn't "withheld". */
export type RentRow = {
  entryId: string; periodId: string; entryNo: string; date: string; description: string; partnerName: string | null;
  state: DbRow["state"]; base: bigint; tax: bigint;
  /** "owed": the landlord is still owed the rent, so he gets that much less. "paid": he got it all, so the tax comes on top. */
  mode: DbRow["mode"];
};

export async function getRentRows({ db, company }: Pick<CompanyContext, "db" | "company">, from: string, to: string): Promise<RentRow[]> {
  const rows = await readRows<DbRow>((start, end) => db.rpc("rent_tax_rows", { p_company_id: company.id, p_from: from, p_to: to })
    .select("entry_id,period_id,entry_no,entry_date,description,partner_name,state,base::text,tax::text,mode")
    .order("entry_date").order("entry_no").range(start, end) as unknown as PromiseLike<{ data: DbRow[] | null; error: unknown }>);
  return rows.map((r) => ({
    entryId: r.entry_id, periodId: r.period_id, entryNo: r.entry_no, date: r.entry_date, description: r.description,
    partnerName: r.partner_name, state: r.state, base: toCents(r.base), tax: toCents(r.tax), mode: r.mode,
  }));
}

/** What is held back from some rents: the amount of the month's WR. */
export const withheldTotal = (rows: RentRow[]) =>
  rows.reduce((sum, row) => (row.state === "withheld" ? sum + row.tax : sum), BigInt(0));
