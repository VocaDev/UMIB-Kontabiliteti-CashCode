"use client";

// What a supplier is owed without an open invoice (#214), on Shpenzimet: "X € nuk ka faturë të hapur" and
// "Paguaj" for that part, through paySupplierBalance (pay_supplier_balance). A bill approved with "Po" has no
// invoice, so record_payment can't pay it. The "Pa furnitor" amount (no supplier on the line) is paid the same way.
import { useI18n } from "../shell/i18n";
import { formatMoney } from "../ui";
import { billErrorKey, OWED_ROW, PayChooser, type PayError } from "./open-bills";
import type { PostingContext } from "./plain-draft";
import type { BalancePayResult, BillMethod } from "../../modules/ledger";
import type { UnbilledPayable } from "../../modules/ledger/queries";

export type PaySupplierBalance = (input: {
  companyId: string; partnerId: string | null; amount: string; method: BillMethod; paidOn: string; requestId: string;
}) => Promise<BalancePayResult>;

/** notOpen here: less is owed now than the screen showed (paid or lowered meanwhile). The other codes read as for a bill. */
export const unbilledErrorKey = (code: PayError) =>
  code === "notOpen" ? ("business.unbilled.error.notOpen" as const) : billErrorKey(code);

export function UnbilledPayables({ companyId, rows, posting, canPay, pay, noSupplier }: {
  companyId: string; rows: UnbilledPayable[];
  /** Today and the open and sealed months, for the payment date. */
  posting: PostingContext; canPay: boolean; pay: PaySupplierBalance;
  /** The name of the amount with no supplier, when it isn't "Pa furnitor": the balance from before Kontix (#219). */
  noSupplier?: string;
}) {
  const { t } = useI18n();
  return (
    <ul className="divide-y divide-rule rounded-(--r-lg) border border-rule-2">
      {rows.map((row) => (
        <li key={row.partnerId ?? "none"} className={OWED_ROW}>
          <div className="min-w-0 basis-full sm:flex-1 sm:basis-40">
            <span className="block font-medium wrap-anywhere">{row.partnerName ?? noSupplier ?? t("business.owe.noSupplier")}</span>
            <span className="block text-[13px] text-ink-2">{t("business.unbilled.line", { amount: formatMoney(row.amount) })}</span>
          </div>
          {/* Never more than the amount shown, and the server refuses more than is owed now. */}
          {canPay && <PayChooser amount={row.amount} notBefore={null} posting={posting} errorKey={unbilledErrorKey} allowPartial
            pay={(method, paidOn, requestId, amount) => pay({ companyId, partnerId: row.partnerId, amount, method, paidOn, requestId })} />}
        </li>
      ))}
    </ul>
  );
}
