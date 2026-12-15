import { cookies } from "next/headers";
import { CLIENTS, COMPANY } from "./mock-data";
import { CLIENT_COOKIE, LANG_COOKIE, MODE_COOKIE, parseLang, parseMode } from "./preferences";

// Server-side reads of the choices kept in cookies.
export async function readLang() {
  return parseLang((await cookies()).get(LANG_COOKIE)?.value);
}

// The one place that reads the current mode. Everything else gets it from here,
// through AppShell's props. An unknown value, such as a mode that no longer exists,
// falls back to the default mode.
// TODO(#66): remove after auth. The mode will come from profiles.account_type and the user's role.
export async function readMode() {
  return parseMode((await cookies()).get(MODE_COOKIE)?.value);
}

// The id of the client the freelance accountant has open: a real company's id (#226), which
// resolveCompany checks against the user's memberships, or a demo client. Anything else falls back to the
// first demo client.
const COMPANY_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function readClientId() {
  const value = (await cookies()).get(CLIENT_COOKIE)?.value;
  if (value && COMPANY_ID.test(value)) return value;
  return (CLIENTS.find((client) => client.id === value) ?? COMPANY).id;
}
