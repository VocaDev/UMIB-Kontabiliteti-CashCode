// "Importo ekstraktin" on Banka and "Importo" on Plani kontabël (#124), for the signed-in
// user's company. Importing is for admins and accountants (the database refuses everyone else).
import { CompanyPage } from "@/components/business/data-page";
import { LinkButton, Note, PageHeader } from "@/components/business/parts";
import { getBankLedgerChoices } from "@/modules/bank/accounts";
import { getBankAccounts } from "@/modules/io";
import type { MessageKey } from "@/components/shell/messages";
import { AddBankAccount } from "./add-bank-account";
import { ImportFlow } from "./import-flow";

const templates = {
  bank: ["bank-statement.csv", "templates.bankDownload", "templates.bankHelp"],
  chart: ["chart-of-accounts.csv", "templates.chartDownload", "templates.chartHelp"],
} as const;

function ImportTemplate({ kind, t }: { kind: keyof typeof templates; t: (key: MessageKey) => string }) {
  const [file, label, description] = templates[kind];
  return (
    <div className="mt-(--gap-section) max-w-xl rounded-(--r-lg) border border-rule-2 p-4">
      <a href={`/templates/${file}`} download className="font-medium text-link underline">{t(label)}</a>
      <p className="mt-1 text-sm text-ink-2">{t(description)}</p>
    </div>
  );
}

/** backHref: Banka of the own business, or of the accountant's open client (#237). */
export function BankImportScreen({ backHref = "/business-bank" }: { backHref?: "/business-bank" | "/bank" }) {
  return <CompanyPage titleKey="io.title.bank_statement" render={async (context, { t, lang }) => {
    const accounts = context.role === "owner" ? [] : await getBankAccounts(context);
    // A new company has no bank account yet (#155): the admin or accountant adds one here.
    const ledger = context.role !== "owner" && !accounts.length ? await getBankLedgerChoices(context, lang) : null;
    return (
      <>
        <PageHeader title={t("io.title.bank_statement")} lede={t("io.lede.bank_statement")}>
          <LinkButton href={backHref}>{t("io.back")}</LinkButton>
        </PageHeader>
        {context.role === "owner" ? <Note tone="warn">{t("io.blocked.role")}</Note>
          : ledger ? (
            <div className="flex flex-col gap-5">
              <Note tone="warn">{t("io.noBankAccount")}</Note>
              <AddBankAccount companyId={context.company.id} choices={ledger.choices} preselected={ledger.preselected} />
            </div>
          )
          : <ImportFlow key={context.company.id} kind="bank_statement" companyId={context.company.id} bankAccounts={accounts} backHref={backHref} />}
        <ImportTemplate kind="bank" t={t} />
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
      <ImportTemplate kind="chart" t={t} />
    </>
  )} />;
}
