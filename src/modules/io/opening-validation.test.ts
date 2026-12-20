import { expect, it } from "vitest";
import { openingErrors } from "./opening-validation";
const accounts = new Set(["2610", "3100"]);
const partners = new Set<string>();
it("validates balanced rows and identifies the exact invalid source line", () => {
  const rows = [{ rowNo: 2, fields: { code: "2610", debit: "5000.00", credit: "0.00" } },
    { rowNo: 3, fields: { code: "3100", debit: "0.00", credit: "5000.00" } }];
  expect(openingErrors(rows, accounts, partners)).toEqual([]);
  expect(openingErrors([...rows, { rowNo: 9, fields: { code: "9999", debit: "1.00", credit: "0.00", partner_nui: "811000000" } }], accounts, partners)).toMatchObject([
    { rowNo: 9, code: "unknown_opening_account" }, { rowNo: 9, code: "unknown_opening_partner" }, { rowNo: 0, code: "unbalanced_opening" },
  ]);
});
