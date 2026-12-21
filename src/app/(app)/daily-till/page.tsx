import { PeriodPage } from "@/components/business/data-page";
import { formatDate, pageMetadata } from "@/components/business/i18n";
import { PageHeader, Section, List, Row, Eur } from "@/components/business/parts";
import { CashCountComparison, ZReportForm } from "@/components/business/z-report-form";
import { zReportData } from "@/modules/z-reports/queries";
import { todayInKosovo } from "@/modules/invoices/payment";
import { toCents } from "@/lib/money";

export const generateMetadata = () => pageMetadata("nav.dailyTill");
export default function DailyTillPage(){
  return <PeriodPage titleKey="nav.dailyTill" render={async (context,{t})=>{
    const data=await zReportData(context);
    return <>
      <PageHeader title={t("nav.dailyTill")} lede={context.company.name} />
      {context.role!=="owner"&&<ZReportForm companyId={context.company.id} registered={context.company.vat_registered} today={todayInKosovo()} data={data} />}
      <Section title={t("ztill.days")}>
        {data.reports.length?<List>{data.reports.map(report=><Row key={report.id} aside={<Eur value={toCents(report.net_total)+toCents(report.vat_total)} />}>
          <a className="font-medium text-link underline" href={"/journal#entry-"+report.entry_id}>{formatDate(report.report_date)}</a>
          <p className="text-[13px] text-ink-2">{t("ztill.cash")} <Eur value={toCents(report.cash)} /> · {t("ztill.card")} <Eur value={toCents(report.card)} /></p>
          <CashCountComparison reported={report.cash} />
        </Row>)}</List>:<p className="text-sm text-ink-2">{t("ztill.empty")}</p>}
      </Section>
    </>;
  }} />;
}
