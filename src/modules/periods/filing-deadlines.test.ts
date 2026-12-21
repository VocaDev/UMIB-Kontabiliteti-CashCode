import { expect,it } from "vitest";
import {deadlineStatus,firstOpenMonth,monthlyDeadline} from "./filing-deadlines";
it("uses filing deadlines across year boundaries and exact overdue days",()=>{
 expect(monthlyDeadline({year:2026,month:12},"vat")).toBe("2027-01-20");
 expect(monthlyDeadline({year:2026,month:12},"rent")).toBe("2027-01-15");
 expect(deadlineStatus("2026-11-20","2026-12-02",false)).toEqual({status:"overdue",days:12});
 expect(deadlineStatus("2026-11-20","2026-12-02",true).status).toBe("done");
});
it("links the first open or missing month, irrespective of input order",()=>{
 expect(firstOpenMonth([{month:3,status:"sealed"},{month:1,status:"sealed"},{month:2,status:"open"}])).toBe(2);
 expect(firstOpenMonth([{month:1,status:"sealed"},{month:3,status:"sealed"}])).toBe(2);
 expect(firstOpenMonth(Array.from({length:12},(_,i)=>({month:i+1,status:"sealed" as const})))).toBeNull();
});
