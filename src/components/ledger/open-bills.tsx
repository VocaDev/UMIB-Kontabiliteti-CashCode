"use client";

// "Faturat e papaguara" on Shpenzimet (#157, part C): the supplier bills saved as "Ende s'e kam paguar",
// each with "Paguaj". Paying asks cash or bank, then pays what is still open through payBill (record_payment).
import { useState, useTransition } from "react";
import { useI18n } from "../shell/i18n";
import { Button, formatDate, formatMoney } from "../ui";
import { errorMessageKey, type BillMethod, type BillPayError, type BillPayResult, type LedgerErrorCode } from "../../modules/ledger";
import type { OpenBill } from "../../modules/ledger/queries";

export type PayBill = (input: { companyId: string; invoiceId: string; method: BillMethod; paidOn: string; requestId: string }) =>
  Promise<BillPayResult>;

type PayError = BillPayError | LedgerErrorCode;
// Paying a bill has its own words for these; the ledger's texts fit the other codes (KX006, failed…).
const OWN_TEXT = ["notOpen", "beforeIssue", "KX003", "KX004", "KX005", "KX007", "KX010"] as const;
const ownText = (code: PayError): code is (typeof OWN_TEXT)[number] => (OWN_TEXT as readonly string[]).includes(code);
export const billErrorKey = (code: PayError) =>
  ownText(code) ? (`business.bills.error.${code}` as const) : errorMessageKey(code as LedgerErrorCode);


export function OpenBills({ companyId, bills, today, canPay, payBill }: {
  companyId: string; bills: OpenBill[]; today: string; canPay: boolean; payBill: PayBill;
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
  bill: OpenBill; companyId: string; today: string; canPay: boolean; payBill: PayBill;
}) {
  const { t } = useI18n();
  const [busy, startTransition] = useTransition();
  const [choosing, setChoosing] = useState(false);
  const [error, setError] = useState<PayError | null>(null);
  const amount = formatMoney(bill.amountOpen);

  function pay(method: BillMethod) {
    startTransition(async () => {
      setError(null);
      // A new request id for each submit. A payment that went through but lost its answer can't be
      // paid again: the server pays only what is still open, so the second one is refused (notOpen).
      const result = await payBill({ companyId, invoiceId: bill.id, method, paidOn: today, requestId: crypto.randomUUID() })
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
      {error && <p role="alert" className="text-sm text-bad">{t(billErrorKey(error))}</p>}
    </li>
  );
}
