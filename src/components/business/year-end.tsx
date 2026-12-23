// Viti: what is left before the year can close, "Mbylle vitin", and the closed year (#221, #238).
// Relative imports, so vitest can load this file (it has no "@/" alias).
import Link from "next/link";
import { periodKey } from "../../modules/periods/calendar";
import { STATEMENTS } from "../../modules/reports/statements";
import { getStockMonth, needsCount } from "../../modules/ledger/stock-queries";
import { getYearClose, type YearClose, type YearItem } from "../../modules/reports/year-close";
import type { MessageKey } from "../shell/messages";
import { StatusTag } from "../ui";
import { PeriodPage } from "./data-page";
import { FilingLink } from "./filing-link";
import type { T } from "./i18n";
import { Eur, List, Note, PageHeader, Row, Section } from "./parts";
import { CloseYearButton, kosovoDate, YearSwitch } from "./year-parts";

/** The page that fixes a missing row. TVSH and the months have their own pages in freelance mode. */
function fixPath(kind: YearItem["kind"], firm: boolean): string | null {
  switch (kind) {
    case "months": case "december": case "decemberSealed": return firm ? "/periods" : "/month";
    case "vat": return firm ? "/vat" : "/month";
    case "depreciation": return "/equipment";
    case "payroll": return "/salaries";
    case "earlierYear": return "/year-end";
    case "account": return "/chart-of-accounts";
    default: return null;
  }
}

const TONE = { done: "ok", waiting: "neutral", missing: "warn" } as const;
const TAG = { done: "business.month.ok", waiting: "year.check.waiting", missing: "business.month.missing" } as const;
const TEXT = { done: "done", waiting: "waiting", missing: "open" } as const;

function CheckRow({ item, year, firm, t }: { item: YearItem; year: number; firm: boolean; t: T }) {
  const path = item.state === "missing" ? fixPath(item.kind, firm) : null;
  const month = item.kind === "earlierYear" ? 12 : item.month;
  const label = item.kind === "earlierYear" ? String(item.year)
    : month ? t("business.month.goTo", { month: t(`month.${month}` as MessageKey) }) : t("business.month.fix");
  return (
    <Row aside={<StatusTag tone={TONE[item.state]}>{t(TAG[item.state])}</StatusTag>}>
      <span>{t(`year.check.${item.kind}.${TEXT[item.state]}` as MessageKey, { year, next: year + 1, earlier: item.year ?? "" })}</span>
      {path && <> <FilingLink href={path} label={label} period={month ? periodKey({ year: item.year ?? year, month }) : undefined} /></>}
    </Row>
  );
}

function ClosedYearSection({ year, closed, t }: { year: number; closed: NonNullable<YearClose["closed"]>; t: T }) {
  return (
    <Section title={t("year.closed.title", { year })}>
      <List>
        <Row aside={<StatusTag tone="ok">{t("year.closed.tag")}</StatusTag>}>
          <span className="block font-medium">{t("year.closed.at", { date: kosovoDate(closed.closedAt) })}</span>
          <span className="block text-sm text-ink-2">{t("year.closed.help", { year })}</span>
        </Row>
        <Row aside={<Eur value={closed.result} className="font-semibold" />}>
          <span className="block font-medium">{t("year.closed.result")}</span>
          {closed.entryId
            ? <FilingLink href={`/journal#entry-${closed.entryId}`} period={periodKey({ year, month: 12 })} label={t("year.closed.entry")} />
            : <span className="block text-sm text-ink-2">{t("year.closed.noEntry")}</span>}
        </Row>
      </List>
    </Section>
  );
}

export function YearEndScreen({ firm = false }: { firm?: boolean } = {}) {
  const statements = firm ? "/reports/official" : "/business-reports/official";
  return <PeriodPage titleKey="nav.yearEnd" render={async (context, { t }) => {
    const { year } = context.period;
    const december = context.periods.find((p) => p.year === year && p.month === 12);
    const [close, stock] = await Promise.all([getYearClose(context, year), december ? getStockMonth({ db: context.db, period: december }) : null]);
    return (
      <>
        <PageHeader title={t("nav.yearEnd")} lede={`${context.company.name} · ${year}`}>
          {!close.closed && <CloseYearButton context={context} close={close} t={t} />}
        </PageHeader>
        <YearSwitch periods={context.periods} year={year} t={t} />
        {!close.closed && needsCount(stock) && <Note>{t("stock.year")}{" "}
          <FilingLink href={firm ? "/periods" : "/month"} label={t("business.month.fix")} period={periodKey({ year, month: 12 })} /></Note>}
        {close.closed ? <ClosedYearSection year={year} closed={close.closed} t={t} /> : (
          <Section title={t("filing.checklist")}>
            <List>{close.items.map((item) => <CheckRow key={item.kind} item={item} year={year} firm={firm} t={t} />)}</List>
            {close.warnings.map(({ kind, months }) => (
              <Note key={kind} tone="warn">{t(`year.warning.${kind}`, { months: months.map((month) => t(`month.${month}` as MessageKey)).join(", ") })}</Note>
            ))}
          </Section>
        )}
        <Section title={t("business.reports.official")}>
          <p className="mb-3 text-sm text-ink-2">{t("year.statements.intro", { year, prior: year - 1 })}</p>
          <List>{STATEMENTS.map((kind) => (
            <Row key={kind}><Link href={`${statements}?tab=${kind}`} className="font-medium text-link underline">{t(`year.statement.${kind}`)}</Link></Row>
          ))}</List>
        </Section>
      </>
    );
  }} />;
}
