import { describe, expect, it } from "vitest";
import { currentStep, filingErrorCode, firstStep, nonZero, parseFiling, parsePreview, settleVat } from "./return";

const PERIOD = "11111111-1111-4111-8111-111111111111";
// The example of #186's contract: October with a sale at 18%, electricity at 8% and a supplier without a NUI.
const raw = {
  period_id: PERIOD, year: 2026, month: 10,
  sales: { c9: "0.00", c12: "100.00", k1: "18.00", c30: "18.00" },
  purchases: { c31: "0.00", c45: "50.00", k1: "4.00", k2: "4.00", c67: "5.80" },
  sales_vat: "18.00", purchase_vat: "5.80", vat_due: "12.20",
  credit_before: "10.00", to_pay: "2.20", credit_left: "0.00", credit_waits_for: null,
  problems: [{ problem: "missing_supplier_nui", entry_id: "e1", entry_date: "2026-10-15", document_no: "RK-2026-0003", partner_name: "Furnitori pa NUI" }],
  month_ended: true, filed: false, edi_ref: null, filed_at: null, filed_by: null, ready: false,
};

describe("parsePreview", () => {
  it("reads the totals, the boxes and the problems of #186's contract", () => {
    expect(parsePreview(raw)).toEqual({
      periodId: PERIOD, salesVat: "18.00", purchaseVat: "5.80", vatDue: "12.20",
      creditBefore: "10.00", toPay: "2.20", creditLeft: "0.00", creditWaitsFor: null,
      sales: raw.sales, purchases: raw.purchases,
      problems: [{ problem: "missing_supplier_nui", entryId: "e1", entryDate: "2026-10-15", documentNo: "RK-2026-0003", partnerName: "Furnitori pa NUI" }],
      monthEnded: true, filed: false, ediRef: null, filedAt: null, ready: false,
    });
  });

  it("takes a VAT credit (below zero) and refuses an amount that isn't text with two decimals", () => {
    expect(parsePreview({ ...raw, vat_due: "-3.50" })?.vatDue).toBe("-3.50");
    expect(parsePreview({ ...raw, vat_due: 12.2 })).toBeNull();
    expect(parsePreview({ ...raw, to_pay: undefined })).toBeNull();
    expect(parsePreview({ ...raw, credit_waits_for: "2026-09" })?.creditWaitsFor).toBe("2026-09");
    expect(parsePreview({ ...raw, credit_waits_for: "shtator" })?.creditWaitsFor).toBeNull();
    expect(parsePreview({ ...raw, sales: { c30: "18.001" } })).toBeNull();
    expect(parsePreview({ ...raw, problems: undefined })).toBeNull();
    expect(parsePreview(null)).toBeNull();
  });
});

describe("settleVat (#384)", () => {
  const settle = (result: number, before: number) => {
    const { toPay, creditLeft } = settleVat(BigInt(result), BigInt(before));
    return [Number(toPay), Number(creditLeft)];
  };
  it("uses the credit first, asks only for the rest, and carries on what is left", () => {
    expect(settle(5400, 3600)).toEqual([1800, 0]); // 54.00 - 36.00 = 18.00
    expect(settle(12732, 36000)).toEqual([0, 23268]); // 360.00 - 127.32 = 232.68
    expect(settle(-6400, 3600)).toEqual([0, 10000]); // two credit months: 36.00 + 64.00
    expect(settle(3600, 3600)).toEqual([0, 0]);
    expect(settle(5400, 0)).toEqual([5400, 0]);
  });
});

describe("firstStep", () => {
  it("stays on step 1 while a problem is left or the month is running, goes to 2 when ready, and knows a filed month", () => {
    expect(firstStep({ filed: false, monthEnded: true, problems: [{} as never] })).toBe(1);
    expect(firstStep({ filed: false, monthEnded: false, problems: [] })).toBe(1);
    expect(firstStep({ filed: false, monthEnded: true, problems: [] })).toBe(2);
    expect(firstStep({ filed: true, monthEnded: true, problems: [] })).toBe("filed");
  });
});

describe("currentStep (B18)", () => {
  const ready = { filed: false, monthEnded: true, problems: [] };
  it("keeps the step the owner reached while the books stay ready", () => {
    expect(currentStep(ready, 4)).toBe(4);
    expect(currentStep(ready, 3)).toBe(3);
  });
  it("shows the month as filed once the refreshed preview says so, instead of the form of step 4", () => {
    expect(currentStep({ ...ready, filed: true }, 4)).toBe("filed");
  });
  it("goes back to step 1 when a problem appeared in the meantime", () => {
    expect(currentStep({ ...ready, problems: [{} as never] }, 4)).toBe(1);
  });
});

describe("nonZero", () => {
  it("keeps the boxes that aren't zero, in order", () => {
    expect(nonZero(raw.purchases)).toEqual([["c45", "50.00"], ["k1", "4.00"], ["k2", "4.00"], ["c67", "5.80"]]);
  });
});

describe("parseFiling", () => {
  it("trims the EDI number, needs one (KX016) and refuses a bad month or one too long", () => {
    expect(parseFiling({ periodId: PERIOD, ediRef: "  EDI-2026-10-778  " })).toEqual({ ok: true, data: { periodId: PERIOD, ediRef: "EDI-2026-10-778" } });
    for (const ediRef of ["", "   ", undefined]) expect(parseFiling({ periodId: PERIOD, ediRef })).toEqual({ ok: false, code: "KX016" });
    expect(parseFiling({ periodId: "october", ediRef: "x" })).toEqual({ ok: false, code: "invalid" });
    expect(parseFiling({ periodId: PERIOD, ediRef: "x".repeat(101) })).toEqual({ ok: false, code: "invalid" });
  });
});

describe("filingErrorCode", () => {
  it("passes on file_vat_return's codes and hides any other text", () => {
    for (const code of ["KX006", "KX009", "KX010", "KX016", "KX017"]) expect(filingErrorCode({ message: code })).toBe(code);
    expect(filingErrorCode({ message: "permission denied for function file_vat_return" })).toBe("failed");
  });
});
