"use client";

// "Faturat e papaguara" on Shpenzimet (#157, part C): the supplier bills saved as "Ende s'e kam paguar",
// each with "Paguaj". Paying asks cash or bank, then pays what is still open through payBill (record_payment).
import { useState, useTransition } from "react";
import { useI18n } from "../shell/i18n";
import { Button, formatDate, formatMoney, fromCents } from "../ui";
import { errorMessageKey, type ActionResult, type BillMethod, type LedgerErrorCode } from "../../modules/ledger";
import type { OpenBill } from "../../modules/ledger/queries";

export type PayBill = (input: { companyId: string; invoiceId: string; method: BillMethod; paidOn: string; requestId: string }) =>
  Promise<ActionResult<{ entryId: string }>>;

/** One bill per row. Amounts come as cent strings, since a bigint can't cross from the server to the client. */
export type OpenBillRow = Omit<OpenBill, "amountOpen"> & { amountOpen: string };
export const toBillRows = (bills: OpenBill[]): OpenBillRow[] => bills.map((b) => ({ ...b, amountOpen: fromCents(b.amountOpen) }));

export function OpenBills({ companyId, bills, today, canPay, payBill }: {
  companyId: string; bills: OpenBillRow[]; today: string; canPay: boolean; payBill: PayBill;
}) {
  const { t } = useI18n();
  if (!bills.length) return <p className="text-ink-2">{t("business.bills.none")}</p>;
  return (
    <ul className="divide-y divide-rule rounded-(--r-lg) border border-rule">
      {bills.map((bill) => <BillRow key={bill.id} bill={bill} companyId={companyId} today={today} canPay={canPay} payBill={payBill} />)}
    </ul>
  );
}

function BillRow({ bill, companyId, today, canPay, payBill }: {
  bill: OpenBillRow; companyId: string; today: string; canPay: boolean; payBill: PayBill;
}) {
  const { t } = useI18n();
  const [busy, startTransition] = useTransition();
  const [choosing, setChoosing] = useState(false);
  const [error, setError] = useState<LedgerErrorCode | null>(null);
  // One request id per bill row: a second click or a retry is refused by the database (KX010), not paid twice.
  const [requestId] = useState(() => crypto.randomUUID());
  const amount = formatMoney(bill.amountOpen);

  function pay(method: BillMethod) {
    startTransition(async () => {
      setError(null);
      const result = await payBill({ companyId, invoiceId: bill.id, method, paidOn: today, requestId })
        .catch(() => ({ ok: false as const, code: "failed" as const }));
      if (!result.ok) setError(result.code);
    });
  }

  return (
    <li className="flex flex-col gap-2 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <span className="block font-medium wrap-anywhere">{bill.partnerName}</span>
          <span className="block text-sm text-ink-2 wrap-anywhere">
            {bill.number} · {formatDate(bill.issueDate)}
            {bill.dueDate && <> · {t("business.dueOn", { date: formatDate(bill.dueDate) })}</>}
          </span>
        </div>
        <span className="shrink-0 whitespace-nowrap">{amount} €</span>
      </div>
      {canPay && (choosing ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-ink-2">{t("business.bills.confirm", { amount })}:</span>
          <Button variant="primary" disabled={busy} onClick={() => pay("cash")}>{t("ledger.plain.paidBy.cash")}</Button>
          <Button variant="primary" disabled={busy} onClick={() => pay("bank")}>{t("ledger.plain.paidBy.bank")}</Button>
          <Button disabled={busy} onClick={() => setChoosing(false)}>{t("business.bills.cancel")}</Button>
          {busy && <span role="status" className="text-sm text-ink-2">{t("business.bills.busy")}</span>}
        </div>
      ) : (
        <div><Button onClick={() => setChoosing(true)}>{t("business.bills.pay")}</Button></div>
      ))}
      {error && <p role="alert" className="text-sm text-bad">{t(errorMessageKey(error))}</p>}
    </li>
  );
}
