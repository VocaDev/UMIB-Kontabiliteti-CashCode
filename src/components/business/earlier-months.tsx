// The way forward when earlier months are still open (B17): the months before the company started are sealed
// together, and any other month is the next one to open.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { periodKey } from "../../modules/periods/calendar";
import type { PeriodContext } from "../../modules/periods/queries";
import { getFirstRealMonth, openMonthsBefore } from "../../modules/periods/start";
import { GoToMonth } from "./go-to-month";
import { monthName, type T } from "./i18n";
import { firstOpenBefore } from "./month-close";
import { SealMonthsBeforeStart } from "./seal-month";

export async function earlierMonthsFix({ db, company, period, periods, role }: PeriodContext, t: T) {
  const firstOpen = firstOpenBefore(periods, period);
  if (period.status !== "open" || !firstOpen) return undefined;
  const go = <GoToMonth periodKey={periodKey(firstOpen)} label={t("business.month.goTo", { month: monthName(t, firstOpen) })} />;
  if (role === "owner") return go;
  const unused = openMonthsBefore(periods, period, await getFirstRealMonth(db, company.id));
  if (unused.length < 2) return go;
  return <>{go}<span className="mt-2 block"><SealMonthsBeforeStart key={period.id} periodId={period.id} count={unused.length}
    first={monthName(t, unused[0])} last={monthName(t, unused[unused.length - 1])} /></span></>;
}
