import { expect,it,vi } from "vitest";
import { resolveCompany } from "./queries";
import { saveCompanySettings } from "./settings-actions";
vi.mock("next/cache",()=>({revalidatePath:vi.fn()}));
vi.mock("./queries",()=>({resolveCompany:vi.fn(),getBusinessSession:vi.fn()}));
vi.mock("../../components/shell/server",()=>({readMode:vi.fn()}));
it("refuses accountants and a different company before changing any data",async()=>{
 const from=vi.fn();
 const form=new FormData();form.set("name","Changed");
 for(const role of ["admin","accountant"] as const){
   vi.mocked(resolveCompany).mockResolvedValue({status:"ready",company:{id:"company-a"},role,db:{from},memberships:[]} as never);
   expect(await saveCompanySettings(role==="admin"?"company-b":"company-a",form)).toBe("forbidden");
 }
 expect(from).not.toHaveBeenCalled();
});

