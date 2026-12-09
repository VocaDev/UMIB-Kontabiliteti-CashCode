// Checks a VAT special case (#217) before the database, which checks all of it again.
import { fromCents, parseMoneyInput } from "../../lib/money";
import { isCaseCode, kindOf, type CaseCode } from "./cases";

const UUID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const NUI = /^\d{9}$/;

export type VatCaseInput = {
  companyId: string; vatCode: CaseCode; entryDate: string; documentNo: string; partnerName: string;
  partnerNui: string | null; reason: string | null; amount: string;
  accountId: string; counterAccountId: string; vatPaidFromId: string | null;
};
export type VatCasePost = VatCaseInput & { requestId: string };
type Parsed<T> = { ok: true; data: T } | { ok: false; code: "invalid" };

const isUuid = (value: unknown): value is string => typeof value === "string" && UUID.test(value);
const isDate = (value: unknown): value is string =>
  typeof value === "string" && DATE.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`))
  && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);
const trimmed = (value: unknown) => (typeof value === "string" ? value.trim() : "");

/**
 * One case as the form sends it. The amount is what the person typed, without VAT ("1 000,00"; never the
 * ambiguous "1.234"). A buyer's NUI only on a sale without VAT, whose reason is required; the account the
 * import VAT was paid from only on an import.
 */
export function parseVatCase(input: unknown): Parsed<VatCaseInput> {
  const record = (input ?? {}) as Record<string, unknown>;
  const { companyId, vatCode, entryDate, accountId, counterAccountId } = record;
  const documentNo = trimmed(record.documentNo);
  const partnerName = trimmed(record.partnerName);
  const partnerNui = trimmed(record.partnerNui) || null;
  const reason = trimmed(record.reason) || null;
  const vatPaidFromId = record.vatPaidFromId === "" || record.vatPaidFromId == null ? null : record.vatPaidFromId;
  const amount = typeof record.amount === "string" ? parseMoneyInput(record.amount) : { kind: "invalid" as const };
  if (!isCaseCode(vatCode) || !isUuid(companyId) || !isDate(entryDate) || !isUuid(accountId) || !isUuid(counterAccountId)
      || !documentNo || documentNo.length > 100 || !partnerName || partnerName.length > 200
      || amount.kind !== "ok" || amount.cents <= BigInt(0) || accountId === counterAccountId) {
    return { ok: false, code: "invalid" };
  }
  const kind = kindOf(vatCode);
  if ((partnerNui !== null && (kind !== "exempt" || !NUI.test(partnerNui)))
      || (kind === "exempt" && reason === null) || (reason !== null && reason.length > 300)
      || (kind === "import") !== (vatPaidFromId !== null)
      || (vatPaidFromId !== null && (!isUuid(vatPaidFromId) || vatPaidFromId === accountId || vatPaidFromId === counterAccountId))) {
    return { ok: false, code: "invalid" };
  }
  return { ok: true, data: {
    companyId, vatCode, entryDate, documentNo, partnerName, partnerNui, reason, amount: fromCents(amount.cents),
    accountId, counterAccountId, vatPaidFromId,
  } };
}

/** A case to post: the same, with the screen's request id, so a double click posts once. */
export function parseVatCasePost(input: unknown): Parsed<VatCasePost> {
  const parsed = parseVatCase(input);
  const requestId = ((input ?? {}) as Record<string, unknown>).requestId;
  if (!parsed.ok || !isUuid(requestId)) return { ok: false, code: "invalid" };
  return { ok: true, data: { ...parsed.data, requestId } };
}
