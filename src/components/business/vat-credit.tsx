// The VAT credit of the months before (#384): how the month's result becomes what is paid.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import type { MessageKey } from "../shell/messages";
import { formatMoney } from "../../lib/money";
import type { VatDue } from "../../modules/invoices/queries";
import type { T } from "./i18n";

const ZERO = BigInt(0);
type Credit = Pick<VatDue, "amount" | "result" | "creditBefore" | "creditLeft" | "waitsFor">;

/** "2026-10" as "tetor 2026". */
const monthOf = (t: T, key: string) => `${t(`month.${Number(key.slice(5, 7))}` as MessageKey)} ${key.slice(0, 4)}`;

/** The sum, line by line, with the boxes of ATK's form: 30 − 67, 68, then 72 to pay or 71 to carry on. */
export function VatCredit({ vat, t }: { vat: Credit; t: T }) {
  const rows: [MessageKey, bigint][] = [
    [vat.result < ZERO ? "vat.credit.monthCredit" : "vat.credit.month", vat.result < ZERO ? -vat.result : vat.result],
    ["vat.credit.before", vat.creditBefore],
    ["vat.credit.toPay", vat.amount],
    ["vat.credit.left", vat.creditLeft],
  ];
  return (
    <>
      <dl className="mb-3 max-w-md divide-y divide-rule rounded-(--r-lg) border border-rule-2 px-4 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className={`flex items-baseline justify-between gap-4 py-2 ${label === "vat.credit.toPay" ? "font-medium" : ""}`}>
            <dt className="min-w-0 wrap-anywhere">{t(label)}</dt>
            <dd className="shrink-0 tabular-nums">{formatMoney(value)} €</dd>
          </div>
        ))}
      </dl>
      {vat.waitsFor && <p className="mb-3 max-w-xl text-sm text-warn">{t("vat.credit.waits", { month: monthOf(t, vat.waitsFor) })}</p>}
    </>
  );
}

/** One sentence for the summaries: the credit that was used, or the earlier month it waits for. */
export function VatCreditNote({ vat, t }: { vat: Credit; t: T }) {
  if (vat.amount === ZERO && !vat.creditBefore) return null;
  const text = vat.waitsFor ? t("vat.credit.waits", { month: monthOf(t, vat.waitsFor) })
    : vat.creditBefore > ZERO && vat.result > ZERO ? t("vat.credit.used", { month: formatMoney(vat.result), credit: formatMoney(vat.creditBefore) })
      : null;
  return text && <p className="mt-2 text-sm text-ink-2 wrap-anywhere">{text}</p>;
}
