import { PeriodPage } from "@/components/business/data-page";
import { PageHeader,List,Row,Section,Eur } from "@/components/business/parts";
import { pageMetadata } from "@/components/business/i18n";
import { FilingLink,PrintYear } from "@/components/business/filing-link";
import { getYearChecklist } from "@/modules/reports/year-checklist";
import { periodKey } from "@/modules/periods/calendar";
import { toCents } from "@/lib/money";
export const generateMetadata=()=>pageMetadata("nav.yearEnd");
export default function YearEndPage(){
  return <PeriodPage titleKey="nav.yearEnd" render={async(ctx,{t,lang})=>{
    const data=await getYearChecklist(ctx);
    return <>
      <style>{`@media print{#sidebar,.shell-top,.shell-mode-switch,.shell-scrim{display:none!important}.shell-main,.shell-page{margin:0!important;padding:0!important;width:100%!important}button{display:none!important}}`}</style>
      <PageHeader title={t("nav.yearEnd")} lede={ctx.company.name+" · "+data.year}><PrintYear label={t("filing.print")}/></PageHeader>
      <Section title={t("filing.checklist")}><List>{data.items.map(item=><Row key={item.kind} aside={item.month===null?t("filing.done"):t("filing.missing")}>
        <p className="font-medium">{t(`filing.check.${item.kind}`)}</p>
        {item.month!==null&&<FilingLink href={item.href} period={periodKey({year:data.year,month:item.month})} label={t(`month.${item.month}` as Parameters<typeof t>[0])}/>}
      </Row>)}</List></Section>
      {([{title:t("ceo.reports.income"),rows:data.income},{title:t("ceo.reports.balance"),rows:data.balance}]).map(sheet=>
        <Section title={sheet.title} key={sheet.title}><List>{sheet.rows.map((row,i)=><Row key={row.kind+row.code+i} aside={<div className="text-right"><Eur value={toCents(row.amount)}/><p className="text-xs text-ink-2">{data.year-1}: <Eur value={toCents(row.prior_amount)}/></p></div>}>
          {row.code ? `${row.code} · ` : ""}{row.kind === "result" ? t("export.statement.profit") : lang==="sq"?row.name_sq:row.name_en??row.name_sq}
        </Row>)}</List></Section>)}
    </>;
  }}/>;
}
