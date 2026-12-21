"use client";

// "Arkëto" and "Paguaj" on what is owed without an invoice (#219): on Shitjet a customer's debt from before Kontix,
// on Shpenzimet the wages, wage tax and pension of a posted payroll. The same date and bank-or-cash choice as a bill.
import type { BalancePayResult, BillMethod } from "../../modules/ledger";
import type { PayrollKind } from "../../modules/reports/open-items";
import { useI18n } from "../shell/i18n";
import { formatDate, formatMoney } from "../ui";
import { PayChooser, type PayError } from "./open-bills";
import type { PostingContext } from "./plain-draft";
import { unbilledErrorKey } from "./unbilled-payables";

type Payment = { companyId: string; amount: string; method: BillMethod; paidOn: string; requestId: string };
type Common = { companyId: string; posting: PostingContext; canPay: boolean };
/** `amount` is a decimal string: a bigint can't go to a client component. */
export type OpenDebt<Target> = { key: string; label: string; amount: string; dueDate: string | null; target: Target };

const collectErrorKey = (code: PayError) => {
  if (code === "notOpen") return "cards.collect.error.notOpen" as const;
  return code === "KX003" || code === "KX010" ? (`payment.error.${code}` as const) : unbilledErrorKey(code);
};

function Debts<Target>({ rows, posting, canPay, side, pay, companyId }: Common & {
  rows: OpenDebt<Target>[]; side: "pay" | "collect"; pay: (payment: Payment, target: Target) => Promise<BalancePayResult>;
}) {
  const { t } = useI18n();
  return (
    <ul className="divide-y divide-rule rounded-(--r-lg) border border-rule">
      {rows.map((row) => (
        <li key={row.key} className="flex flex-col gap-2 p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <span className="block font-medium wrap-anywhere">{row.label}</span>
              {row.dueDate && <span className="block text-sm text-ink-2">{t("business.dueOn", { date: formatDate(row.dueDate) })}</span>}
            </div>
            <span className="shrink-0 whitespace-nowrap">{formatMoney(row.amount)} €</span>
          </div>
          {canPay && <PayChooser amount={row.amount} notBefore={null} posting={posting} allowPartial side={side}
            errorKey={side === "collect" ? collectErrorKey : unbilledErrorKey}
            pay={(method, paidOn, requestId, amount) => pay({ companyId, amount, method, paidOn, requestId }, row.target)} />}
        </li>
      ))}
    </ul>
  );
}

export function CustomerDebts({ collect, ...props }: Common & {
  rows: OpenDebt<string | null>[]; collect: (input: Payment & { partnerId: string | null }) => Promise<BalancePayResult>;
}) {
  return <Debts {...props} side="collect" pay={(payment, partnerId) => collect({ ...payment, partnerId })} />;
}

export function PayrollDebts({ pay, ...props }: Common & {
  rows: OpenDebt<PayrollKind>[]; pay: (input: Payment & { kind: PayrollKind }) => Promise<BalancePayResult>;
}) {
  return <Debts {...props} side="pay" pay={(payment, kind) => pay({ ...payment, kind })} />;
}
