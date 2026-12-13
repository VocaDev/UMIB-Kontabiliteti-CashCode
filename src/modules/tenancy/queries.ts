import { cookies } from "next/headers";
import { BUSINESS_COMPANY_COOKIE, CLIENT_COOKIE, MODE_COOKIE, parseMode } from "../../components/shell/preferences";
import { pickMembership } from "./pick";
import { readRows } from "../../lib/supabase/read";
import { cache } from "react";
import { createClient } from "../../lib/supabase/server";

type Company = { id: string; name: string; nui: string | null; color: string | null; vat_registered: boolean };

export type CompanyContext = {
  db: Awaited<ReturnType<typeof createClient>>;
  company: Company;
  role: "admin" | "accountant" | "owner";
};

type Membership = Pick<CompanyContext, "company" | "role">;

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

export type FirmWorkload = {
  company_id: string;
  company_name: string;
  role: "admin" | "accountant";
  drafts_waiting: number;
  bank_lines_open: number;
  documents_open: number;
  requests_open: number;
  months_open_before: number;
  next_vat_date: string | null;
  vat_days_left: number | null;
};

function isFirmWorkload(value: unknown): value is FirmWorkload {
  if (typeof value !== "object" || value === null
      || !("company_id" in value) || typeof value.company_id !== "string"
      || !("company_name" in value) || typeof value.company_name !== "string"
      || !("role" in value) || (value.role !== "admin" && value.role !== "accountant")
      || !("next_vat_date" in value) || (value.next_vat_date !== null && typeof value.next_vat_date !== "string")
      || !("vat_days_left" in value) || (value.vat_days_left !== null && !Number.isInteger(value.vat_days_left))
      || !("drafts_waiting" in value) || !isCount(value.drafts_waiting)
      || !("bank_lines_open" in value) || !isCount(value.bank_lines_open)
      || !("documents_open" in value) || !isCount(value.documents_open)
      || !("requests_open" in value) || !isCount(value.requests_open)
      || !("months_open_before" in value) || !isCount(value.months_open_before)) return false;
  return (typeof value.vat_days_left === "number" || value.vat_days_left === null)
    && ((value.next_vat_date === null) === (value.vat_days_left === null));
}

export async function getFirmWorkload(context: CompanyContext): Promise<FirmWorkload[]> {
  if (context.role === "owner") throw new Error("Firm workload is only available to an accountant or admin");
  const { data, error } = await context.db.rpc("firm_workload");
  if (error) throw error;
  if (!Array.isArray(data)) throw new Error("firm_workload returned an invalid result");
  const rows: unknown[] = data;
  return rows.map((row) => {
    if (!isFirmWorkload(row)) throw new Error("firm_workload returned an invalid row");
    return row;
  });
}

export const getBusinessSession = cache(async () => {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
    throw new Error("Supabase server configuration is missing");
  }
  const db = await createClient();
  const { data: { user }, error } = await db.auth.getUser();
  if (error && error.name !== "AuthSessionMissingError" && error.status !== 401 &&
      error.code !== "session_not_found" && error.code !== "bad_jwt") throw error;
  return user ? { db, user } : null;
});

// Own-business users normally belong to one company. Demo users may belong to both. In freelance mode the
// company is the open client, among the user's admin and accountant memberships (#226, see pick.ts).
export const resolveCompany = cache(async (): Promise<
  { status: "signedOut" | "noCompany" } | ({ status: "ready"; memberships: Membership[] } & CompanyContext)
> => {
  const session = await getBusinessSession();
  if (!session) return { status: "signedOut" };
  const { db, user } = session;

  const memberships = await readRows<Membership>((from, to) => db.from("company_members")
    .select("role, company:companies!inner(id,name,nui,color,vat_registered)")
    .eq("user_id", user.id)
    .order("created_at")
    .order("company_id")
    .range(from, to)
    .overrideTypes<Membership[], { merge: false }>());
  const jar = await cookies();
  const picked = pickMembership(memberships, parseMode(jar.get(MODE_COOKIE)?.value),
    jar.get(BUSINESS_COMPANY_COOKIE)?.value, jar.get(CLIENT_COOKIE)?.value);
  if (!picked) return { status: "noCompany" };
  return { status: "ready", db, memberships: picked.memberships, ...picked.membership };
});
