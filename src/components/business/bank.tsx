// Banka: the bank movements, what the AI matched, and the bank's balance next to the books'.
import Link from "next/link";
import { Button } from "@/components/ui";
import { DEMO_COMPANY_ID as COMPANY, DEMO_PERIOD as PERIOD, getBankSummary, type BankLineView } from "@/lib/demo";
import { formatMoney } from "@/lib/money";
import { formatDate, pick, serverT, type T } from "./i18n";
import { Eur, LinkButton, List, Note, PageHeader, Row, Section, Tile, Tiles, Why } from "./parts";
import type { Lang } from "@/components/shell/messages";

function Lines({ lines, t, lang }: { lines: BankLineView[]; t: T; lang: Lang }) {
  return (
    <List>
      {lines.map((line) => (
        <Row key={line.id} aside={<Eur value={line.amount} />}>
          <span className="block font-medium">{formatDate(line.bookingDate)}</span>
          <span className="block text-sm break-words text-ink-2">{line.description}</span>
          {line.matchedEntryId && (
            <span className="block text-sm text-ok">{t("business.bank.matchedWith", { target: line.matchedInvoiceId ?? line.matchedEntryId })}</span>
          )}
          {line.why && <Why why={line.why} text={pick(lang, line.why.text)} t={t} />}
        </Row>
      ))}
    </List>
  );
}

export async function BankScreen() {
  const { lang, t } = await serverT();
  const bank = await getBankSummary(COMPANY, PERIOD);

  return (
    <>
      <PageHeader title={t("nav.businessBank")} lede={t("business.bank.lede")}>
        <LinkButton href="/business-bank/new?kind=cash">{t("business.bank.cash")}</LinkButton>
        <Button disabledReason={t("business.reason.database")}>{t("business.bank.import")}</Button>
      </PageHeader>

      <Tiles>
        <Tile label={t("business.bank.atBank")} value={bank.bankBalance} />
        <Tile label={t("business.bank.inBooks")} value={bank.bookBalance} />
        <Tile label={t("business.bank.unexplained")} value={bank.unexplained} sub={t("business.bank.lines", { count: bank.unmatched.length })} />
      </Tiles>
      <Note tone={bank.unmatched.length ? "warn" : "info"}>
        {t("business.bank.equation", {
          books: formatMoney(bank.bookBalance),
          open: formatMoney(bank.unexplained),
          bank: formatMoney(bank.bankBalance),
        })}
      </Note>

      <Section title={t("business.bank.ask")} count={bank.unmatched.length}>
        {bank.unmatched.length ? (
          <>
            <Lines lines={bank.unmatched} t={t} lang={lang} />
            <p className="mt-3 text-sm">
              <Link href="/business-summary" className="font-medium text-link underline">
                {t("business.bank.answer")}
              </Link>
            </p>
          </>
        ) : (
          <p className="text-ink-2">{t("business.bank.none")}</p>
        )}
      </Section>

      <Section title={t("business.bank.matched")} count={bank.matched.length}>
        {bank.matched.length ? <Lines lines={bank.matched} t={t} lang={lang} /> : <p className="text-ink-2">{t("business.bank.none")}</p>}
      </Section>
    </>
  );
}
