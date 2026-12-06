import { Button } from "@/components/ui";
import { getBank } from "@/modules/bank";
import { PeriodPage } from "./data-page";
import { formatDate, type T } from "./i18n";
import { Eur, LinkButton, List, Note, PageHeader, Row, Section, Tile, Tiles } from "./parts";

type Line = Awaited<ReturnType<typeof getBank>>["lines"][number];

function Lines({ lines, t }: { lines: Line[]; t: T }) {
  return lines.length ? (
    <List>
      {lines.map((line) => (
        <Row key={line.id} aside={<Eur value={line.amount} />}>
          <span className="block font-medium">{formatDate(line.booking_date)}</span>
          <span className="block text-sm wrap-anywhere text-ink-2">{[line.counterparty, line.reference].filter(Boolean).join(" · ")}</span>
          <span className="block text-sm text-ink-2">{t(`data.bank.${line.status}`)}</span>
        </Row>
      ))}
    </List>
  ) : <p className="text-ink-2">{t("business.bank.none")}</p>;
}

export function BankScreen() {
  return <PeriodPage titleKey="nav.businessBank" render={async (context, { t }) => {
    const { bookBalance, lines } = await getBank(context);
    const unmatched = lines.filter((line) => line.status !== "reconciled");
    const matched = lines.filter((line) => line.status === "reconciled");
    return (
      <>
        <PageHeader title={t("nav.businessBank")} lede={t("business.bank.lede")}>
          <LinkButton href="/business-bank/new?kind=cash">{t("business.bank.cash")}</LinkButton>
          {context.role === "owner" ? <Button disabledReason={t("io.blocked.role")}>{t("business.bank.import")}</Button>
            : <LinkButton href="/business-bank/import" variant="primary">{t("business.bank.import")}</LinkButton>}
        </PageHeader>
        <Tiles>
          <Tile label={t("business.bank.inBooks")} value={bookBalance} />
          <Tile label={t("business.bank.atBank")} value={null} />
          <Tile label={t("business.bank.unexplained")} value={null} sub={t("business.bank.lines", { count: unmatched.length })} />
        </Tiles>
        <Note>{t("data.statementUnavailable")}</Note>
        <Section title={t("data.bankUnmatched")} count={unmatched.length}><Lines lines={unmatched} t={t} /></Section>
        <Section title={t("business.bank.matched")} count={matched.length}><Lines lines={matched} t={t} /></Section>
      </>
    );
  }} />;
}
