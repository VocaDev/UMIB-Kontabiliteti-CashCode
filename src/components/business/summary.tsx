// Përmbledhja, the owner's home page (notes/product-spec.md, section 5, "Own business").
import Link from "next/link";
import { Button } from "@/components/ui";
import {
  DEMO_COMPANY_ID as COMPANY,
  DEMO_PERIOD as PERIOD,
  getAiActions,
  getCashBalance,
  getCompany,
  getOwnerQuestions,
  getPayables,
  getProfitAndLoss,
  getReceivables,
  getVatDue,
  periodEnd,
} from "@/lib/demo";
import { formatMoney } from "@/lib/money";
import { formatDate, monthName, pick, serverT } from "./i18n";
import { OpenAmounts } from "./open-amounts";
import { DisabledActions, Eur, List, Note, PageHeader, Row, Section, Tile, Tiles, Why } from "./parts";

export async function SummaryScreen() {
  const { lang, t } = await serverT();
  const [company, questions, actions, pl, cash, owed, owe, vat] = await Promise.all([
    getCompany(COMPANY),
    getOwnerQuestions(COMPANY),
    getAiActions(COMPANY, PERIOD),
    getProfitAndLoss(COMPANY, PERIOD),
    getCashBalance(COMPANY, PERIOD),
    getReceivables(COMPANY, PERIOD),
    getPayables(COMPANY, PERIOD),
    getVatDue(COMPANY, PERIOD),
  ]);
  const month = monthName(t, PERIOD);
  const end = formatDate(periodEnd(PERIOD));
  const dbReason = t("business.reason.database");

  return (
    <>
      <PageHeader title={t("nav.summary")} lede={t("business.summary.lede", { company: company?.name ?? "", month })}>
        {/* TODO(#78): the photo upload, a real file input that opens the camera on a phone. */}
        <Button variant="primary" disabledReason={t("business.reason.upload")}>
          {t("business.photo")}
        </Button>
      </PageHeader>

      <Section title={t("business.summary.attention")} count={questions.length}>
        {questions.length ? (
          <List>
            {questions.map((q) => (
              <Row key={q.id}>
                <span className="block font-medium">{pick(lang, q.text).replace("{amount}", formatMoney(q.amount))}</span>
                <span className="block text-sm text-ink-2">{pick(lang, q.note)}</span>
                <Why why={q.why} text={pick(lang, q.why.text)} t={t} />
                <div className="mt-3">
                  <DisabledActions labels={[t("business.yes"), t("business.change")]} reason={dbReason} />
                </div>
              </Row>
            ))}
          </List>
        ) : (
          <p className="text-ink-2">{t("business.summary.noQuestions")}</p>
        )}
        <Note>
          {t("business.summary.deadline", { date: formatDate(vat.dueDate), month, amount: formatMoney(vat.amount) })}{" "}
          <Link href="/month" className="font-medium text-link underline">
            {t("business.summary.monthLink")}
          </Link>
        </Note>
        <Note tone="warn">{t("business.monthOpen", { month })}</Note>
      </Section>

      <div className="mt-8">
        <Tiles>
          <Tile label={t("business.figures.revenue")} value={pl.revenue.total} sub={t("business.figures.toDate", { date: end })} />
          <Tile label={t("business.figures.expenses")} value={pl.expenses.total} sub={t("business.figures.toDate", { date: end })} />
          <Tile label={t("business.figures.profit")} value={pl.profit} sub={t("business.figures.toDate", { date: end })} />
          <Tile label={t("business.figures.cash")} value={cash} sub={t("business.figures.perBooks", { date: end })} />
        </Tiles>
      </div>

      <Section title={t("business.ai.title")} count={actions.length}>
        <p className="mb-3 text-sm text-ink-2">{t("business.ai.policy")}</p>
        {actions.length ? (
          <List>
            {actions.map((a) => (
              <Row key={a.entryId} aside={<Eur value={a.amount} />}>
                <span className="block font-medium">{pick(lang, a.text)}</span>
                <span className="block text-sm text-ink-2">
                  {a.entryNo} · {pick(lang, a.category)}
                </span>
                <span className="block text-sm text-ink-2">
                  {t("business.ai.approved", {
                    date: formatDate(a.approvedOn),
                    how: t(a.approvedWith === "yes" ? "business.ai.withYes" : "business.ai.withSafe"),
                  })}
                </span>
                <Why why={a.why} text={pick(lang, a.why.text)} t={t} />
                <div className="mt-3">
                  <DisabledActions labels={[t("business.change")]} reason={dbReason} primary={false} />
                </div>
              </Row>
            ))}
          </List>
        ) : (
          <p className="text-ink-2">{t("business.ai.none")}</p>
        )}
      </Section>

      <div className="grid gap-x-8 lg:grid-cols-2">
        <Section title={t("business.owed.title")}>
          <OpenAmounts rows={owed} empty={t("business.owed.none")} t={t} />
        </Section>
        <Section title={t("business.owe.title")}>
          <OpenAmounts
            rows={owe}
            empty={t("business.owe.none")}
            t={t}
            extra={
              vat.amount > BigInt(0) && (
                <Row aside={<Eur value={vat.amount} />}>
                  <span className="block font-medium">{t("business.owe.vat", { month })}</span>
                  <span className="text-sm text-ink-2">{t("business.dueOn", { date: formatDate(vat.dueDate) })}</span>
                </Row>
              )
            }
          />
        </Section>
      </div>
    </>
  );
}
