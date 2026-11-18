// Banka dhe arka, and Pajtimi bankar: the accountant's view of a client's bank account.
import { formatDate, serverT, type T } from "@/components/business/i18n";
import { DisabledActions, Eur, List, Note, PageHeader, Row, Section, Tile, Tiles } from "@/components/business/parts";
import { Button, StatusTag } from "@/components/ui";
import { DEMO_PERIOD, getBankSummary, getCashBalance, type BankLineView } from "@/lib/demo";
import { formatMoney } from "@/lib/money";

/** One movement: date, the bank's text, the amount, and whether the books have it. */
function Movements({ lines, t }: { lines: BankLineView[]; t: T }) {
  return (
    <List>
      {lines.map((line) => (
        <Row key={line.id} aside={<Eur value={line.amount} />}>
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-medium">{formatDate(line.bookingDate)}</span>
            {line.matchedEntryId ? (
              <StatusTag tone="ok">{t("firm.bank.matched", { target: line.matchedInvoiceId ?? line.matchedEntryId })}</StatusTag>
            ) : (
              <StatusTag tone="warn">{t("firm.bank.unmatched")}</StatusTag>
            )}
          </span>
          <span className="block text-sm break-words text-ink-2">{line.description}</span>
        </Row>
      ))}
    </List>
  );
}

export async function BankScreen({ companyId }: { companyId: string }) {
  const { t } = await serverT();
  const [bank, cash] = await Promise.all([getBankSummary(companyId, DEMO_PERIOD), getCashBalance(companyId, DEMO_PERIOD)]);
  const lines = [...bank.unmatched, ...bank.matched].sort((a, b) => b.bookingDate.localeCompare(a.bookingDate));

  return (
    <>
      <PageHeader title={t("nav.bank")} lede={t("firm.bank.lede")}>
        <Button disabledReason={t("business.reason.database")}>{t("business.bank.import")}</Button>
      </PageHeader>

      <Tiles>
        <Tile label={t("firm.bank.statement")} value={bank.bankBalance} />
        <Tile label={t("firm.bank.ledger")} value={bank.bookBalance} />
        <Tile label={t("firm.bank.difference")} value={bank.unexplained} sub={t("business.bank.lines", { count: bank.unmatched.length })} />
        <Tile label={t("firm.bank.cashAndBank")} value={cash} sub={t("firm.bank.cashAccounts")} />
      </Tiles>
      <Note tone={bank.unmatched.length ? "warn" : "info"}>
        {t("firm.bank.equation", {
          books: formatMoney(bank.bookBalance),
          open: formatMoney(bank.unexplained),
          bank: formatMoney(bank.bankBalance),
        })}
      </Note>

      <Section title={t("firm.bank.movements")} count={lines.length}>
        {lines.length ? <Movements lines={lines} t={t} /> : <p className="text-ink-2">{t("business.bank.none")}</p>}
      </Section>
    </>
  );
}

export async function ReconciliationScreen({ companyId }: { companyId: string }) {
  const { t } = await serverT();
  const bank = await getBankSummary(companyId, DEMO_PERIOD);

  return (
    <>
      <PageHeader title={t("nav.reconciliation")} lede={t("firm.rec.lede")} />

      <Note tone={bank.unmatched.length ? "warn" : "info"}>
        {bank.unmatched.length
          ? t("firm.rec.left", { count: bank.unmatched.length, amount: formatMoney(bank.unexplained) })
          : t("firm.rec.done")}
      </Note>

      <Section title={t("firm.rec.toMatch")} count={bank.unmatched.length}>
        {bank.unmatched.length ? (
          <List>
            {bank.unmatched.map((line) => (
              <Row key={line.id} aside={<Eur value={line.amount} />}>
                <span className="block font-medium">{formatDate(line.bookingDate)}</span>
                <span className="block text-sm break-words text-ink-2">{line.description}</span>
                <div className="mt-3">
                  <DisabledActions labels={[t("firm.rec.match"), t("firm.rec.post")]} reason={t("business.reason.database")} />
                </div>
              </Row>
            ))}
          </List>
        ) : (
          <p className="text-ink-2">{t("business.bank.none")}</p>
        )}
      </Section>

      <Section title={t("firm.rec.reconciled")} count={bank.matched.length}>
        {bank.matched.length ? <Movements lines={bank.matched} t={t} /> : <p className="text-ink-2">{t("business.bank.none")}</p>}
      </Section>
    </>
  );
}
