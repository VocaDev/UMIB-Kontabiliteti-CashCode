import type { PeriodContext } from "../periods/queries";
import { firstOpenMonth } from "../periods/filing-deadlines";

type StatementRow={kind:string;code:string|null;name_sq:string|null;name_en:string|null;amount:string;prior_amount:string};
type Gap={kind:string;month?:number};
function statementRows(value: unknown): StatementRow[] {
  if (!Array.isArray(value) || value.some((row) => !row || typeof row.kind !== "string" ||
      (typeof row.name_sq !== "string" && !(row.kind === "result" && row.name_sq === null)) || typeof row.amount !== "string" || typeof row.prior_amount !== "string")) {
    throw new Error("Invalid annual statement response");
  }
  return value as StatementRow[];
}
export async function getYearChecklist(context:PeriodContext){
  const {db,company,period,periods}=context,year=period.year;
  const params={p_company_id:company.id,p_year:year};
  const [check,income,balance]=await Promise.all([
    db.rpc("year_close_check",params),
    db.rpc("year_income_statement",params).select("kind,code,name_sq,name_en,amount::text,prior_amount::text"),
    db.rpc("year_balance_sheet",params).select("kind,code,name_sq,name_en,amount::text,prior_amount::text"),
  ]);
  if(check.error||income.error||balance.error)throw check.error??income.error??balance.error;
  if(!Array.isArray(check.data?.blockers)||!Array.isArray(check.data?.warnings))throw new Error("Missing year checklist");
  const gaps=[...check.data.blockers,...check.data.warnings] as Gap[];
  const first=(kind:string)=>gaps.filter(g=>g.kind===kind&&typeof g.month==="number").map(g=>g.month!).sort((a,b)=>a-b)[0]??null;
  return {year,income:statementRows(income.data),balance:statementRows(balance.data),items:[
    {kind:"months" as const,month:firstOpenMonth(periods.filter(p=>p.year===year)),href:"/month"},
    {kind:"vat" as const,month:first("vat"),href:"/month"},
    {kind:"depreciation" as const,month:first("depreciation"),href:"/equipment"},
    {kind:"payroll" as const,month:first("payroll"),href:"/salaries"},
  ]};
}
