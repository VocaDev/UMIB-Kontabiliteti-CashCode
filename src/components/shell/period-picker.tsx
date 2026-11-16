"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { periodKey, type AccountingPeriod } from "@/modules/periods/calendar";
import { usePopover } from "./hooks";
import { useT } from "./i18n";
import { Icon } from "./icons";
import type { MessageKey } from "./messages";
import { PERIODS } from "./mock-data";
import { BUSINESS_PERIOD_COOKIE, writeCookie } from "./preferences";

const MONTHS: MessageKey[] = ["month.1", "month.2", "month.3", "month.4", "month.5", "month.6", "month.7", "month.8", "month.9", "month.10", "month.11", "month.12"];

export function PeriodPicker({ showWarning, selected, periods }: {
  showWarning: boolean; selected?: AccountingPeriod; periods?: AccountingPeriod[];
}) {
  const t = useT();
  const router = useRouter();
  const { open, toggle, close, buttonRef, panelRef } = usePopover<HTMLDivElement>();
  const [mockMonth, setMockMonth] = useState(PERIODS.currentMonth);
  const [yearChoice, setYearChoice] = useState<number>();
  const active = selected ?? { year: PERIODS.year, month: mockMonth };
  const year = yearChoice ?? active.year;
  const years = [...new Set(periods?.map((period) => period.year))];
  const name = (month: number, year: number) => `${t(MONTHS[month - 1])} ${year}`;
  const older = selected
    ? periods?.findLast((period) => period.status === "open" && periodKey(period) < periodKey(selected))
    : { month: PERIODS.sealedThrough + 1, year: PERIODS.year };
  const warning = showWarning && older && (selected || older.month < PERIODS.currentMonth);

  return (
    <div className="shell-pop-wrap">
      <button ref={buttonRef} type="button" className="shell-tool shell-period"
        aria-haspopup="dialog" aria-expanded={open} onClick={toggle}>
        <Icon name="calendar" />
        <span className="shell-period-text">
          {t("period.label")} <b>{name(active.month, active.year)}</b>
          {warning && <span className="shell-warn"> {t("period.olderOpen", { period: name(older.month, older.year) })}</span>}
        </span>
      </button>
      {open && (
        <div ref={panelRef} className="shell-pop shell-pop-end" role="dialog" aria-label={t("period.choose")}>
          <div className="shell-pop-heading">
            {years.length > 1 ? (
              <select aria-label={t("data.chooseYear")} value={year} onChange={(event) => setYearChoice(parseInt(event.target.value, 10))}>
                {years.map((value) => <option key={value}>{value}</option>)}
              </select>
            ) : t("period.year", { year })}
          </div>
          <div className="shell-months">
            {MONTHS.map((key, index) => {
              const m = index + 1;
              const real = periods?.find((period) => period.year === year && period.month === m);
              const status = periods
                ? real && (real.status === "sealed" ? "period.sealed" : "period.open")
                : m <= PERIODS.sealedThrough ? "period.sealed" : m <= PERIODS.currentMonth ? "period.open" : null;
              return (
                <button key={key} type="button" className="shell-month" disabled={!status}
                  aria-pressed={m === active.month && year === active.year}
                  aria-label={status ? t("period.month", { month: name(m, year), status: t(status) }) : name(m, year)}
                  onClick={() => {
                    if (real) {
                      writeCookie(BUSINESS_PERIOD_COOKIE, periodKey(real));
                      router.refresh();
                    } else {
                      setMockMonth(m);
                    }
                    close();
                  }}>
                  {t(key).slice(0, 3)}
                  <small className={status === "period.sealed" ? "shell-sealed" : undefined}>{status && t(status)}</small>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
