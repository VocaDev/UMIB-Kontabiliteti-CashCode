// Periudhat, for the accountant: the close checklist of the open period in accounting terms, and the
// periods of the year. Periods are sealed in order, and a sealed period never changes.
import Link from "next/link";
import { monthName, serverT } from "@/components/business/i18n";
import { Note, PageHeader, Section } from "@/components/business/parts";
import type { MessageKey } from "@/components/shell/messages";
import { PERIODS } from "@/components/shell/mock-data";
import { Button, StatusTag } from "@/components/ui";
import { DEMO_PERIOD, getAccountBalances, getMonthClose, type CloseKey } from "@/lib/demo";
import { sumCents } from "@/lib/money";

// Where each close item is fixed, for the accountant (the owner's links point to the owner's pages).
const ITEM: Record<CloseKey, { done: MessageKey; open: MessageKey; href: string }> = {
  documents: { done: "firm.close.documents.done", open: "firm.close.documents.open", href: "/documents" },
  questions: { done: "firm.close.questions.done", open: "firm.close.questions.open", href: "/today" },
  bank: { done: "firm.close.bank.done", open: "firm.close.bank.open", href: "/reconciliation" },
  vat: { done: "firm.close.vat.done", open: "firm.close.vat.open", href: "/vat" },
  duplicates: { done: "firm.close.duplicates.done", open: "firm.close.duplicates.open", href: "/invoices" },
  vatRates: { done: "firm.close.vatRates.done", open: "firm.close.vatRates.open", href: "/invoices" },
  nui: { done: "firm.close.nui.done", open: "firm.close.nui.open", href: "/vat" },
};

type Line = { key: string; done: boolean; text: string; href: string | null };

export async function PeriodsScreen({ companyId }: { companyId: string }) {
  const { t } = await serverT();
  const [close, balances] = await Promise.all([getMonthClose(companyId, DEMO_PERIOD), getAccountBalances(companyId, DEMO_PERIOD)]);
  const month = monthName(t, DEMO_PERIOD);

  const inBalance = sumCents(balances.map((b) => b.debit)) === sumCents(balances.map((b) => b.credit));
  const previousSealed = PERIODS.sealedThrough >= DEMO_PERIOD.month - 1;
  const lines: Line[] = [
    ...[...close.checklist, ...close.checks].map((item) => ({
      key: item.key,
      done: item.done,
      text: t(ITEM[item.key][item.done ? "done" : "open"], { count: item.done ? item.checked : item.problems, names: item.names.join(", ") }),
      href: item.done ? null : ITEM[item.key].href,
    })),
    { key: "trial", done: inBalance, text: t(inBalance ? "firm.close.trial.done" : "firm.close.trial.open"), href: inBalance ? null : "/reports" },
    {
      key: "previous",
      done: previousSealed,
      text: t(previousSealed ? "firm.close.previous.done" : "firm.close.previous.open", { month: t(`month.${DEMO_PERIOD.month - 1}` as MessageKey) }),
      href: null,
    },
  ];
  const left = lines.filter((line) => !line.done).length;

  const months = Array.from({ length: DEMO_PERIOD.month }, (_, i) => i + 1).reverse();

  return (
    <>
      <PageHeader title={t("nav.periods")} lede={t("firm.periods.lede")}>
        <Button variant="primary" disabledReason={left ? t("firm.periods.left", { count: left }) : t("business.reason.database")}>
          {t("firm.periods.seal", { month })}
        </Button>
      </PageHeader>

      <Section title={t("firm.periods.checklist", { month })} count={left}>
        <ul className="divide-y divide-rule rounded-(--r-lg) border border-rule">
          {lines.map((line) => (
            <li key={line.key} className="flex flex-wrap items-start gap-3 p-4">
              <span
                aria-hidden
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${line.done ? "bg-ok-bg text-ok" : "bg-warn-bg text-warn"}`}
              >
                {line.done ? "✓" : "!"}
              </span>
              <span className="min-w-0 flex-1 basis-48">
                <span className="sr-only">{t(line.done ? "business.month.ok" : "business.month.missing")}: </span>
                {line.text}
              </span>
              {line.href && (
                <Link href={line.href} className="text-sm font-medium text-link underline">
                  {t("business.month.fix")}
                </Link>
              )}
            </li>
          ))}
        </ul>
      </Section>

      <Section title={t("firm.periods.year", { year: DEMO_PERIOD.year })}>
        <ul className="divide-y divide-rule rounded-(--r-lg) border border-rule">
          {months.map((m) => (
            <li key={m} className="flex flex-wrap items-center justify-between gap-2 p-4">
              <span className="font-medium">
                {t(`month.${m}` as MessageKey)} {DEMO_PERIOD.year}
              </span>
              {m <= PERIODS.sealedThrough ? <StatusTag tone="ok">{t("firm.periods.sealed")}</StatusTag> : <StatusTag tone="warn">{t("firm.periods.open")}</StatusTag>}
            </li>
          ))}
        </ul>
      </Section>
      <Note>{t("firm.periods.note")}</Note>
    </>
  );
}
