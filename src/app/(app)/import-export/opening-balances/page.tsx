import { CompanyPage } from "@/components/business/data-page";
import { pageMetadata } from "@/components/business/i18n";
import { LinkButton, Note, PageHeader } from "@/components/business/parts";
import { ImportFlow } from "@/components/io/import-flow";
export const generateMetadata = () => pageMetadata("io.title.opening_balances");
export default function OpeningImportPage() {
  return <CompanyPage titleKey="io.title.opening_balances" render={(context, { t }) => <>
    <PageHeader title={t("io.title.opening_balances")} lede={t("io.lede.opening_balances")}>
      <LinkButton href="/import-export">{t("io.back")}</LinkButton>
    </PageHeader>
    {context.role === "owner" ? <Note>{t("io.blocked.role")}</Note> : <>
      <a download href="/templates/opening-balances.csv" className="text-link underline">{t("templates.openingDownload")}</a>
      <p className="mb-4 text-sm text-ink-2">{t("templates.openingHelp")} {t("io.opening.balanceHelp")}</p>
      <ImportFlow kind="opening_balances" companyId={context.company.id} backHref="/import-export" />
    </>}
  </>} />;
}
