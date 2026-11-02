"use client";

import { useState } from "react";
import { usePopover } from "./hooks";
import { useT } from "./i18n";
import { Icon } from "./icons";
import type { MessageKey } from "./messages";
import { PERIODS } from "./mock-data";

const MONTHS: MessageKey[] = ["month.1", "month.2", "month.3", "month.4", "month.5", "month.6", "month.7", "month.8", "month.9", "month.10", "month.11", "month.12"];

// The open period, with a warning while an older month is still open.
// It opens a month grid that shows which months are sealed.
export function PeriodPicker({ showWarning }: { showWarning: boolean }) {
  const t = useT();
  const { open, toggle, close, buttonRef, panelRef } = usePopover<HTMLDivElement>();
  const [month, setMonth] = useState(PERIODS.currentMonth);

  const name = (m: number) => `${t(MONTHS[m - 1])} ${PERIODS.year}`;
  const oldestOpen = PERIODS.sealedThrough + 1;
  const warning = showWarning && oldestOpen < PERIODS.currentMonth;

  return (
    <div className="shell-pop-wrap">
      <button
        ref={buttonRef}
        type="button"
        className="shell-tool shell-period"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={toggle}
      >
        <Icon name="calendar" />
        <span className="shell-period-text">
          {t("period.label")} <b>{name(month)}</b>
          {warning && <span className="shell-warn"> {t("period.olderOpen", { period: name(oldestOpen) })}</span>}
        </span>
      </button>
      {open && (
        <div ref={panelRef} className="shell-pop shell-pop-end" role="dialog" aria-label={t("period.choose")}>
          <div className="shell-pop-heading">{t("period.year", { year: PERIODS.year })}</div>
          <div className="shell-months">
            {MONTHS.map((key, index) => {
              const m = index + 1;
              const status = m <= PERIODS.sealedThrough ? "period.sealed" : m <= PERIODS.currentMonth ? "period.open" : null;
              return (
                <button
                  key={key}
                  type="button"
                  className="shell-month"
                  disabled={!status}
                  aria-pressed={m === month}
                  aria-label={status ? t("period.month", { month: name(m), status: t(status) }) : name(m)}
                  onClick={() => {
                    setMonth(m);
                    close();
                  }}
                >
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
