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
