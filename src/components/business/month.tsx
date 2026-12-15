import Link from "next/link";
import type { MessageKey } from "@/components/shell/messages";
import { formatMoney } from "@/lib/money";
import { getInvoices, getVatDue } from "@/modules/invoices/queries";
import { getActiveOpening } from "@/modules/ledger/opening-queries";
import { periodKey } from "@/modules/periods/calendar";
import { getMonthClose } from "@/modules/periods/close";
import { getEntryWarnings } from "@/modules/periods/entry-checks";
import { getReopenState } from "@/modules/periods/reopen";
import { getBusinessSession } from "@/modules/tenancy/queries";
import { countLedgerPurchaseRows, getVatReturn } from "@/modules/vat/queries";
import { PeriodPage } from "./data-page";
import { ExportLink } from "./export-link";
import { GoToMonth } from "./go-to-month";
import { formatDate, monthName } from "./i18n";
import { CloseChecklist, EntryWarningRows, SealedMonth, firstOpenBefore } from "./month-close";
import { List, Note, PageHeader, Row, Section } from "./parts";
import { ReopenMonth } from "./reopen-month";
import { SealMonth } from "./seal-month";
import { VatFiling } from "./vat-filing";

const STEPS: [MessageKey, MessageKey][] = [
  ["business.vat.step1", "business.vat.step1Help"],
  ["business.vat.step2", "business.vat.step2Help"],
  ["business.vat.step3", "business.vat.step3Help"],
  ["business.vat.step4", "business.vat.step4Help"],
];

export function MonthScreen() {
  return <PeriodPage titleKey="nav.month" render={async (context, { t }) => {
    const { period } = context;
    const session = await getBusinessSession();
    const [vat, purchases, opening, close, vatReturn, ledgerPurchases, warnings, reopen] = await Promise.all([getVatDue(context), getInvoices(context, "purchase"),
      getActiveOpening(context.db, context.company.id), getMonthClose(context), getVatReturn(context),
      context.company.vat_registered ? countLedgerPurchaseRows(context) : 0,
      period.status === "open" ? getEntryWarnings(context) : null, getReopenState({ ...context, userId: session?.user.id ?? "" })]);
    const month = monthName(t, period);
    const firstOpen = firstOpenBefore(context.periods, period);
    const missingNuis = [...new Set(purchases.filter((invoice) => !invoice.nui).map((invoice) => invoice.partnerName))];
    return (
      <>
        <PageHeader title={t("nav.month")} lede={t("business.month.lede", { month })}>
          {close.status === "open" && <SealMonth periodId={period.id} month={month} ready={close.checklist.ready} canSeal={context.role !== "owner"} december={period.month === 12} />}
        </PageHeader>
        <Note>{t(period.status === "open" ? "business.monthOpen" : "data.periodSealed", { month })}</Note>

        {!opening && <Note>
          <Link href="/opening-balances" className="font-medium text-link underline">{t("opening.link")}</Link>
          <span className="block">{t("opening.link.help")}</span>
        </Note>}
        {close.status === "sealed"
          ? <Section title={t("period.sealed.title")}><SealedMonth close={close} t={t} />
            <ReopenMonth key={period.id} periodId={period.id} month={month} state={reopen}
              laterMonth={reopen.kind === "admin" && reopen.laterSealed ? monthName(t, reopen.laterSealed) : undefined} /></Section>
          : <Section title={t("business.month.checklist")}><CloseChecklist checklist={close.checklist} t={t}
            earlierFix={firstOpen && <GoToMonth periodKey={periodKey(firstOpen)} label={t("business.month.goTo", { month: monthName(t, firstOpen) })} />} /></Section>}
        {(vat || warnings) && <Section title={t("business.month.checks")}>
          <List>
            {vat && <Row>
              {purchases.length === 0 ? t("data.noPurchases") : missingNuis.length
                ? t("business.month.nui.open", { names: missingNuis.join(", ") })
                : t("business.month.nui.done")}
            </Row>}
            {vat && ledgerPurchases > 0 && <Row>{t("business.month.ledgerPurchases", { count: ledgerPurchases })}</Row>}
            {warnings && <EntryWarningRows warnings={warnings} t={t} />}
          </List>
          {warnings && (warnings.afterHours.length > 0 || warnings.round.length > 0) && <p className="mt-2 text-sm text-ink-2">{t("period.warn.help")}</p>}
        </Section>}

        {vat && <section id="vat" aria-labelledby="vat-title" className="mt-8 scroll-mt-20">
          <h2 id="vat-title" className="mb-1 text-base font-semibold">{t("business.vat.title", { month })}</h2>
          <p className="mb-3 text-sm text-ink-2">
            {vat.amount < BigInt(0)
              ? t("data.vatCredit", { amount: formatMoney(-vat.amount) })
              : vat.amount === BigInt(0) ? t("data.vatZero")
                : t("business.vat.due", { amount: formatMoney(vat.amount), date: formatDate(vat.dueDate) })}
          </p>
          {/* The four steps on the VAT return of #186; without it, the steps as text only. */}
          {/* Keyed by the month, so choosing another month starts its steps afresh. */}
          {vatReturn ? <VatFiling key={vatReturn.periodId} preview={vatReturn} canFile={context.role !== "owner"} exports={<>
            <ExportLink path="/api/export/vat-books" params={{ book: "sales" }} period={period}>{t("export.salesBook")}</ExportLink>
            <ExportLink path="/api/export/vat-books" params={{ book: "purchases" }} period={period}>{t("export.purchaseBook")}</ExportLink>
            <ExportLink path="/api/export/vat-books" params={{ book: "sales", format: "xlsx" }} period={period}>{t("export.salesBookExcel")}</ExportLink>
            <ExportLink path="/api/export/vat-books" params={{ book: "purchases", format: "xlsx" }} period={period}>{t("export.purchaseBookExcel")}</ExportLink>
          </>} /> : <>
          <p className="mb-3 text-sm text-ink-2">{t("data.vatStepsUnavailable")}</p>
          <ol className="divide-y divide-rule rounded-(--r-lg) border border-rule">
            {STEPS.map(([title, help], i) => <li key={title} className="p-4">
              <span className="block font-medium">{i + 1}. {t(title)}</span>
              <span className="block text-sm text-ink-2">{t(help)}</span>
              {title === "business.vat.step2" && <span className="mt-2 flex flex-wrap gap-2">
                <ExportLink path="/api/export/vat-books" params={{ book: "sales" }} period={period}>{t("export.salesBook")}</ExportLink>
                <ExportLink path="/api/export/vat-books" params={{ book: "purchases" }} period={period}>{t("export.purchaseBook")}</ExportLink>
                <ExportLink path="/api/export/vat-books" params={{ book: "sales", format: "xlsx" }} period={period}>{t("export.salesBookExcel")}</ExportLink>
                <ExportLink path="/api/export/vat-books" params={{ book: "purchases", format: "xlsx" }} period={period}>{t("export.purchaseBookExcel")}</ExportLink>
              </span>}
            </li>)}
          </ol>
          </>}
        </section>}

        <Note>
          {t("business.month.helpNote")}{" "}
          <Link href="/accountant" className="font-medium text-link underline">{t("business.accountant.title")}</Link>
        </Note>
      </>
    );
  }} />;
}
