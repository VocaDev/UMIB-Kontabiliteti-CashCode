import { readRows } from "../../lib/supabase/read";
import { toCents } from "../../lib/money";
import { listEmployees } from "../payroll/queries";
import { settleVat } from "../vat/return";
import { firstRealMonth,periodStart,periodEnd,periodKey } from "./calendar";
import { monthlyDeadline,FILING_DAYS } from "./filing-deadlines";
import type { PeriodContext } from "./queries";

type Filing = {kind:"vat"|"payroll"|"rent"|"annualTax"|"annualReport";date:string;period?:string;href:string; amount:bigint|null;filed:boolean;known:boolean};
export async function getFilings(context:PeriodContext):Promise<Filing[]> {
  const {db,company,period,periods}=context;
  const [returns,employees,payroll,rentAccount,added,firstEntry]=await Promise.all([
    readRows<{period_id:string;vat_due:string;credit_before:string}>((from,to)=>db.from("vat_returns").select("period_id,vat_due::text,credit_before::text").eq("company_id",company.id).order("period_id").range(from,to)),
    listEmployees(db,company.id),
    readRows<{period_id:string;wage_tax_total:string}>((from,to)=>db.from("payroll_runs").select("period_id,wage_tax_total::text").eq("company_id",company.id).order("period_id").range(from,to)),
    db.from("accounts").select("id").eq("company_id",company.id).eq("code","6020").maybeSingle(),
    db.from("companies").select("created_at").eq("id",company.id).single(),
    db.from("journal_entries").select("entry_date").eq("company_id",company.id).neq("source","opening").order("entry_date").limit(1).maybeSingle(),
  ]);
  if(rentAccount.error)throw rentAccount.error;
  if(added.error)throw added.error;
  if(firstEntry.error)throw firstEntry.error;
  // The months before the company started are nobody's late return.
  const start=firstRealMonth(added.data.created_at,firstEntry.data?.entry_date??null);
  const yearPeriods=periods.filter(p=>p.year===period.year&&periodKey(p)>=start);
  const rent=rentAccount.data?await readRows<{period_id:string;debit:string;credit:string}>((from,to)=>db.from("account_balances").select("period_id,debit::text,credit::text").eq("company_id",company.id).eq("account_id",rentAccount.data!.id).order("period_id").range(from,to)):[];
  const result:Filing[]=[];
  for(const p of yearPeriods){
    const key=periodKey(p);const vat=returns.find(r=>r.period_id===p.id);
    if(company.vat_registered)result.push({kind:"vat",date:monthlyDeadline(p,"vat"),period:key,href:"/month",amount:vat?settleVat(toCents(vat.vat_due),toCents(vat.credit_before)).toPay:null,filed:!!vat,known:true});
    if(employees.some(e=>e.startDate<=periodEnd(p)&&(!e.endDate||e.endDate>=periodStart(p)))){
      const run=payroll.find(r=>r.period_id===p.id);
      result.push({kind:"payroll",date:monthlyDeadline(p,"payroll"),period:key,href:"/salaries",amount:run?toCents(run.wage_tax_total):null,filed:false,known:false});
    }
    if(rent.some(r=>r.period_id===p.id&&toCents(r.debit)>toCents(r.credit)))result.push({kind:"rent",date:monthlyDeadline(p,"rent"),period:key,href:"/expenses",amount:null,filed:false,known:false});
  }
  result.push({kind:"annualTax",date:(period.year+1)+"-"+FILING_DAYS.annualTax,href:"/year-end",amount:null,filed:false,known:false},
    {kind:"annualReport",date:(period.year+1)+"-"+FILING_DAYS.annualReport,href:"/year-end",amount:null,filed:false,known:false});
  return result.sort((a,b)=>a.date.localeCompare(b.date));
}
