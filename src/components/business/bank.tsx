import { Button } from "@/components/ui";
import { getBookCash } from "@/modules/bank";
import { canAskClient, getBankMatching } from "@/modules/bank/matching";
import { getChart } from "@/modules/ledger/queries";
import { periodStart } from "@/modules/periods/calendar";
import { getBusinessSession } from "@/modules/tenancy/queries";
import { BankMatchingView } from "./bank-matching";
import { PeriodPage } from "./data-page";
import { LinkButton, PageHeader } from "./parts";

export function BankScreen() {
  return <PeriodPage titleKey="nav.businessBank" render={async (context, { t }) => {
    // Every open line, and the lines matched in the chosen month.
    const session = await getBusinessSession();
    const [matching, canAsk] = await Promise.all([
      getBankMatching(context, periodStart(context.period)), session ? canAskClient(context, session.user.id) : false,
    ]);
    // No bank account added yet: the books still show what the bank posting account (2610) holds.
    if (!matching.accounts.length) matching.booksBalance = (await getBookCash(context, await getChart(context), false)) ?? matching.booksBalance;
    return (
      <>
        <PageHeader title={t("nav.businessBank")} lede={t("business.bank.lede")}>
          <LinkButton href="/business-bank/new?kind=cash">{t("business.bank.cash")}</LinkButton>
          {context.role === "owner" ? <Button disabledReason={t("io.blocked.role")}>{t("business.bank.import")}</Button>
            : <LinkButton href="/business-bank/import" variant="primary">{t("business.bank.import")}</LinkButton>}
        </PageHeader>
        <BankMatchingView matching={matching} companyId={context.company.id} canMatch={context.role !== "owner"} canAsk={canAsk} t={t} />
      </>
    );
  }} />;
}
