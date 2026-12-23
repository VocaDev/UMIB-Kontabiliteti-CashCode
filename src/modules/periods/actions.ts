"use server";

// "Vulos muajin" (#178). seal_period does everything and checks everything: the role, a reason, the
// order of the months and the checklist. This action only checks the input and passes on its code.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { createClient } from "../../lib/supabase/server";
import { wakeWorker } from "../ai/wake";
import { closeYearErrorCode, reopenErrorCode, reportErrorCode, sealErrorCode, type CloseYearErrorCode, type ReopenErrorCode, type ReportErrorCode, type SealErrorCode } from "./errors";
import type { AccountingPeriod } from "./calendar";
import { parseCloseYear, parseMonthReport, isRequestId, parseSeal } from "./schema";
import { getFirstRealMonth, openMonthsBefore } from "./start";

export type SealResult = { ok: true } | { ok: false; code: SealErrorCode };

// The pages that show whether a month is sealed.
const PAGES = ["/month", "/periods", "/vat", "/business-summary", "/journal", "/expenses"];
// Closing the year seals December too, and changes the statements.
const YEAR_PAGES = [...PAGES, "/year-end", "/business-reports", "/reports", "/business-reports/official", "/reports/official"];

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

// "Vulos muajt para fillimit": the open months before the company started, sealed one by one with one reason.
// `periodId` is the month the user is on. Each month goes through seal_period, with all its checks, and the
// first refusal stops the rest. The months sealed until then stay sealed, so a second click goes on from there.
export async function sealMonthsBeforeStart(input: unknown): Promise<SealResult> {
  const parsed = parseSeal(input);
  if (!parsed.ok) return parsed;
  let sealed = 0;
  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getUser();
    if (!data.user) return { ok: false, code: "signedOut" };

    const current = await supabase.from("periods").select("id,year,month,status,company_id").eq("id", parsed.data.periodId).maybeSingle();
    if (current.error) return { ok: false, code: "failed" };
    if (!current.data) return { ok: false, code: "KX006" };
    const companyId = current.data.company_id as string;
    const [start, periods] = await Promise.all([
      getFirstRealMonth(supabase, companyId),
      supabase.from("periods").select("id,year,month,status").eq("company_id", companyId).eq("status", "open"),
    ]);
    if (periods.error) return { ok: false, code: "failed" };

    for (const month of openMonthsBefore(periods.data as AccountingPeriod[], current.data as AccountingPeriod, start)) {
      const { error } = await supabase.rpc("seal_period", { p_period_id: month.id, p_reason: parsed.data.reason });
      if (error) return { ok: false, code: sealErrorCode(error) };
      sealed += 1;
    }
    return { ok: true };
  } catch (error) {
    // Only the error's name reaches the log, never the reason.
    console.error("seal months before the start failed", error instanceof Error ? error.name : "unknown");
    return { ok: false, code: "failed" };
  } finally {
    if (sealed) PAGES.forEach((path) => revalidatePath(path));
  }
}

export type ReopenResult = { ok: true; status: "reopened" | "requested" } | { ok: false; code: ReopenErrorCode };

async function callReopen(name: "reopen_period" | "approve_period_reopen", args: Record<string, string>): Promise<ReopenResult> {
  try {
    const supabase = await createClient();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return { ok: false, code: "signedOut" };

    const { data, error } = await supabase.rpc(name, args);
    if (error) return { ok: false, code: reopenErrorCode(error) };
    const status = (data as { status?: unknown } | null)?.status;
    if (status !== "reopened" && status !== "requested") return { ok: false, code: "failed" };
    PAGES.forEach((path) => revalidatePath(path));
    return { ok: true, status };
  } catch (error) {
    // Only the error's name reaches the log, never the reason.
    console.error("reopen month failed", error instanceof Error ? error.name : "unknown");
    return { ok: false, code: "failed" };
  }
}

// "Rihap muajin" (#352), for the admin. "requested": the accountant who sealed the month must approve first.
export async function reopenMonth(input: unknown): Promise<ReopenResult> {
  const parsed = parseSeal(input);
  if (!parsed.ok) return parsed;
  return callReopen("reopen_period", { p_period_id: parsed.data.periodId, p_reason: parsed.data.reason });
}

// The accountant who sealed the month approves the admin's request, and the month opens.
export async function approveReopen(requestId: unknown): Promise<ReopenResult> {
  if (!isRequestId(requestId)) return { ok: false, code: "invalid" };
  return callReopen("approve_period_reopen", { p_request_id: requestId });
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
    // After the response, as for every other PDF: the report is ready without another job starting first (#390).
    after(() => wakeWorker());
    REPORT_PAGES.forEach((path) => revalidatePath(path));
    return { ok: true, reportId: data };
  } catch (error) {
    // Only the error's name reaches the log, never the note.
    console.error("send month report failed", error instanceof Error ? error.name : "unknown");
    return { ok: false, code: "failed" };
  }
}

export type CloseYearResult = { ok: true } | { ok: false; code: CloseYearErrorCode };

// "Mbylle vitin" (#238), for the admin. close_year checks everything again and does it all in one transaction:
// the closing entry, December's seal, the closed year and the next year's months. The company comes from the
// page the admin confirmed on, so a second tab with another company can't change which books close.
export async function closeYear(input: unknown): Promise<CloseYearResult> {
  const parsed = parseCloseYear(input);
  if (!parsed) return { ok: false, code: "invalid" };
  try {
    const supabase = await createClient();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return { ok: false, code: "signedOut" };

    const { error } = await supabase.rpc("close_year", { p_company_id: parsed.companyId, p_year: parsed.year });
    if (error) return { ok: false, code: closeYearErrorCode(error) };
    YEAR_PAGES.forEach((path) => revalidatePath(path));
    return { ok: true };
  } catch (error) {
    // Only the error's name reaches the log.
    console.error("close year failed", error instanceof Error ? error.name : "unknown");
    return { ok: false, code: "failed" };
  }
}
