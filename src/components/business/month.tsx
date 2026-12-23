import Link from "next/link";
import { getInvoices, getVatDue } from "@/modules/invoices/queries";
import { getActiveOpening } from "@/modules/ledger/opening-queries";
import { getMonthClose } from "@/modules/periods/close";
import { getEntryWarnings } from "@/modules/periods/entry-checks";
import { getReopenState } from "@/modules/periods/reopen";
import { getBusinessSession } from "@/modules/tenancy/queries";
import { countLedgerPurchaseRows, getVatReturn } from "@/modules/vat/queries";
import { PeriodPage } from "./data-page";
import { earlierMonthsFix } from "./earlier-months";
import { monthName } from "./i18n";
import { CloseChecklist, EntryWarningRows, SealedMonth } from "./month-close";
import { getOpenDrafts } from "../../modules/periods/open-drafts";
import { OpenDrafts } from "./open-drafts";
import { List, Note, PageHeader, Row, Section } from "./parts";
import { PdfButton, PdfStatus } from "./pdf-export";
import { ReopenMonth } from "./reopen-month";
import { Quarter } from "./quarter";
import { RentTax } from "./rent-tax";
import { SealMonth } from "./seal-month";
import { VatSection } from "./vat-section";
import { StockCount } from "./stock-count";
import { CloseDecember } from "./year-parts";

export function MonthScreen({ pdf }: { pdf?: string } = {}) {
  return <PeriodPage titleKey="nav.month" render={async (context, { t }) => {
    const { period } = context;
    const session = await getBusinessSession();
    const [vat, purchases, opening, close, vatReturn, ledgerPurchases, warnings, reopen] = await Promise.all([getVatDue(context), getInvoices(context, "purchase"),
      getActiveOpening(context.db, context.company.id), getMonthClose(context), getVatReturn(context),
      context.company.vat_registered ? countLedgerPurchaseRows(context) : 0,
      period.status === "open" ? getEntryWarnings(context) : null, getReopenState({ ...context, userId: session?.user.id ?? "" })]);
    const drafts = await getOpenDrafts(context, close);
    const month = monthName(t, period);
    const earlierFix = await earlierMonthsFix(context, t);
    const missingNuis = [...new Set(purchases.filter((invoice) => !invoice.nui).map((invoice) => invoice.partnerName))];
    return (
      <>
        <PageHeader title={t("nav.month")} lede={t("business.month.lede", { month })}>
          {close.status === "open" && (period.month === 12 && context.role === "admin" ? await CloseDecember({ context, t })
            : <SealMonth periodId={period.id} month={month} ready={close.checklist.ready} canSeal={context.role !== "owner"} december={period.month === 12} />)}
        </PageHeader>
        <PdfStatus context={context} jobId={pdf} back="/month" t={t} />
        <Note>{t(period.status === "open" ? "business.monthOpen" : "data.periodSealed", { month })}</Note>

        {!opening && <Note>
          <Link href="/opening-balances" className="font-medium text-link underline">{t("opening.link")}</Link>
          <span className="block">{t("opening.link.help")}</span>
        </Note>}
        {close.status === "sealed"
          ? <Section title={t("period.sealed.title")}><SealedMonth close={close} t={t} />
            <ReopenMonth key={period.id} periodId={period.id} month={month} state={reopen}
              laterMonth={reopen.kind === "admin" && reopen.laterSealed ? monthName(t, reopen.laterSealed) : undefined} /></Section>
          : <><Section title={t("business.month.checklist")}><CloseChecklist checklist={close.checklist} t={t}
            earlierFix={earlierFix} /></Section>
          <OpenDrafts drafts={drafts} answerHref="/business-documents" canRemoveInvoice={context.role !== "owner"} />
          </>}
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

        {await StockCount({ context, t })}
        {await RentTax({ context, t })}
        {await Quarter({ context, t })}

        {vat && <VatSection vat={vat} vatReturn={vatReturn} period={period} month={month} canFile={context.role !== "owner"} t={t} pdf={<>
          <PdfButton kind="vat_sales" target={period.id} back="/month" label={t("export.salesBookPdf")} />
          <PdfButton kind="vat_purchases" target={period.id} back="/month" label={t("export.purchaseBookPdf")} />
        </>} />}

        <Note>
          {t("business.month.helpNote")}{" "}
          <Link href="/accountant" className="font-medium text-link underline">{t("business.accountant.title")}</Link>
        </Note>
      </>
    );
  }} />;
}
