import { cache } from "react";
import { createClient } from "../../lib/supabase/server";

type Company = { id: string; name: string; nui: string | null; color: string | null; vat_registered: boolean };

export type CompanyContext = {
  db: Awaited<ReturnType<typeof createClient>>;
  company: Company;
  role: "admin" | "accountant" | "owner";
};

export const getBusinessSession = cache(async () => {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
    return null;
  }
  const db = await createClient();
  const { data: { user }, error } = await db.auth.getUser();
  if (error && error.name !== "AuthSessionMissingError" && error.status !== 401 &&
      error.code !== "session_not_found" && error.code !== "bad_jwt") throw error;
  return user ? { db, user } : null;
});

// Own-business mode has no company switcher. Choose the earliest membership,
// with a stable tie-breaker when demo memberships were created together.
export const resolveCompany = cache(async (): Promise<
  { status: "signedOut" | "noCompany" } | ({ status: "ready" } & CompanyContext)
> => {
  const session = await getBusinessSession();
  if (!session) return { status: "signedOut" };
  const { db, user } = session;

  const { data, error } = await db.from("company_members")
    .select("role, company:companies!inner(id,name,nui,color,vat_registered)")
    .eq("user_id", user.id)
    .order("created_at")
    .order("company_id")
    .limit(1)
    .maybeSingle()
    .overrideTypes<{ role: CompanyContext["role"]; company: Company }, { merge: false }>();
  if (error) throw error;
  if (!data) return { status: "noCompany" };
  return { status: "ready", db, ...data };
});
