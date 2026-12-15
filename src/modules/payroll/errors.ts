// The error codes of the payroll actions (#215), each with a message in sq.json and en.json.
export const PAYROLL_ERROR_CODES = [
  "signedOut", "invalid", "notAllowed", "notFound", "alreadyPosted", "sealed", "nobodyToPay", "accountMissing", "failed",
] as const;
export type PayrollErrorCode = (typeof PAYROLL_ERROR_CODES)[number];

export function payrollErrorKey(code: PayrollErrorCode) {
  return `payroll.error.${code}` as const;
}

// post_payroll's codes; anything else (KX001, a lost connection) is "failed".
const POST_CODES: Record<string, PayrollErrorCode> = {
  KX003: "accountMissing", KX004: "sealed", KX006: "notAllowed", KX007: "nobodyToPay", KX010: "alreadyPosted",
};

export function fromPostError(error: { message?: string } | null | undefined): PayrollErrorCode {
  const found = /\bKX\d{3}\b/.exec(error?.message ?? "")?.[0];
  return (found && POST_CODES[found]) || "failed";
}

/** RLS refuses the owner (42501); a check constraint (23514) is a bad input the schema let through. */
export const fromWriteError = (code: string | undefined): PayrollErrorCode =>
  code === "42501" ? "notAllowed" : code === "23514" ? "invalid" : "failed";
