// TVSH dhe librat and Periudhat for the open client (#236): the same components and server functions as
// Muaji, on the company that freelance mode has open.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { PeriodPage } from "../business/data-page";
import { earlierMonthsFix } from "../business/earlier-months";
import { GoToMonth } from "../business/go-to-month";
import { monthName } from "../business/i18n";
import { CloseChecklist, EntryWarningRows, SealedMonth } from "../business/month-close";
import { OpenDrafts } from "../business/open-drafts";
import { List, Note, PageHeader, Row, Section } from "../business/parts";
import { ReopenMonth } from "../business/reopen-month";
import { Quarter } from "../business/quarter";
import { RentTax } from "../business/rent-tax";
import { SealMonth } from "../business/seal-month";
import { VatSection } from "../business/vat-section";
import { StockCount } from "../business/stock-count";
import { CloseDecember } from "../business/year-parts";
import { MonthReports } from "../ceo/month-reports";
import { StatusTag } from "../ui";
import { getVatDue } from "../../modules/invoices/queries";
import { periodKey } from "../../modules/periods/calendar";
import { getMonthClose } from "../../modules/periods/close";
import { getEntryWarnings } from "../../modules/periods/entry-checks";
import { getOpenDrafts } from "../../modules/periods/open-drafts";
import { getMonthReports } from "../../modules/periods/owner-queries";
import { getReopenState } from "../../modules/periods/reopen";
import { getBusinessSession } from "../../modules/tenancy/queries";
import { countLedgerPurchaseRows, getVatReturn } from "../../modules/vat/queries";
import { SendReport } from "./send-report";

export function ClientVatScreen() {
  return <PeriodPage titleKey="nav.vat" render={async (context, { t }) => {
    const { period } = context;
    const month = monthName(t, period);
    const [vat, vatReturn] = await Promise.all([getVatDue(context), getVatReturn(context)]);
    const ledgerPurchases = vat ? await countLedgerPurchaseRows(context) : 0;
    return (
      <>
        <PageHeader title={t("nav.vat")} lede={t("firm.vat.lede", { month })} />
        {vat
          ? <VatSection vat={vat} vatReturn={vatReturn} period={period} month={month} canFile={context.role !== "owner"} t={t} />
          : <Note>{t("firm.vat.notRegistered")}</Note>}
        {ledgerPurchases > 0 && <Note>{t("business.month.ledgerPurchases", { count: ledgerPurchases })}</Note>}
      </>
    );
  }} />;
}

export function ClientPeriodsScreen() {
  return <PeriodPage titleKey="nav.periods" render={async (context, { t }) => {
    const { period, periods, role } = context;
    const month = monthName(t, period);
    const session = await getBusinessSession();
    const [close, warnings, reopen, reports] = await Promise.all([
      getMonthClose(context), period.status === "open" ? getEntryWarnings(context) : null,
      getReopenState({ ...context, userId: session?.user.id ?? "" }), getMonthReports(context)]);
    const drafts = await getOpenDrafts(context, close);
    const earlierFix = await earlierMonthsFix(context, t);
    const sent = reports.filter((report) => report.period_id === period.id);
    const year = periods.filter((p) => p.year === period.year);
    return (
      <>
        <PageHeader title={t("nav.periods")} lede={t("firm.periods.lede")}>
          {close.status === "open" && (period.month === 12 && role === "admin" ? await CloseDecember({ context, t })
            : <SealMonth periodId={period.id} month={month} ready={close.checklist.ready} canSeal={role !== "owner"} december={period.month === 12} />)}
        </PageHeader>

        {close.status === "open" ? <>
          <Section title={t("firm.periods.checklist", { month })}>
            <CloseChecklist checklist={close.checklist} t={t} vatFix="/vat" bankFix="/reconciliation"
              earlierFix={earlierFix} />
          </Section>
          <OpenDrafts drafts={drafts} answerHref="/approve" canRemoveInvoice={role !== "owner"} />
          {warnings && <Section title={t("business.month.checks")}>
            <List><EntryWarningRows warnings={warnings} t={t} /></List>
            {(warnings.afterHours.length > 0 || warnings.round.length > 0) && <p className="mt-2 text-sm text-ink-2">{t("period.warn.help")}</p>}
          </Section>}
        </> : <>
          <Section title={t("firm.periods.sealedMonth", { month })}>
            <SealedMonth close={close} t={t} />
            <ReopenMonth key={period.id} periodId={period.id} month={month} state={reopen}
              laterMonth={reopen.kind === "admin" && reopen.laterSealed ? monthName(t, reopen.laterSealed) : undefined} />
          </Section>
          <Section title={t("firm.report.section")}>
            {sent.length ? <MonthReports reports={sent} t={t} /> : <>
              <p className="mb-3 text-sm text-ink-2">{t("firm.report.help")}</p>
              {role !== "owner" && <SendReport key={period.id} periodId={period.id} month={month} />}
            </>}
          </Section>
        </>}

        {await StockCount({ context, t })}
        {await RentTax({ context, t })}
        {await Quarter({ context, t })}

        <Section title={t("firm.periods.year", { year: period.year })}>
          <List>{year.map((p) => (
            <Row key={p.id} aside={<StatusTag tone={p.status === "sealed" ? "ok" : "neutral"}>{t(p.status === "sealed" ? "firm.periods.sealed" : "firm.periods.open")}</StatusTag>}>
              {p.id === period.id ? <span className="font-medium" aria-current="true">{monthName(t, p)}</span>
                : <GoToMonth periodKey={periodKey(p)} label={monthName(t, p)} />}
            </Row>
          ))}</List>
        </Section>
      </>
    );
  }} />;
}
