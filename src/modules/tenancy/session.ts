// Server only: used by the auth actions and the email-link route.
import { cookies, headers } from "next/headers";
import { MODE_COOKIE } from "@/components/shell/preferences";
import { readRows } from "@/lib/supabase/read";
import type { createClient } from "@/lib/supabase/server";
import { landingForMemberships } from "./home";

type Supabase = Awaited<ReturnType<typeof createClient>>;

// After sign-in, email confirmation, a password reset or a new company: reads the account
// type, remembers the matching mode for the shell, and returns the user's home page.
// profiles.account_type is the truth (the user can change it in the settings);
// the sign-up metadata is the fallback if the profile can't be read.
export async function landingFor(supabase: Supabase): Promise<string> {
  const { data } = await supabase.auth.getUser();
  const user = data.user;
  if (!user) return "/kycu";

  const { data: profile } = await supabase.from("profiles").select("account_type").eq("id", user.id).maybeSingle();
  const accountType = profile?.account_type ?? user.user_metadata?.account_type;

  const memberships = await readRows<{ role: string }>((from, to) => supabase
    .from("company_members").select("role").eq("user_id", user.id)
    .order("company_id").range(from, to)).catch(() => null);
  const platformAdmin = memberships?.length === 0 && (await supabase.rpc("is_platform_admin")).data === true;
  const { mode, path } = landingForMemberships(accountType, memberships, platformAdmin);
  (await cookies()).set(MODE_COOKIE, mode, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  });

  return path;
}

// The address of this app as the browser sees it, for the links in auth emails.
// Supabase only follows a link to an address on its Redirect URLs list.
export async function siteOrigin(): Promise<string> {
  const list = await headers();
  const origin = list.get("origin");
  if (origin) return origin;
  const host = list.get("x-forwarded-host") ?? list.get("host");
  const proto = list.get("x-forwarded-proto") ?? "https";
  return `${proto}://${host}`;
}
