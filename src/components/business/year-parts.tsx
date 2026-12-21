// What Viti, Pasqyrat zyrtare and an open December share (#238).
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { formatMoney } from "../../lib/money";
import type { PeriodContext } from "../../modules/periods/queries";
import { getYearClose, type YearClose } from "../../modules/reports/year-close";
import { CloseYear } from "./close-year";
import { GoToMonth } from "./go-to-month";
import type { T } from "./i18n";
import { LinkButton } from "./parts";

/** The date of a moment in Kosovo: "2027-01-12T22:30:00+00:00" → "12.01.2027". */
export const kosovoDate = (moment: string) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Belgrade", dateStyle: "short" }).format(new Date(moment)).split("-").reverse().join(".");

/** The other years of the company that have begun, so last year is one click away in January. */
export function YearSwitch({ periods, year, t }: Pick<PeriodContext, "periods"> & { year: number; t: T }) {
  const today = Number(kosovoDate(new Date().toISOString()).slice(-4));
  const years = [...new Set(periods.map((period) => period.year))].filter((other) => other === year || other <= today).sort((a, b) => a - b);
  if (years.length < 2) return null;
  return (
    <nav aria-label={t("year.switch")} className="-mt-4 mb-6 flex flex-wrap gap-x-4 gap-y-1 text-sm">
      {years.map((other) => other === year ? <span key={other} aria-current="true" className="font-semibold">{other}</span>
        : <GoToMonth key={other} periodKey={`${other}-12`} label={String(other)} />)}
    </nav>
  );
}

/** "Mbylle vitin", open only to the admin and only when year_close_check has nothing left. */
export function CloseYearButton({ context: { company, role }, close, t }: { context: Pick<PeriodContext, "company" | "role">; close: YearClose; t: T }) {
  const ended = close.items.find((item) => item.kind === "ended")?.state === "done";
  const blocked = role !== "admin" ? t("year.close.error.KX006") : !ended ? t("year.close.notEnded", { next: close.year + 1 })
    : !close.ready ? t("year.close.notReady") : undefined;
  return <CloseYear key={`${company.id}-${close.year}`} companyId={company.id} companyName={company.name} year={close.year}
    result={formatMoney(close.result)} hasActivity={close.hasActivity} blocked={blocked} />;
}

/**
 * In place of "Vulos muajin" on an open December, for the admin: December is sealed by the close of the
 * year, with the closing entry in it (KX026), so this is where December closes from the month's page.
 */
export async function CloseDecember({ context, t }: { context: PeriodContext; t: T }) {
  const close = await getYearClose(context, context.period.year);
  return <>
    <LinkButton href="/year-end">{t("year.close.list")}</LinkButton>
    <CloseYearButton context={context} close={close} t={t} />
  </>;
}
