import { PeriodPage } from "@/components/business/data-page";
import { PageHeader,List,Row,Eur,Note } from "@/components/business/parts";
import { formatDate,pageMetadata } from "@/components/business/i18n";
import { FilingLink } from "@/components/business/filing-link";
import { getFilings } from "@/modules/periods/filing-queries";
import { deadlineStatus } from "@/modules/periods/filing-deadlines";
import { todayInKosovo } from "@/modules/invoices/payment";

export const generateMetadata=()=>pageMetadata("nav.deadlines");
export default function DeadlinesPage(){
  return <PeriodPage titleKey="nav.deadlines" render={async(ctx,{t})=>{
    const rows=await getFilings(ctx);
    const today=todayInKosovo();
    return <><PageHeader title={t("nav.deadlines")} lede={ctx.company.name+" · "+ctx.period.year} />
      <Note>{t("filing.known")}</Note>
      <List>{rows.map(row=>{
        const status=deadlineStatus(row.date,today,row.filed);
        return <Row key={row.kind+row.date} aside={<div className="text-right">
          <p>{t(`filing.${status.status}`,{days:status.days})}</p>{row.amount!==null&&<Eur value={row.amount}/>}
        </div>}>
          <p className="font-medium">{t(`filing.${row.kind}`)}</p>
          <p>{formatDate(row.date)}</p>
          {!row.known&&<p className="text-sm text-ink-2">{t("filing.unconfirmed")}</p>}
          <FilingLink href={row.href} period={row.period} label={t("filing.open")}/>
        </Row>;
      })}</List>
    </>;
  }}/>;
}
