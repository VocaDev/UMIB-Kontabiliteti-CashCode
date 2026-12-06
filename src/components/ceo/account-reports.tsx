import { formatMoney, sumCents } from "../../lib/money";
import { getOwnerAccountCard } from "../../modules/ledger/owner-queries";
import type { Chart } from "../../modules/ledger/queries";
import { periodKey } from "../../modules/periods/calendar";
import type { PeriodContext } from "../../modules/periods/queries";
import { ExportLink } from "../business/export-link";
import { formatDate, type T } from "../business/i18n";
import { Disclosure, List, Note, Section } from "../business/parts";
import type { Lang } from "../shell/messages";
import { MoneyFields } from "./money-fields";

type Account = Chart["balances"][number];
type ReportProps = { context: PeriodContext; chart: Chart; lang: Lang; t: T };
const columns = ["opening", "debit", "credit", "closing"] as const;
const zero = BigInt(0);
const activeAccounts = ({ balances }: Chart) => balances.filter((row) => columns.some((key) => row[key] !== zero));
const accountLabel = (account: Account, lang: Lang) => `${account.code} · ${lang === "sq" ? account.nameSq : account.nameEn}`;

export function TrialBalance({ chart, context: { period }, lang, t, accountHref }: ReportProps & {
  accountHref: (code: string) => string;
}) {
  const accounts = activeAccounts(chart);
  const labels = { opening: t("export.opening"), debit: t("books.debit"), credit: t("books.credit"), closing: t("export.closing") };
  return <Section title={t("ceo.reports.trial")}>
    {accounts.length === 0 && <p className="mb-3 text-ink-2">{t("data.noBalances")}</p>}
    <List>
      {accounts.map((account) => <li key={account.id} className="min-w-0 p-4">
        <a href={accountHref(account.code)} className="font-medium text-link underline wrap-anywhere">
          {accountLabel(account, lang)}
        </a>
        <MoneyFields fields={columns.map((key) => ({ label: labels[key], value: account[key] }))} />
      </li>)}
      <li className="rounded-(--r-lg) bg-soft p-4">
        <p className="font-semibold">{t("books.total")}</p>
        <MoneyFields fields={columns.map((key) => ({ label: labels[key], value: sumCents(accounts.map((row) => row[key])) }))} />
      </li>
    </List>
    <div className="mt-3 flex flex-wrap gap-2">
      <ExportLink path="/api/export/trial-balance" params={{ format: "xlsx" }} period={period}>{t("export.trialBalanceExcel")}</ExportLink>
      <ExportLink path="/api/export/trial-balance" params={{ format: "csv" }} period={period}>{t("export.trialBalance")}</ExportLink>
    </div>
  </Section>;
}

export async function AccountCard({ chart, context, lang, t, accountCode, pdf }: ReportProps & {
  accountCode?: string; pdf?: string;
}) {
  const account = accountCode === undefined ? activeAccounts(chart)[0] ?? chart.balances[0]
    : chart.balances.find(({ code }) => code === accountCode);
  const rows = account ? await getOwnerAccountCard(context, account) : [];
  const closing = rows.at(-1)?.running ?? account?.opening;
  const consistent = closing === account?.closing;
  return <Section title={t("ceo.reports.card")}>
    {chart.balances.length > 0 && <form action="/reports" method="get" className="mb-4 flex flex-wrap items-end gap-2">
      <input type="hidden" name="tab" value="card" />
      {pdf && <input type="hidden" name="pdf" value={pdf} />}
      <label className="min-w-0 flex-1 basis-56 text-sm text-ink-2">
        {t("ceo.reports.account")}
        <select name="account" required defaultValue={account?.code ?? ""}
          className="mt-1 block w-full min-w-0 rounded-(--r) border border-rule bg-soft px-3 py-2 text-ink">
          <option value="" disabled>{t("ceo.reports.account")}</option>
          {chart.balances.map((row) => <option key={row.id} value={row.code}>{accountLabel(row, lang)}</option>)}
        </select>
      </label>
      <button className="rounded-(--r) bg-soft px-3 py-2 text-sm font-medium text-ink">{t("ceo.reports.showAccount")}</button>
    </form>}
    {!account ? <p className="text-ink-2">{t("ceo.reports.unknownAccount")}</p> : !consistent ? (
      <Note tone="warn">{t("ceo.reports.updated")}</Note>
    ) : <>
      <h3 className="font-medium wrap-anywhere">{accountLabel(account, lang)}</h3>
      <div className="mb-3"><MoneyFields fields={[{ label: t("export.opening"), value: account.opening }]} /></div>
      {rows.length ? <List>{rows.map((row) => <li key={row.id} className="min-w-0 p-4">
        <p className="font-medium wrap-anywhere">{row.description}</p>
        <p className="text-sm text-ink-2 wrap-anywhere">{formatDate(row.entry_date)} · {row.entry_no}</p>
        <MoneyFields fields={[
          { label: t("books.debit"), value: row.debit },
          { label: t("books.credit"), value: row.credit },
          { label: t("ceo.reports.running"), value: row.running },
        ]} />
      </li>)}</List> : <p className="text-ink-2">{t("ceo.reports.noLines")}</p>}
      <MoneyFields fields={[{ label: t("export.closing"), value: account.closing }]} />
      <Disclosure label={t("business.explain")}>
        <p className="wrap-anywhere">{t("ceo.reports.closingExplain", {
          opening: formatMoney(account.opening), debit: formatMoney(account.debit),
          credit: formatMoney(account.credit), closing: formatMoney(account.closing),
        })}</p>
      </Disclosure>
      <a href={`/api/export/account-card?${new URLSearchParams({ account: account.code, format: "xlsx", period: periodKey(context.period) })}`}
        download className="mt-3 inline-block rounded-(--r) bg-soft px-3 py-2 text-sm font-medium text-ink hover:bg-soft-2">
        {t("ceo.reports.cardExcel")}
      </a>
    </>}
  </Section>;
}
