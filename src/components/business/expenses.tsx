import { fromCents } from "@/lib/money";
import { getInvoices } from "@/modules/invoices/queries";
import { OpenBills } from "@/components/ledger/open-bills";
import { PayrollDebts } from "@/components/ledger/open-debts";
import { UnbilledPayables } from "@/components/ledger/unbilled-payables";
import { payBill, payPayrollBalance, paySupplierBalance } from "@/modules/ledger";
import { getExpenseCategories, getOpenBills, getUnbilledPayables, postingContext } from "@/modules/ledger/queries";
import { getOpenAmounts, getReports } from "@/modules/reports";
import { groupItems } from "@/modules/reports/open-items";
import { PeriodPage } from "./data-page";
import { itemLabel, OpenGroups } from "./decision-cards";
import { formatDate, monthName } from "./i18n";
import { PostedInvoices } from "./open-amounts";
import { AccountLines, Disclosure, Eur, LinkButton, List, PageHeader, Row, Section, Tile, Tiles } from "./parts";

export function ExpensesScreen() {
  return <PeriodPage titleKey="nav.expenses" render={async (context, { lang, t }) => {
    const { period } = context;
    const [{ chart, pl }, invoices, bills, unbilled] = await Promise.all([
      getReports(context), getInvoices(context, "purchase"), getOpenBills(context),
      getUnbilledPayables(context),
    ]);
    const [categories, { payables, payableTotal, today }] = await Promise.all([
      getExpenseCategories(context, chart, pl.expenses.lines), getOpenAmounts(context, chart, lang),
    ]);
    const groups = groupItems(payables, today);
    // The wages, wage tax and pension of the posted payrolls and the tax held back from rent (#392), each paid from its own row (#219).
    const payroll = payables.flatMap((row) => (row.kind === "wages" || row.kind === "wage_tax" || row.kind === "pension" || row.kind === "rent_tax" || row.kind === "income_tax")
      ? [{ key: row.key, label: itemLabel(row, "payable", t), amount: fromCents(row.amount), dueDate: row.dueDate, target: row.kind }] : []);
    // What is owed abroad for a service or an import (4020): it has no invoice here, so it is paid from its own row (#330).
    const abroad = payables.filter((row) => row.abroad).map((row) =>
      ({ key: row.key, label: itemLabel(row, "payable", t), amount: fromCents(row.amount), dueDate: null, target: "foreign_suppliers" as const }));
    const onlyOpening = payables.some((row) => row.kind === "opening") && !payables.some((row) => row.kind === "noPartner");
    return (
      <>
        <PageHeader title={t("nav.expenses")} lede={t("business.expenses.lede", { month: monthName(t, period) })}>
          <LinkButton href="/partners" variant="ghost">{t("partners.title")}</LinkButton>
          <LinkButton href="/expenses/new">{t("business.expenses.manual")}</LinkButton>
          <LinkButton href="/business-documents" variant="primary">{t("business.expenses.add")}</LinkButton>
        </PageHeader>
        <Tiles>
          <Tile label={t("business.figures.expenses")} value={pl.expenses.total} sub={t("data.forMonth", { month: monthName(t, period) })} />
          <Tile label={t("business.expenses.toPay")} value={payableTotal} sub={t("cards.today", { date: formatDate(today) })} />
        </Tiles>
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
            {groups.length ? <OpenGroups groups={groups} side="payable" t={t} act={context.role !== "owner"} /> : <p className="text-ink-2">{t("business.owe.none")}</p>}
          </Section>
        </div>
        {bills && (
          <div id="faturat" className="scroll-mt-24"><Section title={t("business.bills.title")} count={bills.length}>
            <OpenBills companyId={context.company.id} bills={bills} posting={postingContext(context.periods)}
              canPay={context.role !== "owner"} payBill={payBill} />
          </Section></div>
        )}
        {/* #214: what is owed with no open invoice (bills approved with "Po", "Pa furnitor"), paid with its own "Paguaj". */}
        {!!unbilled?.length && (
          <div id="pa-fature" className="scroll-mt-24"><Section title={t("business.unbilled.title")} count={unbilled.length}>
            <UnbilledPayables companyId={context.company.id} rows={unbilled} posting={postingContext(context.periods)}
              canPay={context.role !== "owner"} pay={paySupplierBalance} noSupplier={onlyOpening ? t("cards.item.opening") : undefined} />
          </Section></div>
        )}
        {abroad.length > 0 && (
          <div id="nga-jashte" className="scroll-mt-24"><Section title={t("cards.abroad.title")} count={abroad.length}>
            <PayrollDebts companyId={context.company.id} rows={abroad} posting={postingContext(context.periods)}
              canPay={context.role !== "owner"} pay={payPayrollBalance} />
          </Section></div>
        )}
        {payroll.length > 0 && (
          <div id="pagat" className="scroll-mt-24"><Section title={t("cards.payroll.title")} count={payroll.length}>
            <PayrollDebts companyId={context.company.id} rows={payroll} posting={postingContext(context.periods)}
              canPay={context.role !== "owner"} pay={payPayrollBalance} />
          </Section></div>
        )}
        <Section title={t("data.purchaseInvoices")} count={invoices.length}>
          <PostedInvoices invoices={invoices} empty={t("data.noPurchases")} t={t} />
        </Section>
      </>
    );
  }} />;
}
