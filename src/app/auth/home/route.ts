import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { landingFor } from "@/modules/tenancy/session";

// Sends the user to his own home, and sets the mode cookie back to his own mode. A page can't set cookies,
// so the platform admin's pages (#243) send anyone else here: also someone who typed the admin mode into
// the cookie. Nobody signed in goes to sign-in.
export async function GET() {
  redirect(await landingFor(await createClient()));
}
