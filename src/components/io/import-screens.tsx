// "Importo ekstraktin" on Banka and "Importo" on Plani kontabël (#124), for the signed-in
// user's company. Importing is for admins and accountants (the database refuses everyone else).
import { CompanyPage } from "@/components/business/data-page";
import { LinkButton, Note, PageHeader } from "@/components/business/parts";
import { getBankLedgerChoices } from "@/modules/bank/accounts";
import { getBankAccounts } from "@/modules/io";
import type { MessageKey } from "@/components/shell/messages";
import { AddBankAccount } from "./add-bank-account";
import { ImportFlow } from "./import-flow";

const IMPORT_TEMPLATES = [
  ["chart-of-accounts.csv", "templates.chartDownload", "templates.chartHelp"],
  ["opening-balances.csv", "templates.openingDownload", "templates.openingHelp"],
  ["bank-statement.csv", "templates.bankDownload", "templates.bankHelp"],
] as const;

function ImportTemplates({ t }: { t: (key: MessageKey) => string }) {
  return (
    <section aria-labelledby="import-templates-title" className="flex flex-col gap-3 rounded-(--r) border border-line p-4">
      <h2 id="import-templates-title" className="font-medium">{t("templates.title")}</h2>
      <ul className="flex flex-col gap-3">
        {IMPORT_TEMPLATES.map(([file, label, description]) => (
          <li key={file}>
            <a href={`/templates/${file}`} download className="font-medium text-link underline">{t(label)}</a>
            <p className="mt-1 text-sm text-ink-2">{t(description)}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function BankImportScreen() {
  return <CompanyPage titleKey="io.title.bank_statement" render={async (context, { t, lang }) => {
    const accounts = context.role === "owner" ? [] : await getBankAccounts(context);
    // A new company has no bank account yet (#155): the admin or accountant adds one here.
    const ledger = context.role !== "owner" && !accounts.length ? await getBankLedgerChoices(context, lang) : null;
    return (
      <>
        <PageHeader title={t("io.title.bank_statement")} lede={t("io.lede.bank_statement")}>
          <LinkButton href="/business-bank">{t("io.back")}</LinkButton>
        </PageHeader>
        {context.role === "owner" ? <Note tone="warn">{t("io.blocked.role")}</Note>
          : ledger ? (
            <div className="flex flex-col gap-5">
              <Note tone="warn">{t("io.noBankAccount")}</Note>
              <AddBankAccount companyId={context.company.id} choices={ledger.choices} preselected={ledger.preselected} />
            </div>
          )
          : <ImportFlow key={context.company.id} kind="bank_statement" companyId={context.company.id} bankAccounts={accounts} backHref="/business-bank" />}
        <ImportTemplates t={t} />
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
      <ImportTemplates t={t} />
    </>
  )} />;
}
