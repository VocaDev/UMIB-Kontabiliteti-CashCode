// The VAT return of a month (#182), on Muaji and, for the open client, on TVSH dhe librat (#236).
import type { ReactNode } from "react";
import type { MessageKey } from "@/components/shell/messages";
import { formatMoney } from "@/lib/money";
import type { VatDue } from "@/modules/invoices/queries";
import type { Period } from "@/modules/periods/calendar";
import type { VatPreview } from "@/modules/vat/return";
import { ExportLink } from "./export-link";
import { formatDate, type T } from "./i18n";
import { VatCredit } from "./vat-credit";
import { VatFiling } from "./vat-filing";

const STEPS: [MessageKey, MessageKey][] = [
  ["business.vat.step1", "business.vat.step1Help"],
  ["business.vat.step2", "business.vat.step2Help"],
  ["business.vat.step3", "business.vat.step3Help"],
  ["business.vat.step4", "business.vat.step4Help"],
];

export function VatSection({ vat, vatReturn, period, month, canFile, t, pdf }: {
  vat: VatDue;
  /** null without the VAT return of #186: the steps then show as text only. */
  vatReturn: VatPreview | null;
  period: Period; month: string; canFile: boolean; t: T;
  /** The PDF buttons of Muaji (#353). */
  pdf?: ReactNode;
}) {
  const exports = <>
    <ExportLink path="/api/export/vat-books" params={{ book: "sales" }} period={period}>{t("export.salesBook")}</ExportLink>
    <ExportLink path="/api/export/vat-books" params={{ book: "purchases" }} period={period}>{t("export.purchaseBook")}</ExportLink>
    <ExportLink path="/api/export/vat-books" params={{ book: "sales", format: "xlsx" }} period={period}>{t("export.salesBookExcel")}</ExportLink>
    <ExportLink path="/api/export/vat-books" params={{ book: "purchases", format: "xlsx" }} period={period}>{t("export.purchaseBookExcel")}</ExportLink>
    {pdf}
  </>;
  return (
    <section id="vat" aria-labelledby="vat-title" className="mt-(--gap-section) scroll-mt-20">
      <h2 id="vat-title" className="mb-1 text-base font-semibold">{t("business.vat.title", { month })}</h2>
      <p className="mb-3 text-sm text-ink-2">
        {vat.creditLeft > BigInt(0)
          ? t("data.vatCredit", { amount: formatMoney(vat.creditLeft) })
          : vat.amount === BigInt(0) ? t("data.vatZero")
            : t("business.vat.due", { amount: formatMoney(vat.amount), date: formatDate(vat.dueDate) })}
      </p>
      <VatCredit vat={vat} t={t} />
      {/* Keyed by the month, so choosing another month starts its steps afresh. */}
      {vatReturn ? <VatFiling key={vatReturn.periodId} preview={vatReturn} canFile={canFile} exports={exports} /> : <>
        <p className="mb-3 text-sm text-ink-2">{t("data.vatStepsUnavailable")}</p>
        <ol className="divide-y divide-rule rounded-(--r-lg) border border-rule-2">
          {STEPS.map(([title, help], i) => <li key={title} className="p-4">
            <span className="block font-medium">{i + 1}. {t(title)}</span>
            <span className="block text-sm text-ink-2">{t(help)}</span>
            {title === "business.vat.step2" && <div className="mt-2 flex flex-wrap gap-2">{exports}</div>}
          </li>)}
        </ol>
      </>}
    </section>
  );
}
