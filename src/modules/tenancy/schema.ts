// Input checks for the auth forms (#66). They only check the shape; Supabase checks
// the password itself. The same rules run in the browser (instant errors) and on the
// server (the real check), so a field error never depends on JavaScript.
//
// The errors are message keys in src/messages. They aren't typed as MessageKey here
// because "@/" imports don't resolve in Vitest; the pages pass them to t(), which is.

export const ACCOUNT_TYPES = ["accountant", "business"] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export const PASSWORD_MIN = 8;
// Supabase hashes passwords with bcrypt, which ignores everything after 72 bytes.
export const PASSWORD_MAX = 72;
export const NAME_MAX = 120;
const EMAIL_MAX = 254;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type FieldError =
  | "auth.err.emailMissing"
  | "auth.err.badEmail"
  | "auth.err.passwordMissing"
  | "auth.err.nameMissing"
  | "auth.err.nameLong"
  | "auth.err.modeMissing"
  | "auth.err.passwordShort"
  | "auth.err.passwordLong"
  | "auth.err.passwordsDiffer"
  // Only Supabase can tell these three; the server action puts them on the field.
  | "auth.err.weakPassword"
  | "auth.err.samePassword"
  // The new-company form (#154).
  | "company.err.nameMissing"
  | "company.err.nameLong"
  | "company.err.nuiMissing"
  | "company.err.badNui"
  | "company.err.kindMissing"
  | "company.err.vatMissing";

export type FieldErrors<F extends string> = Partial<Record<F, FieldError>>;
type Parsed<T, F extends string> = { ok: true; data: T } | { ok: false; fields: FieldErrors<F> };

// FormData, or anything with the same get().
type Form = { get(name: string): unknown };
const read = (form: Form, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

export function parseAccountType(value: unknown): AccountType | undefined {
  return ACCOUNT_TYPES.find((type) => type === value);
}

function checkEmail(raw: string): { email: string; error?: FieldError } {
  const email = raw.trim().toLowerCase();
  if (!email) return { email, error: "auth.err.emailMissing" };
  if (email.length > EMAIL_MAX || !EMAIL.test(email)) return { email, error: "auth.err.badEmail" };
  return { email };
}

// A new password: long enough, and not past what bcrypt reads.
function checkNewPassword(password: string): FieldError | undefined {
  if (!password) return "auth.err.passwordMissing";
  if (password.length < PASSWORD_MIN) return "auth.err.passwordShort";
  if (new TextEncoder().encode(password).length > PASSWORD_MAX) return "auth.err.passwordLong";
}

function result<T, F extends string>(data: T, fields: FieldErrors<F>): Parsed<T, F> {
  return Object.keys(fields).length ? { ok: false, fields } : { ok: true, data };
}

export type SignInField = "email" | "password";
export function parseSignIn(form: Form): Parsed<{ email: string; password: string }, SignInField> {
  const { email, error } = checkEmail(read(form, "email"));
  const password = read(form, "password");
  const fields: FieldErrors<SignInField> = {};
  if (error) fields.email = error;
  if (!password) fields.password = "auth.err.passwordMissing";
  return result({ email, password }, fields);
}

export type SignUpField = "fullName" | "email" | "password" | "accountType";
export type SignUpInput = { fullName: string; email: string; password: string; accountType: AccountType };
export function parseSignUp(form: Form): Parsed<SignUpInput, SignUpField> {
  const fullName = read(form, "fullName").trim().replace(/\s+/g, " ");
  const { email, error } = checkEmail(read(form, "email"));
  const password = read(form, "password");
  const accountType = parseAccountType(read(form, "accountType"));

  const fields: FieldErrors<SignUpField> = {};
  if (!fullName) fields.fullName = "auth.err.nameMissing";
  else if (fullName.length > NAME_MAX) fields.fullName = "auth.err.nameLong";
  if (error) fields.email = error;
  const passwordError = checkNewPassword(password);
  if (passwordError) fields.password = passwordError;
  if (!accountType) fields.accountType = "auth.err.modeMissing";

  return result({ fullName, email, password, accountType: accountType! }, fields);
}

export type ForgotField = "email";
export function parseForgot(form: Form): Parsed<{ email: string }, ForgotField> {
  const { email, error } = checkEmail(read(form, "email"));
  return result({ email }, error ? { email: error } : {});
}

export type ResetField = "password" | "confirm";
export function parseReset(form: Form): Parsed<{ password: string }, ResetField> {
  const password = read(form, "password");
  const fields: FieldErrors<ResetField> = {};
  const passwordError = checkNewPassword(password);
  if (passwordError) fields.password = passwordError;
  else if (read(form, "confirm") !== password) fields.confirm = "auth.err.passwordsDiffer";
  return result({ password }, fields);
}

// The new company (#154): name, NUI, kind of business and "VAT-registered?". The kinds are only
// stored for now (one chart template for all, notes/database.md section 5).
export const BUSINESS_KINDS = ["trade", "services", "production", "hospitality", "other"] as const;
export type BusinessKind = (typeof BUSINESS_KINDS)[number];
export const COMPANY_NAME_MAX = 160;
// A Kosovo NUI (fiscal number) has 9 digits. Spaces typed between groups are dropped.
const NUI = /^\d{9}$/;

/**
 * The months a new company can start its books in: this month first, then the 11 before it. Whoever starts in December
 * with October's bills lands in October, not in an empty December. `today` is YYYY-MM-DD in Kosovo.
 */
export function startMonths(today: string): string[] {
  const [year, month] = today.split("-").map(Number);
  return Array.from({ length: 12 }, (_, back) => new Date(Date.UTC(year, month - 1 - back, 1)).toISOString().slice(0, 7));
}
/** The month the form sent, or this month when it sent none or one that isn't in the list. */
export function startMonth(form: Form, today: string): string {
  const months = startMonths(today);
  return months.find((month) => month === read(form, "startMonth")) ?? months[0];
}

export type CompanyField = "name" | "nui" | "businessKind" | "vatRegistered";
export type CompanyInput = { name: string; nui: string; businessKind: BusinessKind; vatRegistered: boolean };
export function parseCompany(form: Form): Parsed<CompanyInput, CompanyField> {
  const name = read(form, "name").trim().replace(/\s+/g, " ");
  const nui = read(form, "nui").replace(/\s+/g, "");
  const businessKind = BUSINESS_KINDS.find((kind) => kind === read(form, "businessKind"));
  const vat = read(form, "vatRegistered");

  const fields: FieldErrors<CompanyField> = {};
  if (!name) fields.name = "company.err.nameMissing";
  else if (name.length > COMPANY_NAME_MAX) fields.name = "company.err.nameLong";
  if (!nui) fields.nui = "company.err.nuiMissing";
  else if (!NUI.test(nui)) fields.nui = "company.err.badNui";
  if (!businessKind) fields.businessKind = "company.err.kindMissing";
  if (vat !== "yes" && vat !== "no") fields.vatRegistered = "company.err.vatMissing";

  return result({ name, nui, businessKind: businessKind!, vatRegistered: vat === "yes" }, fields);
}
