"use client";

// "Arkëto" and "Paguaj" on what is owed without an invoice (#219): on Shitjet a customer's debt from before Kontix,
// on Shpenzimet the wages, wage tax and pension of a posted payroll. The same date and bank-or-cash choice as a bill.
import type { BalancePayResult, BillMethod } from "../../modules/ledger";
import type { PayrollKind } from "../../modules/reports/open-items";
import { formatMoney } from "../ui";
import { DueOn, OWED_ROW, PayChooser, type PayError } from "./open-bills";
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
  return (
    <ul className="divide-y divide-rule rounded-(--r-lg) border border-rule-2">
      {rows.map((row) => (
        <li key={row.key} className={OWED_ROW}>
          <div className="min-w-0 basis-full sm:flex-1 sm:basis-40">
            <span className="block font-medium wrap-anywhere">{row.label}</span>
            {row.dueDate && <span className="block text-[13px] text-ink-2"><DueOn date={row.dueDate} today={posting.today} /></span>}
          </div>
          <span className="shrink-0 font-medium whitespace-nowrap tabular-nums">{formatMoney(row.amount)} €</span>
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
