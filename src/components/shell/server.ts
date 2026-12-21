import { cookies } from "next/headers";
import { companyCookie } from "@/lib/frame-guard";
import type { Mode } from "./nav-config";
import { LANG_COOKIE, MODE_COOKIE, parseLang, parseMode } from "./preferences";

// Server-side reads of the choices kept in cookies.
export async function readLang() {
  return parseLang((await cookies()).get(LANG_COOKIE)?.value);
}

// The one place that reads the current mode. Everything else gets it from here,
// through AppShell's props. An unknown value, such as a mode that no longer exists,
// falls back to the default mode. Signing in sets the cookie from the account and its roles.
export async function readMode() {
  return parseMode((await cookies()).get(MODE_COOKIE)?.value);
}

// The company cookie of a mode as the browser sent it. It can name a company the user can't open:
// resolveCompany checks it against the memberships, and the frame puts it right (#386).
export async function readCompanyCookie(mode: Mode) {
  const name = companyCookie(mode);
  return (name && (await cookies()).get(name)?.value) || null;
}
