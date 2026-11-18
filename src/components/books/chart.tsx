// Plani kontabël: the Kosovo chart of accounts from the seed (#72), with each account's balance.
import type { MessageKey } from "@/components/shell/messages";
import { formatDate, serverT } from "@/components/business/i18n";
import { DisabledActions, PageHeader, Section } from "@/components/business/parts";
import { Money } from "@/components/ui";
import { DEMO_COMPANY_ID, DEMO_PERIOD as PERIOD, getAccountBalances, getAccounts, periodEnd, type AccountType } from "@/lib/demo";
import { getAccountBalances as getRealBalances, getAccounts as getRealAccounts } from "@/modules/ledger";

const TYPES: [AccountType, MessageKey][] = [
  ["asset", "books.type.asset"],
  ["liability", "books.type.liability"],
  ["equity", "books.type.equity"],
  ["revenue", "books.type.revenue"],
  ["expense", "books.type.expense"],
];

// real is the id of the company in the database (#117): then the accounts and balances come from there.
export async function ChartScreen({ companyId = DEMO_COMPANY_ID, real }: { companyId?: string; real?: string }) {
  const { lang, t } = await serverT();
  const realAccounts = real ? await getRealAccounts(real) : null;
  const accounts = realAccounts ?? (await getAccounts(companyId));
  const balances = realAccounts ? await getRealBalances(real!, realAccounts) : await getAccountBalances(companyId, PERIOD);
  const closing = new Map(balances.map((b) => [b.code, b.closing]));

  return (
    <>
      <PageHeader title={t("nav.chartOfAccounts")} lede={real ? t("ledger.coa.lede", { count: accounts.length }) : t("books.coa.lede", { count: accounts.length, date: formatDate(periodEnd(PERIOD)) })}>
        <DisabledActions labels={[t("books.coa.new"), t("books.coa.import")]} reason={t("business.reason.database")} primary={false} />
      </PageHeader>

      {TYPES.map(([type, label]) => (
        <Section key={type} title={t(label)}>
          <ul className="divide-y divide-rule rounded-(--r-lg) border border-rule text-sm">
            {accounts
              .filter((a) => a.type === type)
              .map((a) => {
                const balance = closing.get(a.code) ?? BigInt(0);
                // A debit balance shows D, a credit balance K, as in the trial balance; none shows a dash.
                const side = balance > BigInt(0) ? "books.dr" : balance < BigInt(0) ? "books.cr" : null;
                return (
                  <li key={a.code} className="flex flex-wrap items-baseline justify-between gap-x-3 px-4 py-2">
                    <span className="min-w-0 flex-1 basis-48">
                      <span className="font-medium tabular-nums">{a.code}</span> {lang === "sq" ? a.nameSq : a.nameEn}
                    </span>
                    <span className="whitespace-nowrap">
                      <Money value={side ? (balance < BigInt(0) ? -balance : balance) : null} />
                      {side && <span className="ml-1 text-xs text-ink-2">{t(side)}</span>}
                    </span>
                  </li>
                );
              })}
          </ul>
        </Section>
      ))}
    </>
  );
}
