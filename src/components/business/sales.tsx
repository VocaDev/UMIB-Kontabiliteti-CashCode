import { Button } from "@/components/ui";
import { CustomerDebts } from "@/components/ledger/open-debts";
import { fromCents } from "@/lib/money";
import { overdue, todayInKosovo } from "@/modules/invoices";
import { getSalesInvoices } from "@/modules/invoices/queries";
import { collectCustomerBalance } from "@/modules/ledger";
import { postingContext } from "@/modules/ledger/queries";
import { getOpenAmounts, getReports } from "@/modules/reports";
import { groupItems } from "@/modules/reports/open-items";
import { PeriodPage } from "./data-page";
import { itemLabel, OpenGroups } from "./decision-cards";
import { formatDate, monthName } from "./i18n";
import { LinkButton, PageHeader, Section, Tile, Tiles } from "./parts";
import { PdfButton, PdfStatus } from "./pdf-export";
import { SalesInvoiceList } from "./sales-invoices";

export function SalesScreen({ pdf }: { pdf?: string } = {}) {
  return <PeriodPage titleKey="nav.sales" render={async (context, { lang, t }) => {
    const [{ chart, pl }, invoices] = await Promise.all([getReports(context), getSalesInvoices(context)]);
    const { receivables, receivableTotal } = await getOpenAmounts(context, chart, lang);
    const today = todayInKosovo();
    const late = overdue(invoices, today);
    const groups = groupItems(receivables, today);
    // Owed without an invoice, such as a debt from before Kontix (#219).
    const debts = receivables.filter((row) => row.settles).map((row) => ({
      key: row.key, label: itemLabel(row, "receivable", t), amount: fromCents(row.amount), dueDate: null, target: row.partnerId,
    }));
    return (
      <>
        <PageHeader title={t("nav.sales")} lede={t("business.sales.lede")}>
          <LinkButton href="/partners" variant="ghost">{t("partners.title")}</LinkButton>
          <LinkButton href="/sales/manual">{t("business.sales.manual")}</LinkButton>
          {/* B11: the minimal invoice form; the owner can't post, so the button says why. */}
          {context.role === "owner"
            ? <Button disabledReason={t("ledger.plain.noRole")}>{t("business.sales.issue")}</Button>
            : <LinkButton href="/sales/issue" variant="primary">{t("business.sales.issue")}</LinkButton>}
        </PageHeader>
        <PdfStatus context={context} jobId={pdf} back="/sales" t={t} />
        <Tiles>
          <Tile label={t("business.sales.month", { month: monthName(t, context.period) })} value={pl.revenue.total} sub={t("data.bookRevenue")} />
          <Tile label={t("business.sales.owed")} value={receivableTotal}
            sub={t("cards.today", { date: formatDate(today) })} />
          <Tile label={t("business.sales.late")} value={late.amount} sub={t("business.sales.customers", { count: late.customers })} />
        </Tiles>
        <Section title={t("business.sales.owed")} count={groups.length}>
          {groups.length ? <OpenGroups groups={groups} side="receivable" t={t}
            nameHref={({ first }) => first.partnerId && `/sales/${first.partnerId}`} /> : <p className="text-ink-2">{t("business.owed.none")}</p>}
        </Section>
        {debts.length > 0 && <div id="pa-fature" className="scroll-mt-24"><Section title={t("business.unbilled.title")} count={debts.length}>
          <CustomerDebts companyId={context.company.id} rows={debts} posting={postingContext(context.periods, today)}
            canPay={context.role !== "owner"} collect={collectCustomerBalance} />
        </Section></div>}
        <div id="faturat" className="scroll-mt-24">
        <Section title={t("business.sales.issued")} count={invoices.length}>
          <SalesInvoiceList invoices={invoices} companyId={context.company.id} role={context.role}
            posting={postingContext(context.periods, today)} t={t} pdf={(invoice) => (
              <PdfButton kind="invoice" target={invoice.id} back="/sales" label={t("export.pdf.invoice")}
                ariaLabel={t("export.pdf.invoiceLabel", { number: invoice.number })} />
            )} />
        </Section>
        </div>
      </>
    );
  }} />;
}
