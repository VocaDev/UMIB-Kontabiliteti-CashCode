// TVSH dhe librat, for the accountant: the month's VAT from the sales and purchase books, the
// check against the ledger accounts, and the four filing steps.
import { formatDate, monthName, serverT, type T } from "@/components/business/i18n";
import { DisabledActions, Eur, List, Note, PageHeader, Row, Section, Tile, Tiles } from "@/components/business/parts";
import type { MessageKey } from "@/components/shell/messages";
import { Button, StatusTag } from "@/components/ui";
import { DEMO_PERIOD as PERIOD, getAccountBalances, getInvoices, getMonthClose, type Invoice } from "@/lib/demo";
import { formatMoney, sumCents } from "@/lib/money";

const ZERO = BigInt(0);
const OUTPUT_VAT = "4720"; // VAT payable
const INPUT_VAT = "4710"; // deductible VAT

const STEPS: [MessageKey, MessageKey][] = [
  ["firm.vat.step1", "firm.vat.step1Help"],
  ["firm.vat.step2", "firm.vat.step2Help"],
  ["firm.vat.step3", "firm.vat.step3Help"],
  ["firm.vat.step4", "firm.vat.step4Help"],
];

/** The VAT rate of an invoice in whole percent, from its VAT and its net, rounded half up. */
const ratePercent = (invoice: Pick<Invoice, "netTotal" | "vatTotal">) =>
  invoice.netTotal === ZERO ? 0 : Number((invoice.vatTotal * BigInt(100) + invoice.netTotal / BigInt(2)) / invoice.netTotal);

function Book({ invoices, missingNui, t }: { invoices: Invoice[]; missingNui: string[]; t: T }) {
  if (!invoices.length) return <p className="text-ink-2">{t("firm.vat.bookNone")}</p>;
  return (
    <List>
      {invoices.map((invoice) => (
        <Row key={invoice.id} aside={<Eur value={invoice.vatTotal} />}>
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-medium">{invoice.number}</span>
            <span className="text-sm text-ink-2">{formatDate(invoice.issueDate)}</span>
            {missingNui.includes(invoice.partnerName) && <StatusTag tone="bad">{t("firm.vat.noNui")}</StatusTag>}
          </span>
          <span className="block text-sm break-words text-ink-2">{invoice.partnerName}</span>
          <span className="block text-xs text-ink-2">
            {t("firm.vat.netRate", { net: formatMoney(invoice.netTotal), rate: ratePercent(invoice) })}
          </span>
        </Row>
      ))}
    </List>
  );
}

export async function VatScreen({ companyId }: { companyId: string }) {
  const { t } = await serverT();
  const [close, sales, purchases, balances] = await Promise.all([
    getMonthClose(companyId, PERIOD),
    getInvoices(companyId, PERIOD, "sales"),
    getInvoices(companyId, PERIOD, "purchase"),
    getAccountBalances(companyId, PERIOD),
  ]);
  const month = monthName(t, PERIOD);
  const vat = close.vat;
  if (!vat) {
    return (
      <>
        <PageHeader title={t("nav.vat")} lede={t("firm.vat.lede", { month })} />
        <p className="text-ink-2">{t("firm.vat.notRegistered")}</p>
      </>
    );
  }

  const output = sumCents(sales.map((i) => i.vatTotal));
  const input = sumCents(purchases.map((i) => i.vatTotal));
  // The ledger side of the same VAT: 4720 has a credit balance (negative), 4710 a debit balance.
  const closing = (code: string) => balances.find((b) => b.code === code)?.closing ?? ZERO;
  const ledgerOutput = -closing(OUTPUT_VAT);
  const ledgerInput = closing(INPUT_VAT);
  const agrees = ledgerOutput === output && ledgerInput === input;
  const reason = vat.blockedBy.length ? t("firm.vat.blocked", { names: vat.blockedBy.join(", ") }) : t("business.reason.database");

  return (
    <>
      <PageHeader title={t("nav.vat")} lede={t("firm.vat.lede", { month })} />

      <Tiles>
        <Tile label={t("firm.vat.output")} value={output} sub={t("firm.vat.invoices", { count: sales.length })} />
        <Tile label={t("firm.vat.input")} value={input} sub={t("firm.vat.invoices", { count: purchases.length })} />
        <Tile label={t("firm.vat.payable")} value={vat.due.amount} sub={t("firm.vat.due", { date: formatDate(vat.due.dueDate) })} />
      </Tiles>
      <Note tone={agrees ? "info" : "warn"}>
        {agrees
          ? t("firm.vat.ledgerAgrees", { output: formatMoney(ledgerOutput), input: formatMoney(ledgerInput) })
          : t("firm.vat.ledgerDiffers", { output: formatMoney(ledgerOutput), input: formatMoney(ledgerInput) })}
      </Note>

      <section aria-labelledby="vat-steps" className="mt-8">
        <h2 id="vat-steps" className="mb-3 text-base font-semibold">
          {t("firm.vat.steps", { month })}
        </h2>
        <ol className="divide-y divide-rule rounded-(--r-lg) border border-rule">
          {STEPS.map(([title, help], i) => (
            <li key={title} className="p-4" aria-current={i + 1 === vat.step ? "step" : undefined}>
              <span className="block font-medium">
                {i + 1}. {t(title)}
              </span>
              <span className="block text-sm text-ink-2">{t(help)}</span>
              {i + 1 === vat.step && (
                <div className="mt-3">
                  <Button variant="primary" disabledReason={reason}>
                    {t(title)}
                  </Button>
                </div>
              )}
              {i + 1 > vat.step && <span className="mt-1 block text-xs text-ink-2">{t("business.vat.later")}</span>}
            </li>
          ))}
        </ol>
      </section>

      <Section title={t("firm.vat.salesBook")} count={sales.length}>
        <Book invoices={sales} missingNui={vat.blockedBy} t={t} />
      </Section>
      <Section title={t("firm.vat.purchaseBook")} count={purchases.length}>
        <Book invoices={purchases} missingNui={vat.blockedBy} t={t} />
      </Section>
      <div className="mt-6">
        <DisabledActions labels={[t("firm.vat.export")]} reason={t("business.reason.database")} primary={false} />
      </div>
    </>
  );
}
