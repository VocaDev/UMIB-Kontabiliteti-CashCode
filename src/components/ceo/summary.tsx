import Link from "next/link";
import { formatMoney, sumCents } from "../../lib/money";
import { getOwnerBankQuestions } from "../../modules/bank/owner-queries";
import { getBookCash } from "../../modules/bank/queries";
import { getDocumentsPage } from "../../modules/documents/queries";
import { getOwnerInvoices, getOwnerVatReturn, type OwnerInvoice } from "../../modules/invoices/owner-queries";
import { todayInKosovo } from "../../modules/invoices/payment";
import { getVatDue } from "../../modules/invoices/queries";
import { waitingQuestion } from "../../modules/documents/questions";
import { getOwnerDrafts, getOwnerRecentEntries, getOwnerTrend } from "../../modules/ledger/owner-queries";
import { getPostingAccounts } from "../../modules/ledger/queries";
import { periodEnd } from "../../modules/periods/calendar";
import { getMonthReports, getMonthStrip } from "../../modules/periods/owner-queries";
import { getReports } from "../../modules/reports/queries";
import { AnswerForm } from "../business/answer-form";
import { BankQuestionRows } from "../business/bank-questions";
import { PeriodPage } from "../business/data-page";
import { formatDate, monthName, type T } from "../business/i18n";
import { Eur, List, Note, PageHeader, Row, Section, Tile, Tiles } from "../business/parts";
import { VatCreditNote } from "../business/vat-credit";
import { DocumentList } from "./document-list";
import { MonthReports, MonthStrip } from "./month-reports";
import { checkedThrough, percentChange, TrendChart, UpcomingPayments } from "./summary-figures";

function OpenInvoices({ rows, balance, end, today, t }: {
  rows: Extract<OwnerInvoice, { draft: false }>[]; balance: bigint | null; end: string; today: string; t: T;
}) {
  return <>
    <p className="text-lg font-medium"><Eur value={balance} /></p>
    <p className="mb-3 text-sm text-ink-2">{t("ceo.monthEndBalance", { date: end })}</p>
    <h3 className="mb-2 text-sm font-medium">{t("ceo.invoices.openToday", { date: formatDate(today) })}</h3>
    {rows.length ? <List>{rows.slice(0, 4).map((invoice) => (
      <Row key={invoice.id} aside={<Eur value={invoice.amountOpen} />}>
        <p className="font-medium wrap-anywhere">{invoice.partnerName}</p>
        <p className="text-sm text-ink-2 wrap-anywhere">
          {invoice.number} · {invoice.dueDate
            ? t("ceo.invoices.due", { date: formatDate(invoice.dueDate) })
            : t("ceo.invoices.noDue")}
          {invoice.dueDate && invoice.dueDate < today && <> · <span className="text-warn">{t("ceo.invoices.overdue")}</span></>}
        </p>
      </Row>
    ))}</List> : <p className="text-sm text-ink-2">{t("ceo.invoices.noneOpen")}</p>}
    {rows.length > 4 && <p className="mt-2 text-sm text-ink-2 wrap-anywhere">{t("ceo.invoices.more", {
      count: rows.length - 4, amount: formatMoney(sumCents(rows.slice(4).map(({ amountOpen }) => amountOpen))),
    })}</p>}
  </>;
}

export function OwnerSummaryScreen({ chartMetric }: { chartMetric?: string } = {}) {
  return <PeriodPage titleKey="nav.summary" render={async (context, { lang, t }) => {
    const { company, period, periods } = context;
    const previous = periods.find(({ year, month }) => period.month === 1
      ? year === period.year - 1 && month === 12
      : year === period.year && month === period.month - 1);
    const [{ chart, pl }, past, posting, bankQuestions, drafts, entries, openInvoices, vatReturn, { documents }, trend, months, sent] = await Promise.all([
      getReports(context), previous && getReports({ ...context, period: previous }), getPostingAccounts(context),
      getOwnerBankQuestions(context), getOwnerDrafts(context), getOwnerRecentEntries(context),
      getOwnerInvoices(context, "open"), getOwnerVatReturn(context), getDocumentsPage(context), getOwnerTrend(context),
      getMonthStrip(context), getMonthReports(context, 3),
    ]);
    const [cash, previousCash, vat] = await Promise.all([
      getBookCash(context, chart, true),
      previous && past ? getBookCash({ ...context, period: previous }, past.chart, true) : null,
      company.vat_registered && !vatReturn ? getVatDue(context) : null,
    ]);
    const month = monthName(t, period);
    const endDate = periodEnd(period);
    const end = formatDate(endDate);
    const today = todayInKosovo();
    const receivables = chart.balances.find(({ id }) => id === posting.get("receivables"))?.closing;
    const payables = chart.balances.find(({ id }) => id === posting.get("payables"))?.closing;
    const ownerDrafts = drafts.flatMap((draft) => {
      const question = waitingQuestion(draft);
      return question === null ? [] : [{ ...draft, question }];
    });
    const questionCount = bankQuestions.length + ownerDrafts.length;
    const checked = checkedThrough(period, periods);
    const checkedLabel = checked ? t("ceo.period.checkedThrough", { month: monthName(t, checked) }) : "";
    const filedCredit = vatReturn !== null && vatReturn.creditLeft > BigInt(0);
    const comparison = (current: bigint, amount: bigint | null | undefined, profit = false) => {
      if (!previous || amount == null) return undefined;
      const change = percentChange(current, amount, lang, profit);
      const previousLabel = t("ceo.previousMonth", { month: monthName(t, previous), amount: formatMoney(amount) });
      return change ? t("ceo.comparison", { previous: previousLabel, change }) : previousLabel;
    };
    return <>
      <PageHeader title={t("nav.summary")} lede={t("ceo.summary.lede", { company: company.name, month })} />
      {questionCount > 0 && <div className="mb-10"><Section title={t(questionCount === 1 ? "ceo.questions.one" : "ceo.questions.title", { count: questionCount })}>
        <List>
          <BankQuestionRows questions={bankQuestions} companyId={company.id} t={t} />
          {ownerDrafts.map((draft) => <Row key={`draft-${draft.id}`} aside={<Eur value={draft.total} />}>
            <p className="font-medium wrap-anywhere">{draft.question}</p>
            <p className="text-sm text-ink-2 wrap-anywhere">{formatDate(draft.entry_date)} · {draft.description}</p>
            <AnswerForm kind="draft" id={draft.id} />
          </Row>)}
        </List>
        {ownerDrafts.length > 0 && <p className="mt-3 text-sm text-ink-2">
          {t("ceo.questions.orDocument")} <Link href="/send-documents" className="font-medium text-link underline">{t("nav.sendDocuments")}</Link>
        </p>}
      </Section></div>}
      <div>
        {!chart.hasMovements && <p className="mb-3 text-sm text-ink-2">{t("data.noBalances")}</p>}
        <Tiles>
          <Tile label={t("business.figures.profit")} value={pl.profit} sub={comparison(pl.profit, past?.pl.profit, true)} />
          <Tile label={t("business.figures.revenue")} value={pl.revenue.total} sub={comparison(pl.revenue.total, past?.pl.revenue.total)} />
          <Tile label={t("business.figures.expenses")} value={pl.expenses.total} sub={comparison(pl.expenses.total, past?.pl.expenses.total)} />
          <Tile label={t("business.figures.cash")} value={cash} sub={cash === null
            ? t("data.unavailable") : comparison(cash, previousCash) ?? t("business.figures.perBooks", { date: end })} />
        </Tiles>
      </div>
      <MonthStrip months={months} t={t} />
      <Section title={t("ceo.reports.sentTitle")}>
        <MonthReports reports={sent} t={t} />
        <Link href="/reports?tab=sent" className="mt-3 inline-block text-sm font-medium text-link underline">
          {t("ceo.invoices.filter.all")}
        </Link>
      </Section>
      <Note tone={period.status === "open" ? "warn" : "info"}>{t(`ceo.period.${period.status}`)}</Note>
      {checkedLabel && <p className="mt-2 text-sm text-ink-2">{checkedLabel.charAt(0).toLocaleUpperCase(lang) + checkedLabel.slice(1)}</p>}
      <TrendChart points={trend} selected={chartMetric} t={t} />
      {vatReturn && <Note>
        {t(filedCredit ? "ceo.vatFiledCredit" : vatReturn.toPay === BigInt(0) ? "ceo.vatFiledZero" : "ceo.vatFiled", {
          month, amount: formatMoney(filedCredit ? vatReturn.creditLeft : vatReturn.toPay), ref: vatReturn.ref,
        })}
      </Note>}
      {vat && vat.amount === BigInt(0) && <Note>
        {t(vat.creditLeft > BigInt(0) ? "data.vatCredit" : "data.vatZero", { amount: formatMoney(vat.creditLeft) })}
      </Note>}
      {vat && <VatCreditNote vat={vat} t={t} />}
      <div className="grid gap-x-8 lg:grid-cols-2">
        <Section title={t("business.owed.title")}>
          <OpenInvoices rows={openInvoices.filter((row) => !row.draft).filter(({ kind }) => kind === "sales")}
            balance={receivables ?? null} {...{ end, today, t }} />
        </Section>
        <Section title={t("business.owe.title")}>
          <p className="text-lg font-medium"><Eur value={payables === undefined ? null : -payables} /></p>
          <p className="mb-3 text-sm text-ink-2">{t("ceo.monthEndBalance", { date: end })}</p>
          <UpcomingPayments invoices={openInvoices} vat={vat} {...{ month, today, t }} />
        </Section>
        {endDate < today && <p className="mt-3 text-sm text-ink-2 lg:col-span-2">{t("ceo.summary.todayLists")}</p>}
        <Section title={t("ceo.entries.title")}>
          {entries.length ? <List>{entries.map((entry) => <Row key={entry.id} aside={<Eur value={entry.total} />}>
            <p className="font-medium wrap-anywhere">{entry.description}</p>
            <p className="text-sm text-ink-2 wrap-anywhere">{entry.entry_no} · {formatDate(entry.entry_date)}</p>
          </Row>)}</List> : <p className="text-ink-2">{t("ceo.entries.none")}</p>}
        </Section>
        <Section title={t("ceo.drafts.title")}>
          {drafts.length ? <List>{drafts.map((draft) => <Row key={draft.id} aside={<Eur value={draft.total} />}>
            <p className="font-medium wrap-anywhere">{draft.description}</p>
            <p className="text-sm text-ink-2">{formatDate(draft.entry_date)}</p>
          </Row>)}</List> : <p className="text-ink-2">{t("ceo.drafts.none")}</p>}
        </Section>
      </div>
      <Section title={t("business.documents.recent")}>
        <DocumentList documents={documents.slice(0, 4)} t={t} />
        <Link href="/send-documents" className="mt-3 inline-block text-sm font-medium text-link underline">{t("nav.sendDocuments")}</Link>
      </Section>
    </>;
  }} />;
}
