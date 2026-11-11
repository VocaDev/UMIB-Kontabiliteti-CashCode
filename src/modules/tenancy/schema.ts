// Input checks for the test sign-in. The real sign-up with emails comes later (#66).

export type SignInError = "auth.missing" | "auth.badEmail" | "auth.invalid";

export type SignInInput = { email: string; password: string };

type Parsed = { ok: true; data: SignInInput } | { ok: false; error: SignInError };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_LENGTH = 254;

// Reads the sign-in form. It only checks the shape; Supabase checks the password.
export function parseSignIn(form: { get(name: string): unknown }): Parsed {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");

  if (!email || !password) return { ok: false, error: "auth.missing" };
  if (email.length > MAX_LENGTH || !EMAIL.test(email)) return { ok: false, error: "auth.badEmail" };
  // A password this long can't be right, and it isn't worth sending.
  if (password.length > MAX_LENGTH) return { ok: false, error: "auth.invalid" };

  return { ok: true, data: { email, password } };
}
