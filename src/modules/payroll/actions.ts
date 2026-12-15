"use server";

// The payroll actions (#215): add and change an employee, and post the month. Each gets the user, checks the
// input and writes as that user: RLS lets only the admin and the accountant write employees, and post_payroll
// posts through ledger_post_entry. An unexpected error becomes "failed", so the screen shows a message.
// Relative imports, so the tests can load this file (vitest has no "@/" alias).
import { revalidatePath } from "next/cache";
import { createClient } from "../../lib/supabase/server";
import type { ActionResult } from "../ledger";
import { fromPostError, fromWriteError, type PayrollErrorCode } from "./errors";
import { parseEmployeeChange, parseNewEmployee, parsePeriodId } from "./schema";

const PAGE = "/salaries";

type Result<T> = ActionResult<T, PayrollErrorCode>;
type Db = Awaited<ReturnType<typeof createClient>>;

async function asUser<T>(work: (db: Db) => Promise<Result<T>>): Promise<Result<T>> {
  try {
    const db = await createClient();
    const { data } = await db.auth.getUser();
    if (!data.user) return { ok: false, code: "signedOut" };
    return await work(db);
  } catch (error) {
    console.error("payroll action failed", error);
    return { ok: false, code: "failed" };
  }
}

export async function addEmployee(input: unknown): Promise<Result<{ id: string }>> {
  return asUser(async (db) => {
    const parsed = parseNewEmployee(input);
    if (!parsed.ok) return parsed;
    const { companyId, name, gross, startDate, endDate } = parsed.data;
    const { data, error } = await db.from("employees")
      .insert({ company_id: companyId, name, gross, start_date: startDate, end_date: endDate }).select("id").single();
    if (error || !data) return { ok: false, code: fromWriteError(error?.code) };
    revalidatePath(PAGE);
    return { ok: true, data: { id: (data as { id: string }).id } };
  });
}

/** A new gross, name or dates. Someone who leaves gets an end date; employees are never deleted. */
export async function updateEmployee(input: unknown): Promise<Result<null>> {
  return asUser(async (db) => {
    const parsed = parseEmployeeChange(input);
    if (!parsed.ok) return parsed;
    const { id, name, gross, startDate, endDate } = parsed.data;
    const { data, error } = await db.from("employees")
      .update({ name, gross, start_date: startDate, end_date: endDate }).eq("id", id).select("id");
    if (error) return { ok: false, code: fromWriteError(error.code) };
    // RLS hides a row the user may not change: nothing updated looks like nothing found.
    if (!data || data.length === 0) return { ok: false, code: "notFound" };
    revalidatePath(PAGE);
    return { ok: true, data: null };
  });
}

/** Posts the month's salaries once: one entry through the ledger (post_payroll). */
export async function postPayroll(periodId: unknown): Promise<Result<{ runId: string }>> {
  return asUser(async (db) => {
    const id = parsePeriodId(periodId);
    if (!id) return { ok: false, code: "invalid" };
    const { data, error } = await db.rpc("post_payroll", { p_period_id: id });
    if (error || typeof data !== "string") return { ok: false, code: fromPostError(error) };
    revalidatePath(PAGE);
    return { ok: true, data: { runId: data } };
  });
}
