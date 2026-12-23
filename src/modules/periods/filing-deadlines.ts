import { nextWorkingDay, periodKey, vatDeadline, type Period } from "./calendar";

// VAT: notes/kosovo-rules.md. Payroll and WR: TAK's General Information on Taxes.
// Annual: TAK financial statements and Article 17, accounting law 06/L-032, as specified in #221.
export const FILING_DAYS = { payroll: 15, rent: 15, annualTax: "03-31", annualReport: "04-30" } as const;
export function monthlyDeadline(period: Period, kind: "vat"|"payroll"|"rent") {
  if(kind==="vat") return vatDeadline(period);
  const next=period.month===12?{year:period.year+1,month:1}:{year:period.year,month:period.month+1};
  return nextWorkingDay(periodKey(next)+"-"+FILING_DAYS[kind]);
}
export function deadlineStatus(due:string,today:string,done:boolean){
  const days=Math.max(0,(Date.parse(today)-Date.parse(due))/86400000);
  return { status:done?"done" as const:days>0?"overdue" as const:"soon" as const,days };
}
export function firstOpenMonth(periods: { month:number;status:"open"|"sealed"}[]){
  return Array.from({length:12},(_,i)=>i+1).find(month=>periods.find(p=>p.month===month)?.status!=="sealed")??null;
}
