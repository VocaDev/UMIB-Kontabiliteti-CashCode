"use client";

// "Arkëto" on one open sales invoice (#156): the button and its dialog. The server action records the payment
// through record_payment; the browser writes nothing itself.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition, type FormEvent } from "react";
import { paymentErrorKey, recordPayment, type PaymentErrorCode, type PaymentMethod } from "../../modules/invoices";
import { useT } from "../shell/i18n";
import { Button } from "../ui/Button";
import { SelectField, TextField } from "../ui/Field";
import { MoneyField } from "../ui/MoneyField";

type Props = {
  companyId: string; invoiceId: string; number: string; partnerName: string; issueDate: string;
  /** What is still open, as a database decimal string. */
  amountOpen: string;
  /** What is still open, as shown on screen. */
  shownOpen: string;
  today: string;
};

export function CollectPayment({ companyId, invoiceId, number, partnerName, issueDate, amountOpen, shownOpen, today }: Props) {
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
  const [pending, start] = useTransition();

  function open() {
    setAmount(amountOpen);
    setError(null);
    setOpened((count) => count + 1);
    dialog.current?.showModal();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const paidOn = data.get("paidOn");
    const method = data.get("method") as PaymentMethod;
    start(async () => {
      requestId.current ??= crypto.randomUUID();
      // A lost connection must not replace the page with the error screen: the id would be lost with it.
      const result = await recordPayment({ companyId, invoiceId, requestId: requestId.current, amount, paidOn, method })
        .catch(() => ({ ok: false, code: "failed" }) as const);
      if (result.ok || result.code === "KX010") requestId.current = null;
      if (result.ok) {
        dialog.current?.close();
      } else {
        setError(result.code);
      }
      router.refresh();
    });
  }

  return (
    <>
      <Button variant="primary" onClick={open} aria-label={t("payment.buttonLabel", { number })}>{t("payment.button")}</Button>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-(--r-lg) border border-rule bg-bg p-5 text-left text-ink backdrop:bg-black/40"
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
          <TextField name="paidOn" type="date" required min={issueDate} defaultValue={today > issueDate ? today : issueDate}
            label={t("payment.date")} />
          <SelectField name="method" defaultValue="bank" label={t("payment.method")} options={[
            { value: "bank", label: t("payment.method.bank") },
            { value: "cash", label: t("payment.method.cash") },
          ]} />
          {error && <p role="alert" className="text-sm text-bad">{t(paymentErrorKey(error))}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" disabled={pending} onClick={() => dialog.current?.close()}>{t("payment.cancel")}</Button>
            <Button type="submit" variant="primary" disabled={pending}>{t(pending ? "payment.saving" : "payment.confirm")}</Button>
          </div>
        </form>
      </dialog>
    </>
  );
}
