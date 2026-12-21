// Who may reopen a sealed month on the screen (#352). reopen_period and approve_period_reopen check
// everything again; this only decides what to show. It takes the company, the month and the user as they
// are passed, so Muaji and the freelancer's Periudhat can both use it.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import type { PeriodContext } from "./queries";
import { periodKey, type AccountingPeriod } from "./calendar";

export type ReopenState =
  /** Nothing to show: the month is open, or this user may neither reopen nor approve. */
  | { kind: "hidden" }
  /** The year is closed, so its months never open again (KX025). */
  | { kind: "yearClosed" }
  /** The admin. needsApproval: the accountant who sealed the month is still here and must agree first. */
  | { kind: "admin"; needsApproval: boolean; laterSealed: AccountingPeriod | null }
  /** The admin asked, and the accountant hasn't answered yet. */
  | { kind: "waiting"; reason: string }
  /** The accountant who sealed the month, with the admin's request. */
  | { kind: "approve"; requestId: string; reason: string };

export async function getReopenState({ db, company, period, periods, role, userId }:
  Pick<PeriodContext, "db" | "company" | "period" | "periods" | "role"> & { userId: string }): Promise<ReopenState> {
  if (period.status !== "sealed" || role === "owner") return { kind: "hidden" };
  const [month, waiting, year] = await Promise.all([
    db.from("periods").select("sealed_by").eq("company_id", company.id).eq("id", period.id).single(),
    db.from("period_reopen_requests").select("id,reason").eq("company_id", company.id).eq("period_id", period.id)
      .eq("status", "waiting").maybeSingle(),
    db.from("fiscal_years").select("year").eq("company_id", company.id).eq("year", period.year).maybeSingle(),
  ]);
  if (month.error) throw month.error;
  if (waiting.error) throw waiting.error;
  if (year.error) throw year.error;
  if (year.data) return { kind: "yearClosed" };
  const sealedBy: string | null = month.data.sealed_by;
  const request: { id: string; reason: string } | null = waiting.data;

  if (role === "accountant") {
    return request && sealedBy === userId ? { kind: "approve", requestId: request.id, reason: request.reason } : { kind: "hidden" };
  }

  let needsApproval = false;
  if (sealedBy && sealedBy !== userId) {
    const { data, error } = await db.from("company_members").select("role")
      .eq("company_id", company.id).eq("user_id", sealedBy).maybeSingle();
    if (error) throw error;
    needsApproval = data?.role === "accountant";
  }
  if (needsApproval && request) return { kind: "waiting", reason: request.reason };
  // Only the last sealed month opens, so the button names the one to open first.
  const laterSealed = periods.filter((p) => p.status === "sealed" && periodKey(p) > periodKey(period))
    .sort((a, b) => periodKey(b).localeCompare(periodKey(a)))[0] ?? null;
  return { kind: "admin", needsApproval, laterSealed };
}
