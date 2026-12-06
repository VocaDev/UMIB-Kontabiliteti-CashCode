import { expect, it } from "vitest";
import { ledgerCanonicalText } from "./ledger-hash";

const entry = {
  companyId: "company", seq: "90071992547409993", entryNo: "RK\\|\n1",
  entryDate: "2027-01-12", description: "Përshkrim\\|\n2", prevHash: "previous",
};

it("writes the v2 header and lines with exact escaping, reversal, partner and VAT fields", () => {
  const text = ledgerCanonicalText({ ...entry, reversalOf: "reversed" }, [
    { lineNo: 1, accountCode: "1\\|\n2", debit: "900719925474099.99", credit: "0.00",
      partnerId: "partner", vatCode: "TVSH\\|\n18", vatRole: "tax" },
    { lineNo: 2, accountCode: "3", debit: "0.00", credit: "900719925474099.99",
      partnerId: null, vatCode: null, vatRole: null },
  ]);
  expect(text).toBe([
    "v2|company|90071992547409993|RK\\\\\\|\\n1|2027-01-12|Përshkrim\\\\\\|\\n2|reversed|previous",
    "L|1|1\\\\\\|\\n2|900719925474099.99|0.00|partner|TVSH\\\\\\|\\n18|tax",
    "L|2|3|0.00|900719925474099.99|-|-|-",
  ].join("\n"));
});

it("writes a dash for an absent reversal", () => {
  expect(ledgerCanonicalText({ ...entry, entryNo: "RK-1", description: "Entry" }, []))
    .toBe("v2|company|90071992547409993|RK-1|2027-01-12|Entry|-|previous");
});
