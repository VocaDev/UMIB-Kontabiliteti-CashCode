import { HOME, MODES, type Mode } from "../../components/shell/nav-config";

// Where a user lands after signing in (#66). The account type chosen at sign-up
// (profiles.account_type) picks the mode: an accountant gets the freelance screens,
// everyone else the own-business screens, the default in the profile trigger.
export function modeForAccountType(accountType: unknown): Mode {
  return accountType === "accountant" ? "firm" : "business";
}

export function homeForAccountType(accountType: unknown): string {
  return `/${HOME[modeForAccountType(accountType)]}`;
}

export function landingForMemberships(accountType: unknown, memberships: readonly { role: unknown }[] | null, platformAdmin = false) {
  if (platformAdmin && memberships?.length === 0) return { mode: "admin" as const, path: homePathFor("admin") };
  const mode = memberships?.length && memberships.every(({ role }) => role === "owner")
    ? "owner"
    : modeForAccountType(accountType);
  return {
    mode,
    path: mode === "business" && memberships?.length === 0 ? COMPANY_SETUP_PATH : homePathFor(mode),
  };
}

// The home page of a mode, from the raw value of the mode cookie. The cookie is set
// at sign-in from the account type. An unknown or missing value falls back to firm,
// the default mode in parseMode (shell/preferences.ts). That file isn't imported here
// because its "@/" imports don't resolve in Vitest.
export function homePathFor(modeCookie: string | undefined): string {
  const mode: Mode = MODES.find((m) => m === modeCookie) ?? "firm";
  return `/${HOME[mode]}`;
}

// The pages a signed-out visitor may open: the website, the auth pages, and the
// links in the auth emails. Every other page needs a signed-in user.
export const SIGN_IN_PATH = "/kycu";
export const SIGN_UP_PATH = "/regjistrohu";
export const FORGOT_PATH = "/harruat-fjalekalimin";
export const RESET_PATH = "/fjalekalim-i-ri";
export const CONFIRM_PATH = "/auth/confirm";
// Where a signed-in user with no company makes one (#154).
export const COMPANY_SETUP_PATH = "/kompania-e-re";
// Works out the signed-in user's own home and goes there (#243), for a page that isn't his.
export const OWN_HOME_PATH = "/auth/home";
// The help centre: the index and one page per article (#246).
export const HELP_PATH = "/ndihme";
const PUBLIC_SITE_PATHS = new Set([
  "/privatesia",
  "/kushtet",
  "/per-kontabiliste",
  "/per-biznese",
  "/cmimet",
  "/maintenance",
]);

// The forms a signed-in user has no reason to see: they go to their home instead.
export const SIGNED_OUT_ONLY = [SIGN_IN_PATH, SIGN_UP_PATH, FORGOT_PATH];

export function isPublicPath(pathname: string): boolean {
  if (pathname === "/") return true;
  return PUBLIC_SITE_PATHS.has(pathname)
    || [...SIGNED_OUT_ONLY, RESET_PATH, CONFIRM_PATH, HELP_PATH].some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

export const BUSINESS_RETURN_TO_HEADER = "x-kontix-business-return-to";

const BUSINESS_READ_PATHS = new Set(["/business-summary", "/sales", "/expenses", "/business-bank", "/month",
  "/business-reports", "/journal", "/chart-of-accounts", "/account-card", "/verification"]);

// The #109 pages check the user on the server before rendering any records.
export function isBusinessReadPath(pathname: string): boolean {
  return BUSINESS_READ_PATHS.has(pathname) || /^\/sales\/[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(pathname);
}

// The page to open after signing in, from ?next=. Only a page of this app: a path
// starting with one "/", so "//evil.example" or "https://…" can't send the user away.
export function safeNext(next: unknown): string | undefined {
  if (typeof next !== "string" || next.length > 512) return undefined;
  if (!next.startsWith("/") || next.startsWith("//") || /[\\\s]/.test(next)) return undefined;
  if (isPublicPath(next.split(/[?#]/)[0])) return undefined;
  return next;
}
