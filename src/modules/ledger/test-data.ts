// Shared fixtures for the ledger tests. Not part of the public API.
import type { VatCodeRow, VatRateRow } from "./build-lines";

export const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

export const COMPANY = uid(1);
export const EXPENSE = uid(10);
export const REVENUE = uid(11);
export const OTHER_EXPENSE = uid(12);
export const CASH = uid(20);
export const BANK = uid(21);
export const PAYABLES = uid(22);
export const RECEIVABLES = uid(23);
export const VAT_IN = uid(24);
export const VAT_OUT = uid(25);
export const PARTNER = uid(30);
export const IN_18 = uid(40);
export const IN_8 = uid(41);
export const OUT_18 = uid(42);
export const NO_VAT = uid(43);

export const POSTING_ROWS = [
  { purpose: "cash", account_id: CASH },
  { purpose: "bank", account_id: BANK },
  { purpose: "payables", account_id: PAYABLES },
  { purpose: "receivables", account_id: RECEIVABLES },
  { purpose: "vat_input", account_id: VAT_IN },
  { purpose: "vat_output", account_id: VAT_OUT },
];

export const VAT_CODES: VatCodeRow[] = [
  { id: IN_18, kind: "input", vat_rate_code: "standard" },
  { id: IN_8, kind: "input", vat_rate_code: "reduced" },
  { id: OUT_18, kind: "output", vat_rate_code: "standard" },
  { id: NO_VAT, kind: "input", vat_rate_code: "exempt" },
];

// PostgREST sends numeric(5,2) as a JSON number, so the rates are numbers here too.
export const VAT_RATES: VatRateRow[] = [
  { code: "standard", rate: 18, valid_from: "2015-09-01", valid_to: null },
  { code: "reduced", rate: 8, valid_from: "2015-09-01", valid_to: null },
  { code: "exempt", rate: 0, valid_from: "2015-09-01", valid_to: null },
];
