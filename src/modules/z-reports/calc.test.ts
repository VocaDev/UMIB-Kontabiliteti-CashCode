import { expect,it } from "vitest";
import { zPreview, type ZInput } from "./calc";
const rates=[{code:"standard",rate:"18.00",valid_from:"2015-09-01",valid_to:null},{code:"reduced",rate:"8.00",valid_from:"2015-09-01",valid_to:null}];
const input:ZInput={date:"2026-12-20",cash:"118.00",card:"54.00",revenueId:"rev",sales:[{rate_code:"standard",gross:"118.00"},{rate_code:"reduced",gross:"54.00"}]};
it("matches the RPC VAT rounding and balances the debit and credit",()=>{
  expect(zPreview(input,true,rates)).toMatchObject({gross:BigInt(17200),net:BigInt(15000),vat:BigInt(2200),balanced:true});
  expect(zPreview({...input,card:"53.99"},true,rates)?.balanced).toBe(false);
  expect(zPreview({...input,sales:[...input.sales,input.sales[0]]},true,rates)).toBeNull();
  expect(zPreview(input,false,rates)).toBeNull();
});
