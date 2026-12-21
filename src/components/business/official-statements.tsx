// "Pasqyrat zyrtare" (#238): the five annual statements, this year beside last year, for own business, the
// accountant's open client and the CEO. It only reads. The annual pack is the same rows as one PDF.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import type { ReactNode } from "react";
import { getClosedYear, getStatement, STATEMENTS, type NoteTable, type Pair, type Statement, type StatementGroup } from "../../modules/reports/statements";
import { ReportRow, ReportTable } from "../ceo/account-reports";
import { OwnerPdfStatus } from "../ceo/pdf-status";
import { TabNav } from "../ceo/tab-nav";
import type { Lang } from "../shell/messages";
import { Money } from "../ui/Money";
import { PeriodPage } from "./data-page";
import type { T } from "./i18n";
import { LinkButton, Note, PageHeader, Section } from "./parts";
import { PdfButton } from "./pdf-export";
import { kosovoDate, YearSwitch } from "./year-parts";

type I18n = { lang: Lang; t: T };
const zero = BigInt(0);
const nameOf = (line: { code: string; nameSq: string; nameEn: string }, lang: Lang) => `${line.code} ${lang === "sq" ? line.nameSq : line.nameEn}`;

const CELL = "py-2 pl-3 text-right align-top";

/** Two columns of amounts, this year first. The names wrap, so it fits a phone without scrolling. */
function PairTable({ label, year, children }: { label: string; year: number; children: ReactNode }) {
  return (
    <table className="w-full text-[13px] sm:text-sm">
      <caption className="sr-only">{label}</caption>
      <thead className="text-ink-3">
        <tr className="border-b border-rule">
          <td />
          {[year, year - 1].map((column) => (
            <th key={column} scope="col" className="py-2 pl-3 text-right font-normal tabular-nums sm:w-36">{column}</th>
          ))}
        </tr>
      </thead>
      {children}
    </table>
  );
}

function PairRow({ label, value, strong }: { label: string; value: Pair; strong?: boolean }) {
  return (
    <tr className={`border-b border-rule ${strong ? "font-semibold" : ""}`}>
      <th scope="row" className={`py-2 text-left align-top wrap-anywhere ${strong ? "" : "font-normal"}`}>{label}</th>
      <td className={CELL}><Money value={value.amount} /></td>
      <td className={`${CELL} ${strong ? "" : "text-ink-2"}`}><Money value={value.prior} /></td>
    </tr>
  );
}

/** A titled group of accounts and its total. `extra` goes between the accounts and the total. */
function Group({ title, total, group, value = group, extra, lang }: {
  title: string; total: string; group: StatementGroup; value?: Pair; extra?: ReactNode; lang: Lang;
}) {
  return (
    <tbody>
      <tr><th scope="rowgroup" colSpan={3} className="pt-5 pb-1 text-left font-medium">{title}</th></tr>
      {group.lines.map((line) => <PairRow key={line.code} label={nameOf(line, lang)} value={line} />)}
      {extra}
      <PairRow label={total} value={value} strong />
    </tbody>
  );
}

/** The figure a statement ends on, set apart from the groups above it. */
function LastRow({ label, value }: { label: string; value: Pair }) {
  return <tbody><tr aria-hidden><td colSpan={3} className="h-5" /></tr><PairRow label={label} value={value} strong /></tbody>;
}

function NotesTable({ table: { section, lines, total }, year, lang, t }: { table: NoteTable; year: number } & I18n) {
  const columns = [["prior", t("year.notes.end", { year: year - 1 })], ["opening", t("year.notes.opening")],
    ["movement", t("year.notes.movement")], ["closing", t("year.notes.end", { year })]] as const;
  const title = t(`year.notes.${section}`);
  const amounts = (row: NoteTable["total"]) => columns.map(([key, label]) => ({ label, value: row[key] }));
  return (
    <Section title={title}>
      {lines.length ? (
        <ReportTable label={title} headings={[t("books.account")]} amounts={columns.map(([, label]) => label)}
          footer={<ReportRow amounts={amounts(total)}><span className="font-semibold">{t("books.total")}</span></ReportRow>}>
          {lines.map((line) => <ReportRow key={line.code} amounts={amounts(line)}>{nameOf(line, lang)}</ReportRow>)}
        </ReportTable>
      ) : <p className="text-sm text-ink-2">{t("year.notes.none")}</p>}
    </Section>
  );
}

function rowsOf(statement: Exclude<Statement, { kind: "notes" }>, { lang, t }: I18n): ReactNode {
  if (statement.kind === "balance") {
    const { assets, liabilities, equity, result, totalEquity, total } = statement;
    return <>
      <Group title={t("year.row.assets")} total={t("year.row.totalAssets")} group={assets} lang={lang} />
      <Group title={t("year.row.liabilities")} total={t("year.row.totalLiabilities")} group={liabilities} lang={lang} />
      <Group title={t("year.row.equity")} total={t("year.row.totalEquity")} group={equity} value={totalEquity} lang={lang}
        extra={(result.amount !== zero || result.prior !== zero) && <PairRow label={t("year.row.unclosedResult")} value={result} />} />
      <LastRow label={t("year.row.total")} value={total} />
    </>;
  }
  if (statement.kind === "income") return <>
    <Group title={t("year.row.revenue")} total={t("year.row.totalRevenue")} group={statement.revenue} lang={lang} />
    <Group title={t("year.row.expenses")} total={t("year.row.totalExpenses")} group={statement.expenses} lang={lang} />
    <LastRow label={t("year.row.result")} value={statement.result} />
  </>;
  if (statement.kind === "cash") return <>
    <tbody><PairRow label={t("year.row.cashOpening")} value={statement.opening} strong /></tbody>
    {(["operating", "investing", "financing"] as const).map((activity) => (
      <Group key={activity} title={t(`year.row.${activity}`)} total={t(`year.row.${activity}.total`)} group={statement[activity]} lang={lang} />
    ))}
    <LastRow label={t("year.row.cashClosing")} value={statement.closing} />
  </>;
  return <tbody>
    <PairRow label={t("year.row.equityOpening")} value={statement.opening} strong />
    <PairRow label={t("year.row.result")} value={statement.result} />
    <PairRow label={t("year.row.newCapital")} value={statement.newCapital} />
    <PairRow label={t("year.row.withdrawals")} value={statement.withdrawals} />
    <PairRow label={t("year.row.equityClosing")} value={statement.closing} strong />
  </tbody>;
}

export function StatementView({ statement, year, lang, t }: { statement: Statement; year: number } & I18n) {
  if (statement.kind === "notes") return (
    <>
      <Section title={t("year.notes.policies")}>
        <ul className="flex list-disc flex-col gap-2 pl-5 text-sm">
          {statement.policies.map((policy) => <li key={policy}>{t(`year.statement.policy.${policy}`)}</li>)}
        </ul>
      </Section>
      {statement.tables.map((table) => <NotesTable key={table.section} table={table} year={year} lang={lang} t={t} />)}
    </>
  );
  const title = t(`year.statement.${statement.kind}.title`);
  return <Section title={title}><PairTable label={title} year={year}>{rowsOf(statement, { lang, t })}</PairTable></Section>;
}

/** `reports`: the Raportet page this one belongs to. */
export function OfficialStatementsScreen({ reports, tab, pdf }: { reports: "/business-reports" | "/reports"; tab?: string; pdf?: string }) {
  const selected = STATEMENTS.find((kind) => kind === tab) ?? "balance";
  const page = `${reports}/official`;
  return <PeriodPage titleKey="business.reports.official" render={async (context, { lang, t }) => {
    const { year } = context.period;
    const december = context.periods.find((period) => period.year === year && period.month === 12);
    const [statement, closed, status] = await Promise.all([getStatement(context, year, selected), getClosedYear(context, year),
      OwnerPdfStatus({ context, jobId: pdf, t })]);
    return (
      <>
        <PageHeader title={t("business.reports.official")} lede={t("year.statements.lede", { company: context.company.name, year, prior: year - 1 })}>
          <LinkButton href={reports}>{t("nav.reports")}</LinkButton>
          {december && <PdfButton primary kind="annual_pack" target={december.id} back={page} label={t("year.statements.pack")} />}
        </PageHeader>
        <YearSwitch periods={context.periods} year={year} t={t} />
        {status}
        <Note>{closed ? t("year.statements.closed", { year, date: kosovoDate(closed.closedAt) }) : t("year.statements.open", { year })}</Note>
        <div className="mt-6 text-sm font-medium">
          <TabNav label={t("year.statements.tabs")} items={STATEMENTS.map((kind) => ({
            href: `${page}?${new URLSearchParams({ tab: kind, ...(pdf && { pdf }) })}`, label: t(`year.statement.${kind}`),
            current: kind === selected ? "page" as const : undefined,
          }))} />
        </div>
        <StatementView statement={statement} year={year} lang={lang} t={t} />
      </>
    );
  }} />;
}
