"use server";

// "Lidhe" and "Prano të sigurtat" (#179): a person confirms a suggested match through reconcile_bank_line,
// which posts the payment (or links the existing entry) in one transaction, once per bank line (KX010).
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { revalidatePath } from "next/cache";
import { fromDbError } from "../ledger/errors";
import { resolveCompany, type CompanyContext } from "../tenancy/queries";
import { getBankMatching, safeSuggestion } from "./matching";

export type MatchError = "signedOut" | "unauthorized" | "companyChanged" | "alreadyMatched" | "changed" | "monthSealed" | "noPeriod"
  | "invalid" | "failed";
export type MatchResult = { ok: true } | { ok: false; code: MatchError };
export type AcceptSafeResult = { ok: true; accepted: number; skipped: number } | { ok: false; code: MatchError };

/** A line that "Prano të sigurtat" passes over and goes on: it can't be linked now, but the others can. */
const SKIP: readonly MatchError[] = ["alreadyMatched", "changed", "monthSealed", "noPeriod"];

const UUID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const PAGES = ["/business-bank", "/bank", "/reconciliation", "/sales", "/expenses", "/journal", "/business-summary", "/month"];

type Target = { invoiceId: string | null; entryId: string | null };

async function companyFor(companyId: string): Promise<CompanyContext | MatchError> {
  const context = await resolveCompany();
  if (context.status === "signedOut") return "signedOut";
  if (context.status !== "ready") return "unauthorized";
  if (context.company.id !== companyId) return "companyChanged";
  return context.role === "owner" ? "unauthorized" : context;
}

async function reconcile(context: CompanyContext, lineId: string, target: Target): Promise<MatchError | null> {
  const { error } = await context.db.rpc("reconcile_bank_line", {
    p_bank_line_id: lineId, p_invoice_id: target.invoiceId, p_entry_id: target.entryId, p_account_id: null,
  });
  if (!error) return null;
  // KX010: the line (or the entry) is matched already; KX007: the invoice or the entry no longer fits it.
  // KX004 / KX005: the payment would post on the line's date, in a sealed month or one with no period.
  // Trying again can't help there, so each says why instead of "failed".
  const codes: Partial<Record<string, MatchError>> = {
    KX010: "alreadyMatched", KX007: "changed", KX006: "unauthorized", KX004: "monthSealed", KX005: "noPeriod",
  };
  return codes[fromDbError(error) ?? ""] ?? "failed";
}

function refresh() {
  for (const path of PAGES) revalidatePath(path);
}

/** "Lidhe": one line with one invoice or one entry, as the person picked it. */
export async function confirmMatch(input: { companyId: string; lineId: string; invoiceId: string | null; entryId: string | null }): Promise<MatchResult> {
  const ids = [input?.invoiceId, input?.entryId].filter((id) => id !== null && id !== undefined);
  if (!UUID.test(input?.companyId ?? "") || !UUID.test(input?.lineId ?? "") || ids.length !== 1 || !UUID.test(String(ids[0]))) {
    return { ok: false, code: "invalid" };
  }
  try {
    const context = await companyFor(input.companyId);
    if (typeof context === "string") return { ok: false, code: context };
    const code = await reconcile(context, input.lineId, { invoiceId: input.invoiceId ?? null, entryId: input.entryId ?? null });
    if (!code || code === "alreadyMatched") refresh();
    return code ? { ok: false, code } : { ok: true };
  } catch (error) {
    console.error("bank match failed", error instanceof Error ? error.name : "database");
    return { ok: false, code: "failed" };
  }
}

/**
 * "Prano të sigurtat": reads the suggestions again here, never from the browser, and confirms only the lines
 * whose one suggestion is safe. A line matched meanwhile (another tab), or one in a sealed month or with no
 * period, is skipped and counted, not an error, so the lines after it are still tried.
 */
export async function acceptSafeMatches(input: { companyId: string }): Promise<AcceptSafeResult> {
  if (!UUID.test(input?.companyId ?? "")) return { ok: false, code: "invalid" };
  try {
    const context = await companyFor(input.companyId);
    if (typeof context === "string") return { ok: false, code: context };
    const { open } = await getBankMatching(context, "9999-12-31");
    let accepted = 0;
    let skipped = 0;
    for (const line of open) {
      const safe = safeSuggestion(line);
      if (!safe) continue;
      const code = await reconcile(context, line.id, { invoiceId: safe.invoiceId, entryId: safe.entryId });
      if (code && SKIP.includes(code)) skipped += 1;
      else if (code) {
        if (accepted) refresh();
        return { ok: false, code };
      }
      else accepted += 1;
    }
    refresh();
    return { ok: true, accepted, skipped };
  } catch (error) {
    console.error("bank accept-safe failed", error instanceof Error ? error.name : "database");
    return { ok: false, code: "failed" };
  }
}
