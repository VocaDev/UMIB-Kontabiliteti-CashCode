import {expect,it} from "vitest";
import {workloadBadges} from "./real-badges";
import type {FirmWorkload} from "../../modules/tenancy/queries";
const a:FirmWorkload={company_id:"a",company_name:"A",role:"admin",drafts_waiting:2,bank_lines_open:3,documents_open:4,requests_open:1,months_open_before:0,next_vat_date:"2026-12-20",vat_days_left:0};
it("sums real client office counts and uses only the selected client's bank and VAT data",()=>{
 expect(workloadBadges([a,{...a,company_id:"b",bank_lines_open:9,vat_days_left:3}],"a")).toEqual({clients:2,approve:4,documents:8,reconciliation:3,vat:"today"});
 expect(workloadBadges([],"a")).toEqual({clients:0,approve:0,documents:0,reconciliation:undefined,vat:undefined});
});
