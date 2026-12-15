"use server";

// "Vulos muajin" (#178). seal_period does everything and checks everything: the role, a reason, the
// order of the months and the checklist. This action only checks the input and passes on its code.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { revalidatePath } from "next/cache";
import { createClient } from "../../lib/supabase/server";
import { reportErrorCode, sealErrorCode, type ReportErrorCode, type SealErrorCode } from "./errors";
import { parseMonthReport, parseSeal } from "./schema";

export type SealResult = { ok: true } | { ok: false; code: SealErrorCode };

// The pages that show whether a month is sealed.
const PAGES = ["/month", "/business-summary", "/journal", "/expenses"];

export async function sealMonth(input: unknown): Promise<SealResult> {
  const parsed = parseSeal(input);
  if (!parsed.ok) return parsed;
  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getUser();
    if (!data.user) return { ok: false, code: "signedOut" };

    const { error } = await supabase.rpc("seal_period", { p_period_id: parsed.data.periodId, p_reason: parsed.data.reason });
    if (error) return { ok: false, code: sealErrorCode(error) };
    PAGES.forEach((path) => revalidatePath(path));
    return { ok: true };
  } catch (error) {
    // Only the error's name reaches the log, never the reason.
    console.error("seal month failed", error instanceof Error ? error.name : "unknown");
    return { ok: false, code: "failed" };
  }
}

export type SendReportResult = { ok: true; reportId: string } | { ok: false; code: ReportErrorCode };

// The pages that show the sent reports: Periudhat for the accountant, the CEO's summary and reports.
const REPORT_PAGES = ["/periods", "/month", "/summary", "/reports"];

// "Dërgo raportin" (#298): send_month_report checks the role, that the month is sealed and that it wasn't
// sent before, queues the reports PDF and writes the audit row. The report in Kontix is what counts: Kontix
// sends no mail itself (only Supabase Auth does), so the CEO sees it on their dashboard (#300).
export async function sendMonthReport(periodId: unknown, note?: unknown): Promise<SendReportResult> {
  const parsed = parseMonthReport(periodId, note);
  if (!parsed.ok) return parsed;
  try {
    const supabase = await createClient();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return { ok: false, code: "signedOut" };

    const { data, error } = await supabase.rpc("send_month_report", { p_period_id: parsed.data.periodId, p_note: parsed.data.note });
    if (error) return { ok: false, code: reportErrorCode(error) };
    if (typeof data !== "string") return { ok: false, code: "failed" };
    REPORT_PAGES.forEach((path) => revalidatePath(path));
    return { ok: true, reportId: data };
  } catch (error) {
    // Only the error's name reaches the log, never the note.
    console.error("send month report failed", error instanceof Error ? error.name : "unknown");
    return { ok: false, code: "failed" };
  }
}
