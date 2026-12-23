// What the Muaji screen shows about closing the month (#178): for an open month what still blocks it,
// for a sealed month when and why it was sealed and its hash. period_checklist is the same function
// seal_period uses, so the screen and the seal have the same rules.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import type { PeriodContext } from "./queries";

/** A bank account whose statement, books and unreconciled lines don't add up at the month's end. */
export type BankIssue = { bankName: string; difference: string };

export type Checklist = {
  earlierOpen: number; openDrafts: number; draftInvoices: number;
  debit: string; credit: string; trialBalanceOk: boolean; chainOk: boolean;
  /** The month has VAT lines in a VAT-registered company, so its return must be filed first. */
  vatRequired: boolean; vatFiled: boolean;
  bankOk: boolean; bankIssues: BankIssue[];
  /** A bank statement that started by the month's end is there. Without one, bankOk only says that nothing was compared. */
  bankCompared: boolean;
  /** Bank lines up to the month's end that nothing in the books explains yet. The seal allows them; the screen says so. */
  bankOpenLines: number;
  /** The month had an employee, or an asset wears out in it, so that entry must be posted first (#229). */
  payrollRequired: boolean; payrollPosted: boolean;
  depreciationRequired: boolean; depreciationPosted: boolean;
  ready: boolean;
};

export type MonthClose =
  | { status: "open"; checklist: Checklist }
  | { status: "sealed"; sealedAt: string | null; reason: string | null; monthHash: string | null };

/** The jsonb of period_checklist (the contract of #185). Anything else is an error, never a "ready" month. */
function toChecklist(data: unknown, bankCompared: boolean, bankOpenLines: number): Checklist {
  const row = (data ?? {}) as Record<string, unknown>;
  const read = <T>(name: string, type: "number" | "string" | "boolean") => {
    if (typeof row[name] !== type) throw new Error(`period_checklist: ${name} is missing`);
    return row[name] as T;
  };
  // The live database gets its migrations twice a week, so for a few days it doesn't send these four. Nothing is
  // asked then. "ready" comes from the same database, so the screen never opens a seal the database refuses.
  const added = (name: string) => row[name] !== undefined && read<boolean>(name, "boolean");
  if (!Array.isArray(row.bank_issues)) throw new Error("period_checklist: bank_issues is missing");
  const bankIssues = row.bank_issues.map((issue: Record<string, unknown> | null) => {
    if (typeof issue?.bank_name !== "string" || typeof issue.difference !== "string") {
      throw new Error("period_checklist: a bank issue is malformed");
    }
    return { bankName: issue.bank_name, difference: issue.difference };
  });
  return {
    earlierOpen: read<number>("earlier_open", "number"), openDrafts: read<number>("open_drafts", "number"),
    draftInvoices: read<number>("draft_invoices", "number"), debit: read<string>("debit", "string"),
    credit: read<string>("credit", "string"), trialBalanceOk: read<boolean>("trial_balance_ok", "boolean"),
    chainOk: read<boolean>("chain_ok", "boolean"),
    vatRequired: read<boolean>("vat_required", "boolean"), vatFiled: read<boolean>("vat_filed", "boolean"),
    bankOk: read<boolean>("bank_ok", "boolean"), bankIssues, bankCompared, bankOpenLines,
    payrollRequired: added("payroll_required"), payrollPosted: added("payroll_posted"),
    depreciationRequired: added("depreciation_required"), depreciationPosted: added("depreciation_posted"),
    ready: read<boolean>("ready", "boolean"),
  };
}

export async function getMonthClose({ db, company, period }: Pick<PeriodContext, "db" | "company" | "period">): Promise<MonthClose> {
  if (period.status === "open") {
    // The same statements period_checklist compares: the ones that started by the month's end.
    const monthEnd = new Date(Date.UTC(period.year, period.month, 0)).toISOString().slice(0, 10);
    const [{ data, error }, statements, openLines] = await Promise.all([
      db.rpc("period_checklist", { p_period_id: period.id }),
      db.from("bank_statements").select("id").eq("company_id", company.id)
        .or(`from_date.lte.${monthEnd},and(from_date.is.null,to_date.lte.${monthEnd})`).limit(1),
      db.from("bank_lines").select("id", { count: "exact", head: true }).eq("company_id", company.id)
        .lte("booking_date", monthEnd).neq("status", "reconciled"),
    ]);
    if (error) throw error;
    if (statements.error) throw statements.error;
    if (openLines.error) throw openLines.error;
    return { status: "open", checklist: toChecklist(data, statements.data.length > 0, openLines.count ?? 0) };
  }
  const { data, error } = await db.from("periods").select("sealed_at,seal_reason,month_hash")
    .eq("company_id", company.id).eq("id", period.id).single();
  if (error) throw error;
  return { status: "sealed", sealedAt: data.sealed_at, reason: data.seal_reason, monthHash: data.month_hash };
}
