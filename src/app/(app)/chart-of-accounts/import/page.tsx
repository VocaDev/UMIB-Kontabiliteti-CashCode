import { pageMetadata, serverT } from "@/components/business/i18n";
import { PageHeader } from "@/components/business/parts";
import { ImportFlow } from "@/components/io/import-flow";
import { DEMO_COMPANY_ID as COMPANY } from "@/lib/demo";

export const generateMetadata = () => pageMetadata("io.title.chart_of_accounts");

// "Importo" on Plani kontabël (#124). The actions check the user. TODO(#109): the user's company.
export default async function ChartImportPage() {
  const { t } = await serverT();
  return (
    <>
      <PageHeader title={t("io.title.chart_of_accounts")} lede={t("io.lede.chart_of_accounts")} />
      <ImportFlow kind="chart_of_accounts" companyId={COMPANY} backHref="/chart-of-accounts" />
    </>
  );
}
