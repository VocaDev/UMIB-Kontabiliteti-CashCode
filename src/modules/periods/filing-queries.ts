import { readRows } from "../../lib/supabase/read";
import { toCents } from "../../lib/money";
import { getRentRows,withheldTotal } from "../ledger/rent-queries";
import { listEmployees } from "../payroll/queries";
import { quarterDays } from "../quarter/calc";
import { getQuarterReturns,getTaxStatus } from "../quarter/queries";
import { settleVat } from "../vat/return";
import { periodStart,periodEnd,periodKey } from "./calendar";
import { monthlyDeadline,FILING_DAYS } from "./filing-deadlines";
import { getFirstRealMonth } from "./start";
import type { PeriodContext } from "./queries";

type Filing = {kind:"vat"|"payroll"|"rent"|"quarterTax"|"quarterBooks"|"annualTax"|"annualReport";date:string;period?:string;href:string; amount:bigint|null;filed:boolean;known:boolean};
export async function getFilings(context:PeriodContext):Promise<Filing[]> {
  const {db,company,period,periods}=context;
  const [returns,employees,payroll,rents,start,status,quarters]=await Promise.all([
    readRows<{period_id:string;vat_due:string;credit_before:string}>((from,to)=>db.from("vat_returns").select("period_id,vat_due::text,credit_before::text").eq("company_id",company.id).order("period_id").range(from,to)),
    listEmployees(db,company.id),
    readRows<{period_id:string;wage_tax_total:string}>((from,to)=>db.from("payroll_runs").select("period_id,wage_tax_total::text").eq("company_id",company.id).order("period_id").range(from,to)),
    getRentRows(context,period.year+"-01-01",period.year+"-12-31"),
    getFirstRealMonth(db,company.id),
    getTaxStatus(context),
    getQuarterReturns(context),
  ]);
  // The months before the company started are nobody's late return.
  const yearPeriods=periods.filter(p=>p.year===period.year&&periodKey(p)>=start);
  const result:Filing[]=[];
  for(const p of yearPeriods){
    const key=periodKey(p);const vat=returns.find(r=>r.period_id===p.id);
    if(company.vat_registered)result.push({kind:"vat",date:monthlyDeadline(p,"vat"),period:key,href:"/month",amount:vat?settleVat(toCents(vat.vat_due),toCents(vat.credit_before)).toPay:null,filed:!!vat,known:true});
    if(employees.some(e=>e.startDate<=periodEnd(p)&&(!e.endDate||e.endDate>=periodStart(p)))){
      const run=payroll.find(r=>r.period_id===p.id);
      result.push({kind:"payroll",date:monthlyDeadline(p,"payroll"),period:key,href:"/salaries",amount:run?toCents(run.wage_tax_total):null,filed:false,known:false});
    }
    // A month whose landlords are all exempt has no WR. The amount shows once every rent of the month is answered.
    const rent=rents.filter(r=>r.periodId===p.id&&r.state!=="exempt");
    if(rent.length)result.push({kind:"rent",date:monthlyDeadline(p,"rent"),period:key,href:"/month",amount:rent.some(r=>r.state==="open")?null:withheldTotal(rent),filed:false,known:false});
  }
  // The quarter of a small business, and the books of one without VAT (#392).
  for(const p of yearPeriods.filter(p=>p.month%3===0)){
    const {quarter,dueDate:date}=quarterDays(p);const base={date,period:periodKey(p),href:"/month"};
    const done=quarters.find(q=>q.year===p.year&&q.quarter===quarter);
    if(status.small)result.push({...base,kind:"quarterTax",amount:done?done.tax+done.pension:null,filed:!!done,known:true});
    if(!company.vat_registered)result.push({...base,kind:"quarterBooks",amount:null,filed:false,known:false});
  }
  result.push({kind:"annualTax",date:(period.year+1)+"-"+FILING_DAYS.annualTax,href:"/year-end",amount:null,filed:false,known:false},
    {kind:"annualReport",date:(period.year+1)+"-"+FILING_DAYS.annualReport,href:"/year-end",amount:null,filed:false,known:false});
  return result.sort((a,b)=>a.date.localeCompare(b.date));
}
