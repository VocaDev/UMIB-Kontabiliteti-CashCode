import { PeriodPage } from "@/components/business/data-page";
import { PageHeader,Eur,Note } from "@/components/business/parts";
import { formatDate,pageMetadata } from "@/components/business/i18n";
import { ListCell,ListRow,ListTable,StatusTag } from "@/components/ui";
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
      <div className="mt-4"><ListTable columns="minmax(0,1fr) 7rem 11rem 8rem 4rem"
        heads={[t("export.description"),t("firm.requests.due"),t("ceo.invoices.status"),{label:t("export.statement.amount"),right:true},""]}>{rows.map(row=>{
        const status=deadlineStatus(row.date,today,row.filed);
        // Kontix can't see a filing it doesn't record, so that one is a warning and not a fact.
        const tone=status.status==="done"?"ok":status.status==="soon"?"neutral":row.known?"bad":"warn";
        return <ListRow key={row.kind+row.date}>
          <ListCell kind="title"><span>{t(`filing.${row.kind}`)}</span>
            {!row.known&&<span className="block text-[13px] font-normal text-ink-2">{t("filing.unconfirmed")}</span>}</ListCell>
          <ListCell className={tone==="bad"?"font-medium text-bad!":""}>{formatDate(row.date)}</ListCell>
          <ListCell><StatusTag tone={tone}>{t(`filing.${status.status}`,{days:status.days})}</StatusTag></ListCell>
          <ListCell kind="money">{row.amount!==null&&<Eur value={row.amount}/>}</ListCell>
          <ListCell kind="link"><FilingLink href={row.href} period={row.period} label={t("filing.open")}/></ListCell>
        </ListRow>;
      })}</ListTable></div>
    </>;
  }}/>;
}
