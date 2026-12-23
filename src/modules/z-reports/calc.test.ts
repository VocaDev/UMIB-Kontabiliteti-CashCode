import { describe, expect, it } from "vitest";
import { readTotals, zPreview, type ZInput } from "./calc";
const rates=[{code:"standard",rate:"18.00",valid_from:"2015-09-01",valid_to:null},{code:"reduced",rate:"8.00",valid_from:"2015-09-01",valid_to:null}];
const input:ZInput={date:"2026-12-20",cash:"118.00",card:"54.00",revenueId:"rev",sales:[{rate_code:"standard",gross:"118.00"},{rate_code:"reduced",gross:"54.00"}]};
it("matches the RPC VAT rounding and balances the debit and credit",()=>{
  expect(zPreview(input,true,rates)).toMatchObject({gross:BigInt(17200),net:BigInt(15000),vat:BigInt(2200),balanced:true});
  expect(zPreview({...input,card:"53.99"},true,rates)?.balanced).toBe(false);
  expect(zPreview({...input,sales:[...input.sales,input.sales[0]]},true,rates)).toBeNull();
  expect(zPreview(input,false,rates)).toBeNull();
});

describe("readTotals", () => {
  const rates = [{ code: "standard", rate: "18.00", valid_from: "2015-09-01", valid_to: null }, { code: "reduced", rate: "8.00", valid_from: "2015-09-01", valid_to: null },
    { code: "zero", rate: "0.00", valid_from: "2015-09-01", valid_to: null }, { code: "exempt", rate: "0.00", valid_from: "2015-09-01", valid_to: null }];

  it("puts what the AI read under the code of its rate on that day", () => {
    const totals = [{ vat_rate: "18", gross: "590.00" }, { vat_rate: "8", gross: "108.00" }];
    expect(readTotals(totals, "698.00", "2026-10-09", true, rates)).toEqual({ standard: "590.00", reduced: "108.00" });
    expect(readTotals(totals, "698.00", "2010-01-01", true, rates)).toEqual({});
    expect(readTotals(totals, "698.00", "2026-10-09", false, rates)).toEqual({ none: "698.00" });
  });

  it("leaves empty what is unclear: 0% is two codes, an unknown rate, a bad amount, nothing read", () => {
    const unclear = [{ vat_rate: "0", gross: "10.00" }, { vat_rate: "7", gross: "10.00" }, { vat_rate: "18", gross: "1.234,00" }, { vat_rate: "8", gross: "0.00" }];
    expect(readTotals(unclear, "x", "2026-10-09", true, rates)).toEqual({});
    expect(readTotals(null, null, "2026-10-09", true, rates)).toEqual({});
    expect(readTotals(null, null, "2026-10-09", false, rates)).toEqual({});
  });
});
