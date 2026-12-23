import { expect,it } from "vitest";
import { settingsChanges } from "./settings";
const current={name:"A",nui:"123456789",vat_registered:true,business_kind:"trade"};
it("allows changing a name but refuses changing the NUI or VAT after posting",()=>{
  const form=new FormData();form.set("name","A updated");form.set("nui",current.nui);
  expect(settingsChanges(form,current,true)).toEqual({ok:true,data:{name:"A updated",business_kind:"trade"}});
  form.set("nui","123456780");expect(settingsChanges(form,current,true)).toEqual({ok:false,code:"locked"});
  expect(settingsChanges(form,current,false)).toMatchObject({ok:true,data:{nui:"123456780"}});
  form.set("nui",current.nui);form.set("vat","no");expect(settingsChanges(form,current,true)).toEqual({ok:false,code:"locked"});
});
it("takes the address and the VAT number at any time, for the invoices",()=>{
  const form=new FormData();form.set("name","A");form.set("address"," Rr. Çamëria 5,  Mitrovicë ");form.set("vatNumber","330 123 456");
  expect(settingsChanges(form,current,true)).toEqual({ok:true,data:{name:"A",business_kind:"trade",address:"Rr. Çamëria 5, Mitrovicë",vat_number:"330123456"}});
  form.set("vatNumber","");form.set("address","");
  expect(settingsChanges(form,current,true)).toMatchObject({ok:true,data:{address:null,vat_number:null}});
  form.set("vatNumber","123");expect(settingsChanges(form,current,true)).toEqual({ok:false,code:"invalid"});
  // The database refuses a VAT number on a company that isn't registered, so none is sent.
  const unregistered={...current,vat_registered:false};form.set("vatNumber","330123456");
  expect(settingsChanges(form,unregistered,true)).toEqual({ok:true,data:{name:"A",business_kind:"trade",address:null}});
});
it("takes the legal form and how the profit tax is paid, at any time (#392)",()=>{
  const form=new FormData();form.set("name","A");form.set("legalForm","individual");form.set("taxRegime","small");
  expect(settingsChanges(form,current,true)).toEqual({ok:true,data:{name:"A",business_kind:"trade",legal_form:"individual",tax_regime:"small"}});
  form.set("taxRegime","none");expect(settingsChanges(form,current,true)).toEqual({ok:false,code:"invalid"});
});
