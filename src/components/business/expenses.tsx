import { getInvoices, getVatDue } from "@/modules/invoices/queries";
import { OpenBills } from "@/components/ledger/open-bills";
import { payBill } from "@/modules/ledger";
import { getExpenseCategories, getOpenBills, postingContext } from "@/modules/ledger/queries";
import { getPartnerBalances, outstanding } from "@/modules/partners";
import { getReports } from "@/modules/reports";
import { PeriodPage } from "./data-page";
import { monthName } from "./i18n";
import { LedgerOpenAmounts, PostedInvoices, VatRow } from "./open-amounts";
import { AccountLines, Disclosure, Eur, LinkButton, List, Note, PageHeader, Row, Section } from "./parts";

export function ExpensesScreen() {
  return <PeriodPage titleKey="nav.expenses" render={async (context, { lang, t }) => {
    const { period } = context;
    const [{ chart, pl }, balances, vat, invoices, bills] = await Promise.all([
      getReports(context), getPartnerBalances(context), getVatDue(context), getInvoices(context, "purchase"), getOpenBills(context),
    ]);
    const categories = await getExpenseCategories(context, chart, pl.expenses.lines);
    return (
      <>
        <PageHeader title={t("nav.expenses")} lede={t("business.expenses.lede", { month: monthName(t, period) })}>
          <LinkButton href="/partners">{t("partners.title")}</LinkButton>
          <LinkButton href="/business-documents">{t("business.expenses.add")}</LinkButton>
          <LinkButton href="/expenses/new">{t("business.expenses.manual")}</LinkButton>
        </PageHeader>
        <div className="grid gap-x-8 lg:grid-cols-2">
          <Section title={t("business.expenses.byCategory")}>
            {categories.length ? <List>
              {categories.map(({ line, category }) => (
                <Row key={line.accountCode} aside={<Eur value={line.amount} />}>
                  <span className="block font-medium wrap-anywhere">
                    {lang === "sq" ? category?.label_sq ?? line.nameSq : category?.label_en ?? category?.label_sq ?? line.nameEn}
                  </span>
                  <Disclosure label={t("business.explain")}><AccountLines lines={[line]} lang={lang} /></Disclosure>
                </Row>
              ))}
              <Row aside={<Eur value={pl.expenses.total} className="font-semibold" />}>
                <span className="font-semibold">{t("business.total")}</span>
              </Row>
            </List> : <p className="text-ink-2">{t("data.noExpenses")}</p>}
          </Section>
          <Section title={t("business.expenses.toPay")}>
            <LedgerOpenAmounts rows={outstanding(balances.payables)} empty={t("business.owe.none")} t={t}
              extra={<VatRow vat={vat} period={period} t={t} />} hasExtra={!!vat && vat.amount > BigInt(0)} />
            {balances.unattributed && <Note>{t("data.unattributed")}</Note>}
          </Section>
        </div>
        {bills && (
          <Section title={t("business.bills.title")} count={bills.length}>
            <OpenBills companyId={context.company.id} bills={bills} posting={postingContext(context.periods)}
              canPay={context.role !== "owner"} payBill={payBill} />
          </Section>
        )}
        <Section title={t("data.purchaseInvoices")} count={invoices.length}>
          <PostedInvoices invoices={invoices} empty={t("data.noPurchases")} t={t} />
        </Section>
      </>
    );
  }} />;
}
