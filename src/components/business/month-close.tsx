// The close checklist of an open month, and the lock of a sealed one, on Muaji (#178).
import Link from "next/link";
import type { ReactNode } from "react";
import type { MessageKey } from "../shell/messages";
import { StatusTag } from "../ui";
import { formatMoney } from "../../lib/money";
import { periodKey, type AccountingPeriod } from "../../modules/periods/calendar";
import type { Checklist, MonthClose } from "../../modules/periods/close";
import type { T } from "./i18n";
import { List, Row } from "./parts";

type Item = {
  id: string; done: boolean; key: "earlier" | "drafts" | "invoices" | "trial" | "chain" | "vat" | "bank";
  vars?: Record<string, string | number>; fix?: string;
};

function items(checklist: Checklist): Item[] {
  return [
    { id: "earlier", key: "earlier", done: checklist.earlierOpen === 0, vars: { count: checklist.earlierOpen } },
    { id: "drafts", key: "drafts", done: checklist.openDrafts === 0, vars: { count: checklist.openDrafts }, fix: "/business-documents" },
    { id: "invoices", key: "invoices", done: checklist.draftInvoices === 0, vars: { count: checklist.draftInvoices }, fix: "/sales" },
    { id: "trial", key: "trial", done: checklist.trialBalanceOk,
      vars: { debit: formatMoney(checklist.debit), credit: formatMoney(checklist.credit) } },
    { id: "chain", key: "chain", done: checklist.chainOk },
    // Only a month with VAT lines in a VAT-registered company needs its return before the seal.
    ...(checklist.vatRequired ? [{ id: "vat", key: "vat" as const, done: checklist.vatFiled }] : []),
    // One row per bank that doesn't add up at the month's end, or one row saying they all do.
    ...(checklist.bankIssues.length
      ? checklist.bankIssues.map((issue, i) => ({ id: `bank-${i}`, key: "bank" as const, done: false,
        vars: { bank: issue.bankName, amount: formatMoney(issue.difference) }, fix: "/business-bank" }))
      : [{ id: "bank", key: "bank" as const, done: checklist.bankOk }]),
  ];
}

/**
 * One row per rule of period_checklist, with a tag in words, so it never depends on colour alone.
 * `earlierFix`: the way to the first earlier month that is still open (B17).
 */
export function CloseChecklist({ checklist, t, earlierFix }: { checklist: Checklist; t: T; earlierFix?: ReactNode }) {
  return (
    <List>
      {items(checklist).map(({ id, key, done, vars, fix }) => (
        <Row key={id} aside={<StatusTag tone={done ? "ok" : "warn"}>{t(done ? "business.month.ok" : "business.month.missing")}</StatusTag>}>
          <span>{t(`period.close.${key}.${done ? "done" : "open"}` as MessageKey, vars)}</span>
          {!done && fix && <> <Link href={fix} className="font-medium text-link underline">{t("business.month.fix")}</Link></>}
          {!done && key === "earlier" && earlierFix && <> {earlierFix}</>}
        </Row>
      ))}
    </List>
  );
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
