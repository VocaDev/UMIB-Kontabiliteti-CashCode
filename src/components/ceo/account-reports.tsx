import type { ReactNode } from "react";
import { formatMoney, sumCents } from "../../lib/money";
import { getOwnerAccountCard } from "../../modules/ledger/owner-queries";
import type { Chart } from "../../modules/ledger/queries";
import { periodKey } from "../../modules/periods/calendar";
import type { PeriodContext } from "../../modules/periods/queries";
import { ExportLink } from "../business/export-link";
import { formatDate, type T } from "../business/i18n";
import { Disclosure, Eur, Note, Section, Tile, Tiles } from "../business/parts";
import type { Lang } from "../shell/messages";
import { buttonClass } from "../ui/Button";
import { CONTROL } from "../ui/Field";

type Account = Chart["balances"][number];
type ReportProps = { context: PeriodContext; chart: Chart; lang: Lang; t: T };
const columns = ["opening", "debit", "credit", "closing"] as const;
const zero = BigInt(0);
const activeAccounts = ({ balances }: Chart) => balances.filter((row) => columns.some((key) => row[key] !== zero));
const accountLabel = (account: Account, lang: Lang) => `${account.code} · ${lang === "sq" ? account.nameSq : account.nameEn}`;
const balanceLabels = (t: T) => ({
  opening: t("export.opening"), debit: t("books.debit"), credit: t("books.credit"), closing: t("export.closing"),
});

type Amount = { label: string; value: bigint };

export function ReportTable({ label, headings, amounts, children, footer }: {
  label: string; headings: string[]; amounts: string[]; children: ReactNode; footer?: ReactNode;
}) {
  return <table role="table" aria-label={label} className="block w-full text-sm md:table">
    <thead role="rowgroup" className="text-[13px] text-ink-3 max-md:sr-only">
      <tr role="row" className="border-b border-rule text-left">
        {headings.map((heading) => <th key={heading} role="columnheader" scope="col" className="py-2 pr-3 font-normal">{heading}</th>)}
        {amounts.map((heading) => <th key={heading} role="columnheader" scope="col" className="py-2 pl-3 text-right font-normal">{heading}</th>)}
      </tr>
    </thead>
    <tbody role="rowgroup" className="block md:table-row-group">{children}</tbody>
    {footer && <tfoot role="rowgroup" className="block font-semibold md:table-footer-group">{footer}</tfoot>}
  </table>;
}

export function ReportRow({ children, amounts, date }: { children: ReactNode; amounts: Amount[]; date?: { label: string; value: string } }) {
  return <tr role="row" className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 border-b border-rule py-3 md:table-row">
    {date && <td role="cell"
      className="col-span-2 row-start-2 flex justify-between gap-3 text-ink-2 tabular-nums md:table-cell md:py-3 md:pr-3 md:align-top">
      <span aria-hidden className="text-[13px] text-ink-3 md:hidden">{date.label}</span>
      {date.value}
    </td>}
    <th role="rowheader" scope="row"
      className="col-start-1 row-start-1 min-w-0 text-left font-medium wrap-anywhere md:py-3 md:pr-3 md:align-top">
      {children}
    </th>
    {amounts.map(({ label, value }, index) => (
      <td key={label} role="cell" className={`text-right tabular-nums md:table-cell md:py-3 md:pl-3 md:align-top ${
        index === amounts.length - 1
          ? "col-start-2 row-start-1 flex flex-col-reverse items-end justify-end"
          : "col-span-2 flex justify-between gap-3"
      }`}>
        <span aria-hidden className="text-[13px] font-normal text-ink-3 md:hidden">{label}</span>
        <Eur value={value} />
      </td>
    ))}
  </tr>;
}

export function TrialBalance({ chart, context: { period }, lang, t, accountHref }: ReportProps & {
  accountHref: (code: string) => string;
}) {
  const accounts = activeAccounts(chart);
  const labels = balanceLabels(t);
  const totals = columns.map((key) => ({ label: labels[key], value: sumCents(accounts.map((row) => row[key])) }));
  const title = t("ceo.reports.trial");
  return <>
    <Tiles>{totals.map(({ label, value }) => <Tile key={label} label={label} value={value} />)}</Tiles>
    <Section title={title}>
      {accounts.length ? (
        <ReportTable label={title} headings={[t("books.account")]} amounts={columns.map((key) => labels[key])}
          footer={<ReportRow amounts={totals}><span className="font-semibold">{t("books.total")}</span></ReportRow>}>
          {accounts.map((account) => (
            <ReportRow key={account.id} amounts={columns.map((key) => ({ label: labels[key], value: account[key] }))}>
              <a href={accountHref(account.code)} className="text-link underline">{accountLabel(account, lang)}</a>
            </ReportRow>
          ))}
        </ReportTable>
      ) : <p className="text-sm text-ink-2">{t("data.noBalances")}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <ExportLink path="/api/export/trial-balance" params={{ format: "xlsx" }} period={period}>{t("export.trialBalanceExcel")}</ExportLink>
        <ExportLink path="/api/export/trial-balance" params={{ format: "csv" }} period={period}>{t("export.trialBalance")}</ExportLink>
      </div>
    </Section>
  </>;
}

export async function AccountCard({ chart, context, lang, t, accountCode, pdf }: ReportProps & {
  accountCode?: string; pdf?: string;
}) {
  const account = accountCode === undefined ? activeAccounts(chart)[0] ?? chart.balances[0]
    : chart.balances.find(({ code }) => code === accountCode);
  const rows = account ? await getOwnerAccountCard(context, account) : [];
  const closing = rows.at(-1)?.running ?? account?.opening;
  const consistent = closing === account?.closing;
  const labels = balanceLabels(t);
  const dateLabel = t("export.date");
  const lineLabels = [labels.debit, labels.credit, t("ceo.reports.running")];
  return <>
    {account && consistent && (
      <Tiles>{columns.map((key) => <Tile key={key} label={labels[key]} value={account[key]} />)}</Tiles>
    )}
    <Section title={t("ceo.reports.card")}>
      {chart.balances.length > 0 && <form action="/reports" method="get" className="mb-3 flex flex-col gap-2 md:flex-row md:items-end">
        <input type="hidden" name="tab" value="card" />
        {pdf && <input type="hidden" name="pdf" value={pdf} />}
        <label className="min-w-0 text-[13px] text-ink-2 md:flex-1">
          {t("ceo.reports.account")}
          <select name="account" required defaultValue={account?.code ?? ""}
            className={`${CONTROL} mt-1 block min-w-0 border-input text-sm`}>
            <option value="" disabled>{t("ceo.reports.account")}</option>
            {chart.balances.map((row) => <option key={row.id} value={row.code}>{accountLabel(row, lang)}</option>)}
          </select>
        </label>
        <button type="submit" className={buttonClass("soft")}>{t("ceo.reports.showAccount")}</button>
      </form>}
      {!account ? <p className="text-sm text-ink-2">{t("ceo.reports.unknownAccount")}</p> : !consistent ? (
        <Note tone="warn">{t("ceo.reports.updated")}</Note>
      ) : <>
        <h3 className="mb-3 text-sm font-medium wrap-anywhere">{accountLabel(account, lang)}</h3>
        {rows.length ? (
          <ReportTable label={accountLabel(account, lang)} headings={[dateLabel, `${t("export.entryNo")} · ${t("export.description")}`]}
            amounts={lineLabels}>
            {rows.map((row) => (
              <ReportRow key={row.id} date={{ label: dateLabel, value: formatDate(row.entry_date) }}
                amounts={[row.debit, row.credit, row.running].map((value, index) => ({ label: lineLabels[index], value }))}>
                {row.description}
                <span className="block text-[13px] font-normal text-ink-3">{row.entry_no}</span>
              </ReportRow>
            ))}
          </ReportTable>
        ) : <p className="text-sm text-ink-2">{t("ceo.reports.noLines")}</p>}
        <Disclosure label={t("business.explain")}>
          <p className="wrap-anywhere">{t("ceo.reports.closingExplain", {
            opening: formatMoney(account.opening), debit: formatMoney(account.debit),
            credit: formatMoney(account.credit), closing: formatMoney(account.closing),
          })}</p>
        </Disclosure>
        <a href={`/api/export/account-card?${new URLSearchParams({ account: account.code, format: "xlsx", period: periodKey(context.period) })}`}
          download className={`mt-3 ${buttonClass("soft")}`}>
          {t("ceo.reports.cardExcel")}
        </a>
      </>}
    </Section>
  </>;
}
