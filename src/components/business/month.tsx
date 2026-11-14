// Muaji: the close checklist in plain words, the automatic checks, the VAT steps and Mbyll muajin.
import Link from "next/link";
import { Button } from "@/components/ui";
import type { MessageKey } from "@/components/shell/messages";
import { DEMO_COMPANY_ID as COMPANY, DEMO_PERIOD as PERIOD, getMonthClose, type CloseItem, type CloseKey, type VatSteps } from "@/lib/demo";
import { formatMoney } from "@/lib/money";
import { formatDate, monthName, serverT, type T } from "./i18n";
import { Note, PageHeader, Section } from "./parts";

const ITEM: Record<CloseKey, [done: MessageKey, open: MessageKey]> = {
  documents: ["business.month.documents.done", "business.month.documents.open"],
  questions: ["business.month.questions.done", "business.month.questions.open"],
  bank: ["business.month.bank.done", "business.month.bank.open"],
  vat: ["business.month.vat.done", "business.month.vat.open"],
  duplicates: ["business.month.duplicates.done", "business.month.duplicates.open"],
  vatRates: ["business.month.vatRates.done", "business.month.vatRates.open"],
  nui: ["business.month.nui.done", "business.month.nui.open"],
};

const STEPS: [MessageKey, MessageKey][] = [
  ["business.vat.step1", "business.vat.step1Help"],
  ["business.vat.step2", "business.vat.step2Help"],
  ["business.vat.step3", "business.vat.step3Help"],
  ["business.vat.step4", "business.vat.step4Help"],
];

function Items({ items, t }: { items: CloseItem[]; t: T }) {
  return (
    <ul className="divide-y divide-rule rounded-(--r-lg) border border-rule">
      {items.map((item) => (
        <li key={item.key} className="flex flex-wrap items-start gap-3 p-4">
          <span
            aria-hidden
            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${item.done ? "bg-ok-bg text-ok" : "bg-warn-bg text-warn"}`}
          >
            {item.done ? "✓" : "!"}
          </span>
          <span className="min-w-0 flex-1 basis-48">
            <span className="sr-only">{t(item.done ? "business.month.ok" : "business.month.missing")}: </span>
            {t(ITEM[item.key][item.done ? 0 : 1], { count: item.done ? item.checked : item.problems, names: item.names.join(", ") })}
          </span>
          {!item.done && item.href && (
            <Link href={item.href} className="text-sm font-medium text-link underline">
              {t("business.month.fix")}
            </Link>
          )}
        </li>
      ))}
    </ul>
  );
}

/** The four VAT steps. The only button is the next step, and it says why it can't go on. */
function VatStepList({ vat, t, month }: { vat: VatSteps; t: T; month: string }) {
  const reason = vat.blockedBy.length ? t("business.vat.blocked", { names: vat.blockedBy.join(", ") }) : t("business.reason.database");
  return (
    <section id="vat" aria-labelledby="vat-title" className="mt-8 scroll-mt-20">
      <h2 id="vat-title" className="mb-1 text-base font-semibold">
        {t("business.vat.title", { month })}
      </h2>
      <p className="mb-3 text-sm text-ink-2">{t("business.vat.due", { amount: formatMoney(vat.due.amount), date: formatDate(vat.due.dueDate) })}</p>
      <ol className="divide-y divide-rule rounded-(--r-lg) border border-rule">
        {STEPS.map(([title, help], i) => (
          <li key={title} className="p-4" aria-current={i + 1 === vat.step ? "step" : undefined}>
            <span className="block font-medium">
              {i + 1}. {t(title)}
            </span>
            <span className="block text-sm text-ink-2">{t(help)}</span>
            {i + 1 === vat.step && (
              <div className="mt-3">
                <Button variant="primary" disabledReason={reason}>
                  {t(title)}
                </Button>
              </div>
            )}
            {i + 1 > vat.step && <span className="mt-1 block text-xs text-ink-2">{t("business.vat.later")}</span>}
          </li>
        ))}
      </ol>
    </section>
  );
}

export async function MonthScreen() {
  const { t } = await serverT();
  const close = await getMonthClose(COMPANY, PERIOD);
  const month = monthName(t, PERIOD);

  return (
    <>
      <PageHeader title={t("nav.month")} lede={t("business.month.lede", { month })}>
        {/* Spec section 3 and plan 2.6: closing opens only when every item below is done, and it
            also needs the ledger (#80). Until then it stays disabled, even when the list is done. */}
        <Button variant="primary" disabledReason={close.left ? t("business.month.left", { count: close.left }) : t("business.reason.database")}>
          {t("business.month.close")}
        </Button>
      </PageHeader>

      <Section title={t("business.month.checklist")}>
        <Items items={close.checklist} t={t} />
      </Section>

      <Section title={t("business.month.checks")}>
        <p className="mb-3 text-sm text-ink-2">{t("business.month.checksHelp")}</p>
        <Items items={close.checks} t={t} />
      </Section>

      {close.vat && <VatStepList vat={close.vat} t={t} month={month} />}

      <Note>
        {t("business.month.helpNote")}{" "}
        <Link href="/accountant" className="font-medium text-link underline">
          {t("business.accountant.title")}
        </Link>
      </Note>
    </>
  );
}
