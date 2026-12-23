"use client";

// "Faturat e papaguara" on Shpenzimet (#157, part C): the supplier bills saved as "Ende s'e kam paguar",
// each with "Paguaj". Paying asks the date (today unless changed, B93) and cash or bank, then pays what is
// still open through payBill (record_payment). PayChooser is that choice; what is owed without an invoice
// (unbilled-payables.tsx, #214) uses it too.
import { useRef, useState, useTransition } from "react";
import { useI18n } from "../shell/i18n";
import type { MessageKey } from "../shell/messages";
import { Button, DateField, MoneyField, checkPostingDate, formatDate, formatMoney, isPostingAllowed, type PostingDateCheck } from "../ui";
import { dateMessages, moneyLabels } from "./draft-form";
import type { PostingContext } from "./plain-draft";
import { errorMessageKey, type BillMethod, type BillPayError, type BillPayResult, type LedgerErrorCode } from "../../modules/ledger";
import { toCents } from "../../lib/money";
import type { OpenBill } from "../../modules/ledger/queries";

export type PayBill = (input: { companyId: string; invoiceId: string; amount: string; method: BillMethod; paidOn: string; requestId: string }) =>
  Promise<BillPayResult>;

export type PayError = BillPayError | LedgerErrorCode;
// Paying a bill has its own words for these; the ledger's texts fit the other codes (KX006, failed…).
const OWN_TEXT = ["notOpen", "beforeIssue", "tooMuch", "KX003", "KX004", "KX005", "KX007", "KX010"] as const;
const ownText = (code: PayError): code is (typeof OWN_TEXT)[number] => (OWN_TEXT as readonly string[]).includes(code);
export const billErrorKey = (code: PayError) =>
  ownText(code) ? (`business.bills.error.${code}` as const) : errorMessageKey(code as LedgerErrorCode);


/**
 * Why a payment date can't be used yet, or null: a date that isn't a date or is in a closed or missing month
 * (the DateField says which), or one before the bill's date (record_payment refuses it too). With no bill (null),
 * only the first two.
 */
export function payDateProblem(check: PostingDateCheck | null, issueDate: string | null): "date" | "beforeIssue" | null {
  if (!check || !isPostingAllowed(check) || !("date" in check)) return "date";
  return issueDate !== null && check.date < issueDate ? "beforeIssue" : null;
}

/**
 * Opening or cancelling "Paguaj". Both start again from today's date: a date typed earlier and then
 * cancelled must not stay behind the field, which shows today again when it opens.
 */
export function payChoice(posting: PostingContext, open: boolean): { open: boolean; date: PostingDateCheck | null } {
  return { open, date: checkPostingDate(formatDate(posting.today), posting) };
}

export function OpenBills({ companyId, bills, posting, canPay, payBill }: {
  companyId: string; bills: OpenBill[];
  /** Today and the open and sealed months, for the payment date. */
  posting: PostingContext; canPay: boolean; payBill: PayBill;
}) {
  const { t } = useI18n();
  if (!bills.length) return <p className="text-ink-2">{t("business.bills.none")}</p>;
  return (
    <ul className="divide-y divide-rule rounded-(--r-lg) border border-rule-2">
      {bills.map((bill) => <BillRow key={bill.id} bill={bill} companyId={companyId} posting={posting} canPay={canPay} payBill={payBill} />)}
    </ul>
  );
}

/** A row of something owed: the name, the amount and "Paguaj" on one line, the payment form under them once it opens. */
export const OWED_ROW = "flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2";

/** "afati 20.11.2026", in red with "me vonesë" once it has passed. */
export function DueOn({ date, today }: { date: string; today: string }) {
  const { t } = useI18n();
  const text = t("business.dueOn", { date: formatDate(date) });
  return date < today ? <span className="font-medium text-bad">{text} · {t("cards.late")}</span> : text;
}

function BillRow({ bill, companyId, posting, canPay, payBill }: {
  bill: OpenBill; companyId: string; posting: PostingContext; canPay: boolean; payBill: PayBill;
}) {
  return (
    <li className={OWED_ROW}>
      <div className="min-w-0 basis-full sm:flex-1 sm:basis-40">
        <span className="block font-medium wrap-anywhere">{bill.partnerName}</span>
        <span className="block text-[13px] text-ink-2 wrap-anywhere">
          {bill.number} · {formatDate(bill.issueDate)}
          {bill.dueDate && <> · <DueOn date={bill.dueDate} today={posting.today} /></>}
        </span>
      </div>
      <span className="shrink-0 font-medium whitespace-nowrap tabular-nums">{formatMoney(bill.amountOpen)} €</span>
      {canPay && <PayChooser amount={bill.amountOpen} notBefore={bill.issueDate} posting={posting} allowPartial
        pay={(method, paidOn, requestId, amount) => payBill({ companyId, invoiceId: bill.id, amount, method, paidOn, requestId })} />}
    </li>
  );
}

const TEXT = {
  pay: {
    open: "business.bills.pay", confirm: "business.bills.confirm", amount: "business.bills.amount", date: "business.bills.date",
    cash: "ledger.plain.paidBy.cash", bank: "ledger.plain.paidBy.bank", busy: "business.bills.busy",
  },
  collect: {
    open: "payment.button", confirm: "cards.collect.confirm", amount: "payment.amount", date: "payment.date",
    cash: "payment.method.cash", bank: "payment.method.bank", busy: "payment.saving",
  },
} as const satisfies Record<string, Record<string, MessageKey>>;

/**
 * "Paguaj" {amount}: the payment date (today unless changed, B93) and cash or bank. `notBefore` is the bill's
 * date, which the payment can't be before, or null when there is no bill. `errorKey` gives the text of a refusal.
 */
export function PayChooser({ amount, notBefore, posting, pay, allowPartial = false, errorKey = billErrorKey, side = "pay" }: {
  /** A decimal string, "54.00". */
  amount: string; notBefore: string | null; posting: PostingContext;
  pay: (method: BillMethod, paidOn: string, requestId: string, amount: string) => Promise<BillPayResult>;
  allowPartial?: boolean;
  errorKey?: (code: PayError) => MessageKey;
  /** "collect" is "Arkëto": the same choice for money that comes in (#219). */
  side?: "pay" | "collect";
}) {
  const text = TEXT[side];
  const { t } = useI18n();
  const [busy, startTransition] = useTransition();
  // Whether the payment is being chosen, and its date: today, unless the owner paid on another day (B93).
  const [choice, setChoice] = useState(() => payChoice(posting, false));
  const { open: choosing, date } = choice;
  const [error, setError] = useState<PayError | null>(null);
  const [entered, setEntered] = useState<string | null>(amount);
  const requestId = useRef<string | null>(null);
  const paymentAmount = allowPartial ? entered : amount;
  const amountProblem = paymentAmount === null || toCents(paymentAmount) <= BigInt(0) ? "payment.error.amount"
    : toCents(paymentAmount) > toCents(amount) ? "payment.error.tooMuch" : null;
  const shown = formatMoney(paymentAmount ?? "0");
  const problem = payDateProblem(date, notBefore);
  const blocked = problem === "beforeIssue" ? t("business.bills.error.beforeIssue") : problem ? t("business.bills.blocked.date") : amountProblem ? t(amountProblem) : undefined;

  function choose(method: BillMethod) {
    if (problem || amountProblem || !paymentAmount || !date || !("date" in date) || busy) return;
    const paidOn = date.date;
    startTransition(async () => {
      setError(null);
      requestId.current ??= crypto.randomUUID();
      const result = await pay(method, paidOn, requestId.current, paymentAmount)
        .catch(() => ({ ok: false as const, code: "failed" as const }));
      if (!result.ok) setError(result.code);
      else { setChoice(payChoice(posting, false)); requestId.current = null; }
    });
  }

  return (
    <>
      {choosing ? (
        <div className="flex basis-full flex-col gap-3 rounded-(--r) bg-soft p-3">
          <div className="max-w-xs space-y-3">
            {allowPartial && <MoneyField label={t(text.amount)} value={entered} labels={moneyLabels(t)}
              onChange={(value) => { setEntered(value); setError(null); }} />}
            <DateField label={t(text.date)} placeholder={t("ledger.date.placeholder")} defaultValue={posting.today}
              today={posting.today} openMonths={posting.openMonths} sealedMonths={posting.sealedMonths}
              messages={dateMessages(t, true)} reserveNotice="short" onCheck={(check) => setChoice((now) => ({ ...now, date: check }))} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-ink-2">{t(text.confirm, { amount: shown })}:</span>
            <Button variant="primary" disabled={busy} disabledReason={busy ? undefined : blocked} onClick={() => choose("cash")}>{t(text.cash)}</Button>
            <Button variant="primary" disabled={busy} disabledReason={busy ? undefined : blocked} onClick={() => choose("bank")}>{t(text.bank)}</Button>
            <Button disabled={busy} onClick={() => setChoice(payChoice(posting, false))}>{t("business.bills.cancel")}</Button>
            {busy && <span role="status" className="text-sm text-ink-2">{t(text.busy)}</span>}
          </div>
        </div>
      ) : (
        <div className="ml-auto"><Button onClick={() => { setChoice(payChoice(posting, true)); setEntered(amount); setError(null); requestId.current = null; }}>{t(text.open)}</Button></div>
      )}
      {error && <p role="alert" className="basis-full text-sm text-bad">{t(errorKey(error))}</p>}
    </>
  );
}
