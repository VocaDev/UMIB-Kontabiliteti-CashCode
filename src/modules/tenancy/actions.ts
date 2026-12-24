"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { BUSINESS_COMPANY_COOKIE, BUSINESS_PERIOD_COOKIE, LANG_COOKIE, parseLang } from "@/components/shell/preferences";
import { createClient } from "@/lib/supabase/server";
import { todayInKosovo } from "../invoices/payment";
import { COMPANY_SETUP_PATH, CONFIRM_PATH, RESET_PATH, SIGN_IN_PATH, safeNext } from "./home";
import {
  parseCompany,
  parseForgot,
  parseReset,
  parseSignIn,
  parseSignUp,
  startMonth,
  type CompanyField,
  type FieldErrors,
  type ForgotField,
  type ResetField,
  type SignInField,
  type SignUpField,
} from "./schema";
import { clientKey, resetGuard, signInGuard, signUpGuard } from "./rate-limits";
import { landingFor, siteOrigin } from "./session";

// What a form shows after the server answers: errors on the fields, one error for
// the whole form, the typed values to fill back in (never the password), or the
// "check your email" state.
export type FormError =
  | "auth.err.invalid"
  | "auth.err.notConfirmed"
  | "auth.err.rateLimited"
  | "auth.err.signUpClosed"
  | "auth.err.linkFailed"
  | "auth.err.failed"
  | "company.err.failed";

export type FormState<F extends string> = {
  fields?: FieldErrors<F>;
  error?: FormError;
  values?: Record<string, string>;
  sentTo?: string;
  // After a new password: the home page to continue to.
  done?: string;
};

const typed = (form: FormData, ...names: string[]) =>
  Object.fromEntries(names.map((name) => [name, String(form.get(name) ?? "").slice(0, 254)]));

// The errors Supabase can give for any request. Codes: supabase.com/docs/guides/auth/debugging/error-codes
function fromAuthError(code: string | undefined): FormError {
  if (code === "over_email_send_rate_limit" || code === "over_request_rate_limit") return "auth.err.rateLimited";
  if (code === "signup_disabled" || code === "email_provider_disabled") return "auth.err.signUpClosed";
  return "auth.err.failed";
}

// Supabase mails one address at most once a minute, and only when a link is waiting for that address. Passing
// this refusal on would show which emails have an account, and the link is already on its way, so the forms
// answer as if it was just sent. The limit for the whole project has the same code, but then nothing was
// sent, so that one is still shown.
const justMailed = (error: { code?: string; message: string } | null) =>
  error?.code === "over_email_send_rate_limit" && /after \d+ seconds?/.test(error.message);

export async function signIn(_previous: FormState<SignInField>, form: FormData): Promise<FormState<SignInField>> {
  const values = typed(form, "email");
  const input = parseSignIn(form);
  if (!input.ok) return { fields: input.fields, values };
  // A password this long can't be right, and it isn't worth sending.
  if (input.data.password.length > 254) return { error: "auth.err.invalid", values };

  // The sixth failed try in a minute is refused here, before Supabase is asked (#250).
  const client = await clientKey();
  if (signInGuard.blocked(client, input.data.email)) return { error: "auth.err.rateLimited", values };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(input.data);
  if (error) {
    signInGuard.failed(client, input.data.email);
    // Supabase says this only when the password was right, so it reveals nothing new.
    if (error.code === "email_not_confirmed") return { error: "auth.err.notConfirmed", values };
    const general = fromAuthError(error.code);
    // One message for every other failure, so the screen never tells which emails exist.
    return { error: general === "auth.err.rateLimited" ? general : "auth.err.invalid", values };
  }

  signInGuard.succeeded(input.data.email);
  const home = await landingFor(supabase);
  redirect(safeNext(form.get("next")) ?? home);
}

export async function signUp(_previous: FormState<SignUpField>, form: FormData): Promise<FormState<SignUpField>> {
  const values = typed(form, "fullName", "email", "accountType");
  // An invitation link (#234): after signing up, the person goes back to the same link.
  const next = safeNext(form.get("next"));
  const input = parseSignUp(form);
  if (!input.ok) return { fields: input.fields, values };
  const { fullName, email, password, accountType } = input.data;
  if (signUpGuard.tooMany(await clientKey())) return { error: "auth.err.rateLimited", values };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${await siteOrigin()}${CONFIRM_PATH}${next ? `?next=${encodeURIComponent(next)}` : ""}`,
      // The profile trigger copies these into profiles (#80).
      data: { full_name: fullName, account_type: accountType, locale: parseLang((await cookies()).get(LANG_COOKIE)?.value) },
    },
  });

  if (error) {
    if (error.code === "weak_password") return { fields: { password: "auth.err.weakPassword" }, values };
    // Codes for an email that has an account: the same answer as a new one (see below).
    if (error.code === "user_already_exists" || error.code === "email_exists" || justMailed(error)) return { sentTo: email };
    return { error: fromAuthError(error.code), values };
  }

  // An email that has an account gets the same answer as a new one, so the form never shows who uses
  // Kontix (#327; until then it said "already has an account", as #66 asked). Supabase refuses it (above) or
  // returns a stand-in user without identities, and sends no mail. The "check your email" screen offers sign-in to everybody.
  // With email confirmation off, the user is signed in at once.
  if (data.session) {
    const home = await landingFor(supabase);
    redirect(next ?? home);
  }
  return { sentTo: email };
}

// The new company (#154). create_company runs as the signed-in user, never with a service key:
// it makes the caller the company's admin, with the chart, the categories and two years of months.
export async function createCompany(_previous: FormState<CompanyField>, form: FormData): Promise<FormState<CompanyField>> {
  const values = typed(form, "name", "nui", "businessKind", "vatRegistered", "startMonth");
  const input = parseCompany(form);
  if (!input.ok) return { fields: input.fields, values };
  const { name, nui, businessKind, vatRegistered } = input.data;

  const start = startMonth(form, todayInKosovo());

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_company", {
    p_name: name,
    p_nui: nui,
    p_business_kind: businessKind,
    p_vat_registered: vatRegistered,
    p_year: Number(start.slice(0, 4)),
  });
  if (error || typeof data !== "string") {
    // KX006: the session ended while the form was open.
    if (error?.message === "KX006") redirect(`${SIGN_IN_PATH}?next=${COMPANY_SETUP_PATH}`);
    return { error: "company.err.failed", values };
  }

  // Open the new company, also for a user who already belongs to another one, in the month the books start.
  const kept = { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" } as const;
  (await cookies()).set(BUSINESS_COMPANY_COOKIE, data, kept);
  (await cookies()).set(BUSINESS_PERIOD_COOKIE, start, kept);
  redirect(await landingFor(supabase));
}

export async function requestPasswordReset(_previous: FormState<ForgotField>, form: FormData): Promise<FormState<ForgotField>> {
  const values = typed(form, "email");
  const input = parseForgot(form);
  if (!input.ok) return { fields: input.fields, values };
  if (resetGuard.tooMany(await clientKey(), input.data.email)) return { error: "auth.err.rateLimited", values };

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(input.data.email, {
    redirectTo: `${await siteOrigin()}${CONFIRM_PATH}?next=${RESET_PATH}`,
  });
  if (error && !justMailed(error)) return { error: fromAuthError(error.code), values };
  // Supabase answers the same for an unknown email, and so does this page.
  return { sentTo: input.data.email };
}

export async function updatePassword(_previous: FormState<ResetField>, form: FormData): Promise<FormState<ResetField>> {
  const input = parseReset(form);
  if (!input.ok) return { fields: input.fields };

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: input.data.password });
  if (error) {
    if (error.code === "same_password") return { fields: { password: "auth.err.samePassword" } };
    if (error.code === "weak_password") return { fields: { password: "auth.err.weakPassword" } };
    if (error.code === "session_not_found" || error.name === "AuthSessionMissingError") return { error: "auth.err.linkFailed" };
    return { error: fromAuthError(error.code) };
  }

  return { done: await landingFor(supabase) };
}

// "Send it again" on the check-your-email screen. `rawNext` keeps the invitation link of a sign-up (#234).
export async function resendEmail(kind: "signup" | "reset", rawEmail: string, rawNext?: string): Promise<{ ok: true } | { ok: false; error: FormError }> {
  const input = parseForgot({ get: () => rawEmail });
  if (!input.ok) return { ok: false, error: "auth.err.failed" };
  const { email } = input.data;
  if (resetGuard.tooMany(await clientKey(), email)) return { ok: false, error: "auth.err.rateLimited" };

  const supabase = await createClient();
  const origin = await siteOrigin();
  const next = safeNext(rawNext);
  const { error } =
    kind === "signup"
      ? await supabase.auth.resend({ type: "signup", email, options: { emailRedirectTo: `${origin}${CONFIRM_PATH}${next ? `?next=${encodeURIComponent(next)}` : ""}` } })
      : await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${origin}${CONFIRM_PATH}?next=${RESET_PATH}` });
  return error && !justMailed(error) ? { ok: false, error: fromAuthError(error.code) } : { ok: true };
}

export async function signOut() {
  // Signing out works from a tab that shows another company than the one open now (#386).
  const supabase = await createClient({ anyTab: true });
  await supabase.auth.signOut();
  redirect(SIGN_IN_PATH);
}
