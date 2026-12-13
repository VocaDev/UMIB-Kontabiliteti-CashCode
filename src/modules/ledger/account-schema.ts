// "Llogari e re" (#226): a new account in the chart. Pure, so the tests need no database.
import type { AccountType } from "./figures";
import type { ActionResult } from "./errors";

export const ACCOUNT_TYPES = ["asset", "liability", "equity", "revenue", "expense"] as const satisfies readonly AccountType[];

/** codeTaken: the company has an account with this code already (the table's unique key). */
export type AccountErrorCode = "codeTaken" | "KX006" | "signedOut" | "invalid" | "failed";

export type NewAccount = { companyId: string; code: string; nameSq: string; nameEn: string | null; type: AccountType };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

/**
 * Reads the form. The code and the Albanian name are required (the table's own checks), the English name is
 * optional, and the type is one of the five. The database decides the rest: the role and a code that is taken.
 */
export function parseNewAccount(input: unknown): ActionResult<NewAccount, "invalid"> {
  const bad = { ok: false, code: "invalid" } as const;
  if (typeof input !== "object" || input === null) return bad;
  const raw = input as Record<string, unknown>;
  const companyId = text(raw.companyId);
  const code = text(raw.code);
  const nameSq = text(raw.nameSq);
  const nameEn = text(raw.nameEn);
  const type = (ACCOUNT_TYPES as readonly unknown[]).includes(raw.type) ? (raw.type as AccountType) : null;
  if (!UUID.test(companyId) || !code || code.length > 20 || !nameSq || nameSq.length > 200 || nameEn.length > 200 || !type) return bad;
  return { ok: true, data: { companyId, code, nameSq, nameEn: nameEn || null, type } };
}
