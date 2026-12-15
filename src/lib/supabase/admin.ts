import { createClient } from "@supabase/supabase-js";

// The only use of the secret key in Next.js (notes/architecture.md, "Invitations" and the keys table):
// the Supabase invitation email of #227. The key passes RLS, so this file gives out no client, only
// this one call, and it never touches the ledger or any business table. Server only: the key has no
// NEXT_PUBLIC_ prefix, so it is never in the browser code.
//
// Without SUPABASE_SECRET_KEY nothing is sent and the invitation screen shows the link to copy.
// Supabase refuses an email that already has an account; that person gets the link to copy too.
export async function sendInviteEmail(email: string, link: string): Promise<boolean> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) return false;
  const admin = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { error } = await admin.auth.admin.inviteUserByEmail(email, { redirectTo: link });
  // Only the code goes to the log, never the email.
  if (error) console.error("invitation email not sent", error.code ?? error.status);
  return !error;
}
