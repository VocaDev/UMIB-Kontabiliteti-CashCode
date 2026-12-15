// What the platform admin reads (#243), through the database functions of #230 and, for the counts, the
// policies of `profiles` and `companies`. Names, dates, counts and statuses only: never an amount, a journal
// line or a document. The functions check is_platform_admin() themselves and give anyone else no rows.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { redirect } from "next/navigation";
import { cache } from "react";
import { readRows } from "../../lib/supabase/read";
import type { createClient } from "../../lib/supabase/server";
import { OWN_HOME_PATH } from "../tenancy/home";
import { getBusinessSession } from "../tenancy/queries";
import { monthRange, type JobStatus, type JobType } from "./schema";

type Db = Awaited<ReturnType<typeof createClient>>;

export const PAGE_SIZE = 25;

/** Asks the database, never the mode cookie. */
export const isPlatformAdmin = cache(async (): Promise<boolean> => {
  const session = await getBusinessSession();
  if (!session) return false;
  const { data, error } = await session.db.rpc("is_platform_admin");
  if (error) throw error;
  return data === true;
});

/** First line of every admin page: the platform admin's database client; anyone else goes to his own home. */
export async function requirePlatformAdmin(): Promise<Db> {
  const session = await getBusinessSession();
  if (!session || !(await isPlatformAdmin())) redirect(OWN_HOME_PATH);
  return session.db;
}

/** One page of rows, and whether another one follows (one row more than the page is asked for). */
export type Page<T> = { rows: T[]; more: boolean };

async function readPage<T>(db: Db, name: string, args: Record<string, string | null>, page: number): Promise<Page<T>> {
  const { data, error } = await db.rpc(name, { ...args, p_limit: PAGE_SIZE + 1, p_offset: (page - 1) * PAGE_SIZE });
  if (error) throw error;
  const rows = (data ?? []) as T[];
  return { rows: rows.slice(0, PAGE_SIZE), more: rows.length > PAGE_SIZE };
}

export type AdminUser = {
  id: string; full_name: string | null; email: string | null; account_type: string;
  created_at: string; last_sign_in_at: string | null; companies: number;
};
export const listUsers = (db: Db, { search, page }: { search: string; page: number }) =>
  readPage<AdminUser>(db, "admin_users", { p_search: search || null }, page);

export type AdminCompany = {
  id: string; name: string; nui: string | null; members: number; created_at: string;
  last_entry_date: string | null; open_months: number;
};
export const listCompanies = (db: Db, { search, page }: { search: string; page: number }) =>
  readPage<AdminCompany>(db, "admin_companies", { p_search: search || null }, page);

export type AdminJob = {
  id: string; company_id: string; company_name: string; type: string; export_kind: string | null; status: string;
  error_code: string | null; attempts: number; created_at: string; updated_at: string;
};
export const listJobs = (db: Db, { status, type, page }: { status: JobStatus | null; type: JobType | null; page: number }) =>
  readPage<AdminJob>(db, "admin_jobs", { p_status: status, p_type: type }, page);

export type AiUsageDay = { day: string; company_id: string; company_name: string; calls: number };

/** One month of AI calls: the total of the whole month, and one page of its rows (a row per company and day). */
export async function getAiUsage(db: Db, { month, page }: { month: string; page: number }) {
  const { from, to } = monthRange(month);
  const all = await readRows<AiUsageDay>((first, last) => db.rpc("admin_ai_usage", { p_from: from, p_to: to })
    .order("day", { ascending: false }).order("company_name").order("company_id").range(first, last));
  const start = (page - 1) * PAGE_SIZE;
  return {
    total: all.reduce((sum, row) => sum + row.calls, 0),
    companies: new Set(all.map((row) => row.company_id)).size,
    rows: all.slice(start, start + PAGE_SIZE),
    more: all.length > start + PAGE_SIZE,
  };
}

export type PlatformCounts = { users: number; companies: number };

/** The real counts for the top bar, or null: then it shows none. */
export async function getPlatformCounts(): Promise<PlatformCounts | null> {
  const session = await getBusinessSession();
  if (!session) return null;
  const count = (table: "profiles" | "companies") => session.db.from(table).select("id", { count: "exact", head: true });
  const [users, companies] = await Promise.all([count("profiles"), count("companies")]);
  if (users.error || companies.error || users.count === null || companies.count === null) return null;
  return { users: users.count, companies: companies.count };
}
