import { toCents } from "../../lib/money";
import type { ImportRow, ImportError } from "./types";

export function openingErrors(rows: ImportRow[], accounts: ReadonlySet<string>, partners: ReadonlySet<string>): ImportError[] {
  const errors: ImportError[] = [];
  let debit = BigInt(0), credit = BigInt(0);
  for (const { rowNo, fields } of rows) {
    if (!accounts.has(fields.code ?? "")) errors.push({ rowNo, code: "unknown_opening_account", field: "code", raw: { code: fields.code ?? "" } });
    if (fields.partner_nui && !partners.has(fields.partner_nui)) errors.push({ rowNo, code: "unknown_opening_partner", field: "partner_nui", raw: { partner_nui: fields.partner_nui } });
    debit += toCents(fields.debit ?? "0");
    credit += toCents(fields.credit ?? "0");
  }
  if (debit !== credit) errors.push({ rowNo: 0, code: "unbalanced_opening", field: null, raw: null });
  return errors;
}
