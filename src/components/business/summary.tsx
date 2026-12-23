import Link from "next/link";
import { getBookCash } from "@/modules/bank";
import { countOpenBankLines, getOwnerBankQuestions } from "@/modules/bank/owner-queries";
import { getDocumentsPage } from "@/modules/documents";
import { getDocumentRequests } from "@/modules/documents/requests";
import { getVatDue } from "@/modules/invoices/queries";
import { getOwnerTrend } from "@/modules/ledger/owner-queries";
import { getAiActivity } from "@/modules/ledger/queries";
import { periodEnd } from "@/modules/periods/calendar";
import { getOpenAmounts, getReports } from "@/modules/reports";
import { getBusinessSession } from "@/modules/tenancy/queries";
import { formatMoney } from "@/lib/money";
import { BankQuestionRows } from "./bank-questions";
import { PeriodPage } from "./data-page";
import { DecisionCards } from "./decision-cards";
import { DraftCardView, PhotoButton, RefreshWhileReading } from "./documents-client";
import { DraftNotice } from "./draft-notice";
import { formatDate, monthName } from "./i18n";
import { List, Note, PageHeader, Row, Section, Tile, Tiles } from "./parts";
import { VatCreditNote } from "./vat-credit";

export function SummaryScreen() {
  return <PeriodPage titleKey="nav.summary" render={async (context, { lang, t }) => {
    const { company, period } = context;
    const [{ chart, pl }, trend, vat, actions, { documents, questions, canPost }, openLines, asked, session, requests] = await Promise.all([
      getReports(context), getOwnerTrend(context), getVatDue(context), getAiActivity(context), getDocumentsPage(context),
      countOpenBankLines(context), context.role === "accountant" ? [] : getOwnerBankQuestions(context), getBusinessSession(),
      context.role === "accountant" ? [] : getDocumentRequests(context),
    ]);
    // What an invited accountant asked (#355). The admin's own questions are for the owner to answer.
    const bankQuestions = asked.filter(({ askedBy }) => askedBy !== session?.user.id);
    const wanted = requests.filter(({ status }) => status === "open").length;
    const [cash, open] = await Promise.all([getBookCash(context, chart, true), getOpenAmounts(context, chart, lang)]);
    const month = monthName(t, period);
    const end = formatDate(periodEnd(period));
    return (
      <>
        <PageHeader title={t("nav.summary")} lede={t("business.summary.lede", { company: company.name, month })}>
          {/* One filled button on the page: the first "Po" takes it while drafts wait and the user may post. */}
          <PhotoButton companyId={company.id} primary={!(questions.length && canPost)} />
        </PageHeader>
        {!chart.hasMovements && <p className="mb-2 text-ink-2">{t("data.noBalances")}{" "}
          <Link href="/opening-balances" className="font-medium text-link underline">{t("opening.link")}</Link></p>}
        <Tiles>
          <Tile label={t("business.figures.profit")} value={pl.profit} sub={t("data.forMonth", { month })} />
          <Tile label={t("business.figures.revenue")} value={pl.revenue.total} sub={t("data.forMonth", { month })} />
          <Tile label={t("business.figures.expenses")} value={pl.expenses.total} sub={t("data.forMonth", { month })} />
          <Tile label={t("business.figures.cash")} value={cash} sub={t(cash === null ? "data.unavailable" : "business.figures.perBooks", { date: end })} />
        </Tiles>
        <RefreshWhileReading reading={documents.some((doc) => doc.status === "reading")} />
        {bankQuestions.length > 0 && (
          <Section title={t(bankQuestions.length === 1 ? "ceo.questions.one" : "ceo.questions.title", { count: bankQuestions.length })}>
            <List><BankQuestionRows questions={bankQuestions} companyId={company.id} t={t} /></List>
          </Section>
        )}
        <Section title={t("business.summary.attention")} count={questions.length || undefined}>
          <DraftNotice />
          {questions.length > 0 && (
            <ul className="mb-2 divide-y divide-rule rounded-(--r-lg) border border-rule-2">
              {questions.map((draft, i) => <DraftCardView key={draft.id} draft={draft} canPost={canPost} primary={i === 0}
                answerable={context.role !== "accountant"} />)}
            </ul>
          )}
          {vat && vat.amount > BigInt(0) && (
            <Note>
              {t("business.summary.deadline", { date: formatDate(vat.dueDate), month, amount: formatMoney(vat.amount) })}{" "}
              <Link href="/month" className="font-medium text-link underline">{t("business.summary.monthLink")}</Link>
            </Note>
          )}
          {vat && <VatCreditNote vat={vat} t={t} />}
          {wanted > 0 && (
            <Note>
              {t("business.summary.requests", { count: wanted })}{" "}
              <Link href="/business-documents" className="font-medium text-link underline">{t("business.summary.requestsLink")}</Link>
            </Note>
          )}
          {openLines > 0 && (
            <Note>
              {t("business.summary.openLines", { count: openLines })}{" "}
              <Link href="/business-bank" className="font-medium text-link underline">{t("business.summary.bankLink")}</Link>
            </Note>
          )}
          {period.status === "open" && <Note tone="warn">{t("business.monthOpen", { month })}</Note>}
          {!questions.length && !wanted && !openLines && !(vat && vat.amount > BigInt(0)) && period.status !== "open"
            && <p className="text-ink-2">{t("business.summary.allClear")}</p>}
        </Section>
        <DecisionCards open={open} trend={trend} month={month} reportsHref="/business-reports" act={context.role !== "owner"} lang={lang} t={t} />
        <Section title={t("business.ai.title")} count={actions.length}>
          {actions.length ? (
            <List>{actions.map((entry) => <Row key={entry.id}>
              <span className="block font-medium wrap-anywhere">{entry.description}</span>
              <span className="block text-sm text-ink-2">{entry.entry_no} · {formatDate(entry.entry_date)}</span>
            </Row>)}</List>
          ) : <p className="text-ink-2">{t("business.ai.none")}</p>}
        </Section>
      </>
    );
  }} />;
}
