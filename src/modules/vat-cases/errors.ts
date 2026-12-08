// The error codes of the VAT special cases (#217), each with a message in sq.json and en.json.
export const VAT_CASE_ERROR_CODES = [
  "signedOut", "invalid", "notAllowed", "askAccountant", "wrongAccount", "badAmount", "noPeriod", "sealed", "vatFiled",
  "alreadyPosted", "failed",
] as const;
export type VatCaseErrorCode = (typeof VAT_CASE_ERROR_CODES)[number];

export function vatCaseErrorKey(code: VatCaseErrorCode) {
  return `vatCases.error.${code}` as const;
}

// vat_case_preview's and post_vat_case's codes; anything else (KX001, a lost connection) is "failed".
const CODES: Record<string, VatCaseErrorCode> = {
  KX003: "wrongAccount", KX004: "sealed", KX005: "noPeriod", KX006: "notAllowed", KX007: "badAmount",
  KX010: "alreadyPosted", KX013: "vatFiled", KX020: "askAccountant", KX021: "invalid",
};

export function fromCaseError(error: { message?: string } | null | undefined): VatCaseErrorCode {
  const found = /\bKX\d{3}\b/.exec(error?.message ?? "")?.[0];
  return (found && CODES[found]) || "failed";
}
