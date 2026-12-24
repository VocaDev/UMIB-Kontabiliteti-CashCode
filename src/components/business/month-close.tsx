// The close checklist of an open month, and the lock of a sealed one, on Muaji (#178).
import Link from "next/link";
import type { ReactNode } from "react";
import type { MessageKey } from "../shell/messages";
import { StatusTag } from "../ui";
import { formatMoney } from "../../lib/money";
import { periodKey, type AccountingPeriod } from "../../modules/periods/calendar";
import type { Checklist, MonthClose } from "../../modules/periods/close";
import { ROUND_AMOUNT, WORKING_HOURS, type EntryWarnings } from "../../modules/periods/entry-checks";
import type { T } from "./i18n";
import { OPEN_DRAFTS_ID } from "./open-drafts-id";
import { List, Row } from "./parts";

type Item = {
  id: string; done: boolean; key: "earlier" | "drafts" | "invoices" | "trial" | "chain" | "vat" | "payroll" | "depreciation" | "bank";
  vars?: Record<string, string | number>; fix?: string;
  /** Nothing to check, so neither "in order" nor "missing": a neutral row with its own words. */
  neutral?: { text: MessageKey; tag: MessageKey };
  /** In order for the seal, but worth a look first. */
  warn?: MessageKey;
};

function items(checklist: Checklist, bankFix: string, vatFix?: string): Item[] {
  return [
    { id: "earlier", key: "earlier", done: checklist.earlierOpen === 0, vars: { count: checklist.earlierOpen } },
    { id: "drafts", key: "drafts", done: checklist.openDrafts === 0, vars: { count: checklist.openDrafts }, fix: `#${OPEN_DRAFTS_ID}` },
    { id: "invoices", key: "invoices", done: checklist.draftInvoices === 0, vars: { count: checklist.draftInvoices }, fix: `#${OPEN_DRAFTS_ID}` },
    { id: "trial", key: "trial", done: checklist.trialBalanceOk,
      vars: { debit: formatMoney(checklist.debit), credit: formatMoney(checklist.credit) } },
    { id: "chain", key: "chain", done: checklist.chainOk },
    // Only a month with VAT lines in a VAT-registered company needs its return before the seal.
    ...(checklist.vatRequired ? [{ id: "vat", key: "vat" as const, done: checklist.vatFiled, fix: vatFix }] : []),
    // Only a month with an employee, or with an asset that wears out, needs these entries.
    ...(checklist.payrollRequired ? [{ id: "payroll", key: "payroll" as const, done: checklist.payrollPosted, fix: "/salaries" }] : []),
    ...(checklist.depreciationRequired ? [{ id: "depreciation", key: "depreciation" as const, done: checklist.depreciationPosted, fix: "/equipment" }] : []),
    // One row per bank that doesn't add up at the month's end, or one row saying they all do.
    ...(checklist.bankIssues.length
      ? checklist.bankIssues.map((issue, i) => ({ id: `bank-${i}`, key: "bank" as const, done: false,
        vars: { bank: issue.bankName, amount: formatMoney(issue.difference) }, fix: bankFix }))
      : [{ id: "bank", key: "bank" as const, done: checklist.bankOk, fix: bankFix, vars: { count: checklist.bankOpenLines },
        warn: checklist.bankCompared && checklist.bankOpenLines > 0 ? "period.close.bank.lines" as const : undefined,
        neutral: checklist.bankCompared ? undefined : { text: "period.close.bank.none" as const, tag: "period.close.bank.noneTag" as const } }]),
  ];
}

/**
 * One row per rule of period_checklist, with a tag in words, so it never depends on colour alone.
 * `earlierFix`: the way to the first earlier month that is still open (B17).
 * `vatFix`: the page of the VAT return, when it isn't on this page (#236). `bankFix`: the page of the bank matching.
 */
export function CloseChecklist({ checklist, t, earlierFix, vatFix, bankFix = "/business-bank" }: {
  checklist: Checklist; t: T; earlierFix?: ReactNode; vatFix?: string; bankFix?: string;
}) {
  return (
    <List>
      {items(checklist, bankFix, vatFix).map(({ id, key, done, vars, fix, neutral, warn }) => neutral ? (
        <Row key={id} aside={<StatusTag tone="neutral">{t(neutral.tag)}</StatusTag>}>{t(neutral.text)}</Row>
      ) : warn ? (
        <Row key={id} aside={<StatusTag tone="warn">{t("period.warn.tag")}</StatusTag>}>
          <span>{t(warn, vars)}</span>
          {fix && <> <Link href={fix} className="font-medium text-link underline">{t("business.month.fix")}</Link></>}
        </Row>
      ) : (
        <Row key={id} aside={<StatusTag tone={done ? "ok" : "warn"}>{t(done ? "business.month.ok" : "business.month.missing")}</StatusTag>}>
          <span>{t(`period.close.${key}.${done ? "done" : "open"}` as MessageKey, vars)}</span>
          {!done && fix && <> <Link href={fix} className="font-medium text-link underline">{t("business.month.fix")}</Link></>}
          {!done && key === "earlier" && earlierFix && <> {earlierFix}</>}
        </Row>
      ))}
    </List>
  );
}

const WARNINGS_SHOWN = 5;

/** The two checks that only warn (#352): each entry links to itself in Regjistrimet. Rows of a `List`. */
export function EntryWarningRows({ warnings, t }: { warnings: EntryWarnings; t: T }) {
  const rows = [
    { key: "afterHours", help: t("period.warn.afterHours.help", { from: WORKING_HOURS.from, to: WORKING_HOURS.to }),
      entries: warnings.afterHours.map((e) => ({ id: e.id, label: e.entryNo })) },
    { key: "round", help: t("period.warn.round.help", { min: formatMoney(ROUND_AMOUNT.atLeastCents), step: formatMoney(ROUND_AMOUNT.multipleOfCents) }),
      entries: warnings.round.map((e) => ({ id: e.id, label: `${e.entryNo} (${formatMoney(e.amount)} €)` })) },
  ] as const;
  return rows.map(({ key, help, entries }) => (
    <Row key={key} aside={<StatusTag tone={entries.length ? "warn" : "ok"}>{t(entries.length ? "period.warn.tag" : "business.month.ok")}</StatusTag>}>
      <span className="block">{t(`period.warn.${key}.${entries.length ? "some" : "none"}`, { count: entries.length })}</span>
      <span className="block text-sm text-ink-2">{help}</span>
      {entries.length > 0 && <span className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-sm">
        {entries.slice(0, WARNINGS_SHOWN).map((e) => <Link key={e.id} href={`/journal#entry-${e.id}`} className="font-medium text-link underline">{e.label}</Link>)}
        {entries.length > WARNINGS_SHOWN && <Link href="/journal" className="text-link underline">{t("period.warn.more", { count: entries.length - WARNINGS_SHOWN })}</Link>}
      </span>}
    </Row>
  ));
}

/** B17: months are sealed in order, so the way forward is the first month before `period` that is still open. */
export function firstOpenBefore(periods: AccountingPeriod[], period: AccountingPeriod): AccountingPeriod | undefined {
  return periods.filter((p) => p.status === "open" && periodKey(p) < periodKey(period))
    .sort((a, b) => periodKey(a).localeCompare(periodKey(b)))[0];
}

/** "2026-11-29T10:00:00+00:00" → the date and time in Kosovo. */
function inKosovo(moment: string) {
  const [date, time] = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Belgrade", dateStyle: "short", timeStyle: "short" })
    .format(new Date(moment)).split(" ");
  return { date: date.split("-").reverse().join("."), time };
}

export function SealedMonth({ close, t }: { close: Extract<MonthClose, { status: "sealed" }>; t: T }) {
  return (
    <List>
      <Row aside={<StatusTag tone="ok">{t("period.sealed.tag")}</StatusTag>}>
        <span className="block font-medium">
          {close.sealedAt ? t("period.sealed.at", inKosovo(close.sealedAt)) : t("period.sealed.title")}
        </span>
        {close.reason && <span className="block text-sm wrap-anywhere text-ink-2">{t("period.sealed.reason", { reason: close.reason })}</span>}
      </Row>
      {close.monthHash && <Row>
        <span className="block font-medium">{t("period.sealed.hash")}</span>
        <code className="block text-xs wrap-anywhere">{close.monthHash}</code>
        <span className="block text-sm text-ink-2">{t("period.sealed.hashHelp")}</span>
      </Row>}
    </List>
  );
}
