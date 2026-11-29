// What the Muaji screen shows about closing the month (#178): for an open month what still blocks it,
// for a sealed month when and why it was sealed and its hash. period_checklist is the same function
// seal_period uses, so the screen and the seal have the same rules.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import type { PeriodContext } from "./queries";

export type Checklist = {
  earlierOpen: number; openDrafts: number; draftInvoices: number;
  debit: string; credit: string; trialBalanceOk: boolean; chainOk: boolean; ready: boolean;
};

export type MonthClose =
  | { status: "open"; checklist: Checklist }
  | { status: "sealed"; sealedAt: string | null; reason: string | null; monthHash: string | null };

/** The jsonb of period_checklist (the contract of #185). Anything else is an error, never a "ready" month. */
function toChecklist(data: unknown): Checklist {
  const row = (data ?? {}) as Record<string, unknown>;
  const read = <T>(name: string, type: "number" | "string" | "boolean") => {
    if (typeof row[name] !== type) throw new Error(`period_checklist: ${name} is missing`);
    return row[name] as T;
  };
  return {
    earlierOpen: read<number>("earlier_open", "number"), openDrafts: read<number>("open_drafts", "number"),
    draftInvoices: read<number>("draft_invoices", "number"), debit: read<string>("debit", "string"),
    credit: read<string>("credit", "string"), trialBalanceOk: read<boolean>("trial_balance_ok", "boolean"),
    chainOk: read<boolean>("chain_ok", "boolean"), ready: read<boolean>("ready", "boolean"),
  };
}

export async function getMonthClose({ db, company, period }: Pick<PeriodContext, "db" | "company" | "period">): Promise<MonthClose> {
  if (period.status === "open") {
    const { data, error } = await db.rpc("period_checklist", { p_period_id: period.id });
    if (error) throw error;
    return { status: "open", checklist: toChecklist(data) };
  }
  const { data, error } = await db.from("periods").select("sealed_at,seal_reason,month_hash")
    .eq("company_id", company.id).eq("id", period.id).single();
  if (error) throw error;
  return { status: "sealed", sealedAt: data.sealed_at, reason: data.seal_reason, monthHash: data.month_hash };
}
