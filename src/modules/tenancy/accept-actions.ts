"use server";

// The accept button (#234): joins the company of the link, makes it the open company for the new role and
// returns the page to go to: the CEO's dashboard for an owner, the firm menu for an accountant.
// Relative imports, so the tests can load this file (vitest has no "@/" alias).
import { cookies } from "next/headers";
import { BUSINESS_COMPANY_COOKIE, CLIENT_COOKIE } from "../../components/shell/preferences";
import { createClient } from "../../lib/supabase/server";
import { acceptInvitation } from "./invite-actions";
import type { InviteErrorCode } from "./invitations";
import { landingFor } from "./session";

export async function acceptAndOpen(token: unknown): Promise<{ ok: true; path: string } | { ok: false; code: InviteErrorCode }> {
  const accepted = await acceptInvitation(token);
  if (!accepted.ok) return { ok: false, code: accepted.code };
  try {
    const db = await createClient();
    const { data: { user } } = await db.auth.getUser();
    const { data: member } = await db.from("company_members").select("role")
      .eq("company_id", accepted.data.companyId).eq("user_id", user?.id ?? "").maybeSingle();
    const jar = await cookies();
    // An owner opens it as his company, an accountant as a client; the cookie of the other mode isn't touched.
    jar.set(member?.role === "owner" ? BUSINESS_COMPANY_COOKIE : CLIENT_COOKIE, accepted.data.companyId,
      { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
    return { ok: true, path: await landingFor(db) };
  } catch {
    // The membership exists; only the shortcut failed.
    return { ok: true, path: "/" };
  }
}
