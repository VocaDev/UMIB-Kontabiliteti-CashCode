// The errors a posting can end with: the database's KX codes (notes/architecture.md, section 13)
// and the few the form and the action find first. Each one has a message `errors.<code>` in
// sq.json and en.json.

export const DB_ERRORS = ["KX001", "KX002", "KX003", "KX004", "KX005", "KX006", "KX007", "KX008", "KX009", "KX010", "KX011", "KX012", "KX013"] as const;
export const FORM_ERRORS = ["form.company", "form.request", "form.date", "form.description"] as const;

export type LedgerErrorCode = (typeof DB_ERRORS)[number] | (typeof FORM_ERRORS)[number] | "auth" | "unknown";

/** The KX code inside a database error ("KX001"), or "unknown" for any other failure. */
export function errorCodeOf(error: { message?: string } | null | undefined): LedgerErrorCode {
  const found = /KX0(?:0[1-9]|1[0-3])/.exec(error?.message ?? "");
  return (found?.[0] as LedgerErrorCode | undefined) ?? "unknown";
}
