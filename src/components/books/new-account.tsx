// "Llogari e re" (#226): the page around the form, for the open company (the own business, or the open client).
import { CompanyPage } from "@/components/business/data-page";
import { LinkButton, Note, PageHeader } from "@/components/business/parts";
import { addAccount } from "@/modules/ledger/account-actions";
import { AccountForm } from "./account-form";

export function NewAccountScreen() {
  return <CompanyPage titleKey="books.coa.new" render={({ company, role }, { t }) => {
    // Row security lets only an admin or an accountant add an account; the owner reads the chart.
    if (role === "owner") {
      return <>
        <PageHeader title={t("books.coa.new")} />
        <Note>{t("ledger.account.ownerNote")}</Note>
        <p className="mt-3"><LinkButton href="/chart-of-accounts">{t("ledger.account.cancel")}</LinkButton></p>
      </>;
    }
    return <>
      <PageHeader title={t("books.coa.new")} lede={t("ledger.account.lede", { company: company.name })} />
      <AccountForm companyId={company.id} addAccount={addAccount} />
    </>;
  }} />;
}
