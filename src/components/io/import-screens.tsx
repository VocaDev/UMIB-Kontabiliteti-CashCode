// "Importo ekstraktin" on Banka and "Importo" on Plani kontabël (#124), for the signed-in
// user's company. Importing is for admins and accountants (the database refuses everyone else).
import { CompanyPage } from "@/components/business/data-page";
import { LinkButton, Note, PageHeader } from "@/components/business/parts";
import { getBankAccounts } from "@/modules/io";
import { ImportFlow } from "./import-flow";

export function BankImportScreen() {
  return <CompanyPage titleKey="io.title.bank_statement" render={async (context, { t }) => {
    const accounts = context.role === "owner" ? [] : await getBankAccounts(context);
    return (
      <>
        <PageHeader title={t("io.title.bank_statement")} lede={t("io.lede.bank_statement")}>
          <LinkButton href="/business-bank">{t("io.back")}</LinkButton>
        </PageHeader>
        {context.role === "owner" ? <Note tone="warn">{t("io.blocked.role")}</Note>
          : !accounts.length ? <Note tone="warn">{t("io.noBankAccount")}</Note>
          : <ImportFlow key={context.company.id} kind="bank_statement" companyId={context.company.id} bankAccounts={accounts} backHref="/business-bank" />}
      </>
    );
  }} />;
}

export function ChartImportScreen() {
  return <CompanyPage titleKey="io.title.chart_of_accounts" render={async (context, { t }) => (
    <>
      <PageHeader title={t("io.title.chart_of_accounts")} lede={t("io.lede.chart_of_accounts")}>
        <LinkButton href="/chart-of-accounts">{t("io.back")}</LinkButton>
      </PageHeader>
      {context.role === "owner" ? <Note tone="warn">{t("io.blocked.role")}</Note>
        : <ImportFlow key={context.company.id} kind="chart_of_accounts" companyId={context.company.id} backHref="/chart-of-accounts" />}
    </>
  )} />;
}
