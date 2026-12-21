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
