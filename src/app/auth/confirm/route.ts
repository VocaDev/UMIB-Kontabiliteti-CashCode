import type { EmailOtpType } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { RESET_PATH, SIGN_IN_PATH, safeNext } from "@/modules/tenancy";
import { landingFor } from "@/modules/tenancy/session";

const OTP_TYPES: readonly EmailOtpType[] = ["signup", "invite", "magiclink", "recovery", "email_change", "email"];

// Where the links in the auth emails land (#66): confirming a new account, and
// the forgotten-password link. Supabase's default emails send ?code= (PKCE),
// which works in the browser that asked for the email. Emails changed to send
// ?token_hash=&type= work in any browser.
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const code = params.get("code");
  const tokenHash = params.get("token_hash");
  const type = OTP_TYPES.find((t) => t === params.get("type"));
  const toReset = params.get("next") === RESET_PATH || type === "recovery";

  const supabase = await createClient();
  let ok = false;
  if (code) ok = !(await supabase.auth.exchangeCodeForSession(code)).error;
  else if (tokenHash && type) ok = !(await supabase.auth.verifyOtp({ type, token_hash: tokenHash })).error;

  // Without a session the reset page explains that the link no longer works.
  if (toReset) redirect(RESET_PATH);
  // The confirmation link checks the email before it reaches here, so even when
  // the session can't start (another browser), signing in works.
  if (!ok) redirect(`${SIGN_IN_PATH}?link=failed`);
  // An invitation link (#234) sends the new user back to the same link.
  const next = safeNext(params.get("next"));
  const home = await landingFor(supabase);
  redirect(next ?? home);
}
