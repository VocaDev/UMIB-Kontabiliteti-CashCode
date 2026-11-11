"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { MODE_COOKIE } from "@/components/shell/preferences";
import { createClient } from "@/lib/supabase/server";
import { homePathFor } from "./home";
import { parseSignIn, type SignInError } from "./schema";

// The email comes back after a failed try, so the user only types the password again.
export type SignInState = { error?: SignInError; email?: string };

// The test sign-in for the team (#76): email and password, no sign-up, no emails.
// New sign-ups are switched off in Supabase, and the accounts are made by hand.
export async function signIn(_previous: SignInState, form: FormData): Promise<SignInState> {
  const input = parseSignIn(form);
  const typed = String(form.get("email") ?? "").slice(0, 254);
  if (!input.ok) return { error: input.error, email: typed };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(input.data);
  // One message for every failure, so the screen never tells which emails exist.
  if (error) return { error: "auth.invalid", email: input.data.email };

  redirect(homePathFor((await cookies()).get(MODE_COOKIE)?.value));
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/kycu");
}
