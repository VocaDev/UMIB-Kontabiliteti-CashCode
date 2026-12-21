import { PeriodPage } from "@/components/business/data-page";
import { monthName, pageMetadata } from "@/components/business/i18n";
import { PageHeader } from "@/components/business/parts";
import { LinesTable } from "@/components/business/ledger-account";
import { buttonClass } from "@/components/ui";
import { readMode } from "@/components/shell/server";
import { getAccountCard } from "@/modules/ledger";
import { getChart } from "@/modules/ledger/queries";
import { fromCents } from "@/lib/money";
import { linesMatch } from "@/modules/reports/general-ledger";
import { periodKey } from "@/modules/periods/calendar";
import { redirect } from "next/navigation";

export const generateMetadata = () => pageMetadata("ceo.reports.card");

export default async function AccountCardPage({ searchParams }: PageProps<"/account-card">) {
  const [mode, query] = await Promise.all([readMode(), searchParams]);
  if (mode === "owner") redirect("/reports?tab=card");
  if (mode !== "firm" && mode !== "business") redirect("/users");
  const requested = typeof query.account === "string" ? query.account : undefined;

  return <PeriodPage titleKey="ceo.reports.card" render={async (context, { lang, t }) => {
    const { balances } = await getChart(context);
    const account = requested ? balances.find(({ code }) => code === requested) : balances[0];
    const rows = account ? await getAccountCard(context, account) : [];
    const consistent = account && linesMatch(account, rows) &&
      (rows.at(-1)?.running ?? account.opening) === account.closing;
    const label = (row: typeof balances[number]) => row.code + " · " + (lang === "sq" ? row.nameSq : row.nameEn);
    return <>
      <PageHeader title={t("ceo.reports.card")} lede={context.company.name + " · " + monthName(t, context.period)} />
      {balances.length > 0 && <form action="/account-card" className="mb-4 flex flex-wrap items-end gap-3">
        <label className="w-full max-w-md text-sm">
          {t("ceo.reports.account")}
          <select name="account" defaultValue={account?.code ?? ""} required className="mt-1 h-10 w-full min-w-0 rounded-(--r) border border-input bg-field px-2">
            <option value="" disabled>{t("ceo.reports.account")}</option>
            {balances.map((row) => <option value={row.code} key={row.id}>{label(row)}</option>)}
          </select>
        </label>
        <button className={buttonClass("primary")}>{t("ceo.reports.showAccount")}</button>
      </form>}
      {!account ? <p>{t(balances.length ? "ceo.reports.unknownAccount" : "data.noAccounts")}</p>
        : !consistent ? <p role="alert">{t("ceo.reports.updated")}</p>
        : <>
          <h2 className="mb-3 font-medium">{label(account)}</h2>
          {rows.length === 0 && <p className="mb-3 text-sm text-ink-2">{t("ceo.reports.noLines")}</p>}
          <LinesTable name={label(account)} figures={{
            opening: fromCents(account.opening), debit: fromCents(account.debit),
            credit: fromCents(account.credit), closing: fromCents(rows.at(-1)?.running ?? account.opening),
          }} entryLinks="journal" complete lines={rows.map((line) => ({
            id: line.id, entryId: line.entry_id, seq: line.seq, date: line.entry_date, entryNo: line.entry_no,
            description: line.description, partner: line.partner, debit: fromCents(line.debit),
            credit: fromCents(line.credit), running: fromCents(line.running),
          }))} />
          <a className={buttonClass("soft") + " mt-4"} download
            href={"/api/export/account-card?" + new URLSearchParams({ account: account.code, period: periodKey(context.period), format: "xlsx" })}>
            {t("ceo.reports.cardExcel")}
          </a>
        </>}
    </>;
  }} />;
}
