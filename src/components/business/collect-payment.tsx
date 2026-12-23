"use client";

// "Arkëto" on one open sales invoice (#156): the button and its dialog. The server action records the payment
// through record_payment; the browser writes nothing itself. The date goes through the same check as the
// expense form (#326, F7), and an invoice paid in another tab says so before the row refreshes (F20).
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition, type FormEvent } from "react";
import { paymentErrorKey, recordPayment, type PaymentErrorCode, type PaymentMethod } from "../../modules/invoices";
import { dateMessages } from "../ledger/draft-form";
import { payDateProblem } from "../ledger/open-bills";
import type { PostingContext } from "../ledger/plain-draft";
import { useT } from "../shell/i18n";
import { Button } from "../ui/Button";
import { DateField } from "../ui/DateField";
import { SelectField } from "../ui/Field";
import { MoneyField } from "../ui/MoneyField";
import { checkPostingDate, formatDate, type PostingDateCheck } from "../ui/postingDate";

type Props = {
  companyId: string; invoiceId: string; number: string; partnerName: string; issueDate: string;
  /** What is still open, as a database decimal string. */
  amountOpen: string;
  /** What is still open, as shown on screen. */
  shownOpen: string;
  /** Today and the open and sealed months, for the date check. */
  posting: PostingContext;
};

/** The date the dialog opens with: today, or the invoice's own date if it is later, already checked. */
export function firstPayDate(posting: PostingContext, issueDate: string): PostingDateCheck {
  return checkPostingDate(formatDate(posting.today > issueDate ? posting.today : issueDate), posting);
}

/** Codes after which the row on screen is out of date: the dialog says so, and the list refreshes when it closes. */
const STALE: readonly PaymentErrorCode[] = ["alreadyPaid", "notOpen"];

export function CollectPayment({ companyId, invoiceId, number, partnerName, issueDate, amountOpen, shownOpen, posting }: Props) {
  const t = useT();
  const router = useRouter();
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  // One id per collection. It is kept until the database has the payment, so a retry after a lost
  // answer is refused (KX010) instead of being recorded twice.
  const requestId = useRef<string | null>(null);
  const [opened, setOpened] = useState(0);
  const [amount, setAmount] = useState<string | null>(amountOpen);
  const [error, setError] = useState<PaymentErrorCode | null>(null);
  // Paid or cancelled elsewhere (F20). Its own state, so a blur of the date field, which clears `error`,
  // doesn't hide it or enable the button again; only opening the dialog again starts over.
  const [stale, setStale] = useState<PaymentErrorCode | null>(null);
  const [date, setDate] = useState<PostingDateCheck | null>(() => firstPayDate(posting, issueDate));
  const [pending, start] = useTransition();
  const problem = payDateProblem(date, issueDate);
  const shown = stale ?? error;

  function open() {
    setAmount(amountOpen);
    setError(null);
    setStale(null);
    setDate(firstPayDate(posting, issueDate));
    setOpened((count) => count + 1);
    dialog.current?.showModal();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (stale) return;
    // A blocked date never reaches the server; the field already says why.
    if (problem || !date || !("date" in date)) return setError(problem === "beforeIssue" ? "beforeIssue" : "date");
    const paidOn = date.date;
    const method = new FormData(event.currentTarget).get("method") as PaymentMethod;
    start(async () => {
      requestId.current ??= crypto.randomUUID();
      // A lost connection must not replace the page with the error screen: the id would be lost with it.
      const result = await recordPayment({ companyId, invoiceId, requestId: requestId.current, amount, paidOn, method })
        .catch(() => ({ ok: false, code: "failed" }) as const);
      if (result.ok || result.code === "KX010") requestId.current = null;
      if (result.ok) {
        dialog.current?.close();
      } else {
        // Paid or cancelled elsewhere: refreshing now would take the row, and this message, off the screen.
        if (STALE.includes(result.code)) return setStale(result.code);
        setError(result.code);
      }
      router.refresh();
    });
  }

  return (
    <>
      <Button onClick={open} aria-label={t("payment.buttonLabel", { number })}>{t("payment.button")}</Button>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-(--r-lg) border border-rule bg-bg p-5 text-left text-ink backdrop:bg-black/40"
        onClose={() => { if (stale) router.refresh(); }}
      >
        {/* A new key on every opening, so the fields start from the invoice again. */}
        <form key={opened} onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <h2 id={titleId} className="text-base font-semibold">{t("payment.title", { number })}</h2>
          <p className="text-sm wrap-anywhere text-ink-2">{t("payment.lede", { partner: partnerName, amount: shownOpen })}</p>
          <MoneyField label={t("payment.amount")} value={amount} onChange={setAmount} labels={{
            invalid: t("opening.money.invalid"),
            question: (value) => t("opening.money.question", { amount: value }),
            yes: t("opening.money.yes"),
            no: t("opening.money.no"),
          }} />
          <DateField name="paidOn" label={t("payment.date")} placeholder={t("ledger.date.placeholder")}
            defaultValue={posting.today > issueDate ? posting.today : issueDate}
            today={posting.today} openMonths={posting.openMonths} sealedMonths={posting.sealedMonths}
            messages={dateMessages(t, true)} reserveNotice="short" onCheck={(check) => { setDate(check); setError(null); }} />
          <SelectField name="method" defaultValue="bank" label={t("payment.method")} options={[
            { value: "bank", label: t("payment.method.bank") },
            { value: "cash", label: t("payment.method.cash") },
          ]} />
          {shown && <p role="alert" className="text-sm text-bad">{t(paymentErrorKey(shown))}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" disabled={pending} onClick={() => dialog.current?.close()}>{t("payment.cancel")}</Button>
            <Button type="submit" variant="primary" disabled={pending || !!stale}>
              {t(pending ? "payment.saving" : "payment.confirm")}
            </Button>
          </div>
        </form>
      </dialog>
    </>
  );
}
