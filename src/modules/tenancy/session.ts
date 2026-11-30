// Server only: used by the auth actions and the email-link route.
import { cookies, headers } from "next/headers";
import { MODE_COOKIE } from "@/components/shell/preferences";
import type { createClient } from "@/lib/supabase/server";
import { COMPANY_SETUP_PATH, homeForAccountType, modeForAccountType } from "./home";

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

  const mode = modeForAccountType(accountType);
  (await cookies()).set(MODE_COOKIE, mode, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  });

  // An own-business user with no company yet makes one first (#154). If the count can't be
  // read, the home page still says so and links there.
  if (mode === "business") {
    const { count, error } = await supabase
      .from("company_members")
      .select("company_id", { count: "exact", head: true })
      .eq("user_id", user.id);
    if (!error && count === 0) return COMPANY_SETUP_PATH;
  }
  return homeForAccountType(accountType);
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
