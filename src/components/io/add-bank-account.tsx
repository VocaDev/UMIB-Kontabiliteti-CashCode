"use client";

// "Add a bank account" (#155) on "Importo ekstraktin": a new company has none, so a statement has nowhere
// to go. The server action writes it as the signed-in user; the browser writes nothing itself.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { addBankAccount, type AddBankAccountResult } from "../../modules/bank/actions";
import type { LedgerAccountChoice } from "../../modules/bank/accounts";
import { useT } from "../shell/i18n";
import type { MessageKey } from "../shell/messages";
import { Button } from "../ui/Button";
import { SelectField, TextField } from "../ui/Field";

type ErrorCode = Extract<AddBankAccountResult, { ok: false }>["code"];

export const BANK_ACCOUNT_ERRORS: Record<ErrorCode, MessageKey> = {
  bankName: "bankAccount.error.bankName",
  iban: "bankAccount.error.iban",
  account: "bankAccount.error.account",
  accountTaken: "bankAccount.error.accountTaken",
  unauthorized: "bankAccount.error.unauthorized",
  signedOut: "bankAccount.error.signedOut",
  failed: "bankAccount.error.failed",
};

type Props = { companyId: string; choices: LedgerAccountChoice[]; preselected: string | null };

export function AddBankAccount({ companyId, choices, preselected }: Props) {
  const t = useT();
  const router = useRouter();
  const [error, setError] = useState<ErrorCode | null>(null);
  const [pending, start] = useTransition();

  if (!choices.length) return <p className="text-sm text-ink-2">{t("bankAccount.noLedgerAccount")}</p>;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    start(async () => {
      const result = await addBankAccount(companyId, form).catch(() => ({ ok: false, code: "failed" }) as const);
      setError(result.ok ? null : result.code);
      if (result.ok) router.refresh();
    });
  }

  return (
    <form onSubmit={submit} className="flex max-w-md flex-col gap-4" noValidate>
      <h2 className="text-base font-semibold">{t("bankAccount.title")}</h2>
      <TextField name="bankName" required maxLength={100} autoComplete="off" label={t("bankAccount.bankName")}
        placeholder={t("bankAccount.bankNamePlaceholder")} error={error === "bankName" ? t(BANK_ACCOUNT_ERRORS.bankName) : undefined} />
      <TextField name="iban" autoComplete="off" spellCheck={false} label={t("bankAccount.iban")} hint={t("bankAccount.ibanHint")}
        error={error === "iban" ? t(BANK_ACCOUNT_ERRORS.iban) : undefined} />
      <SelectField name="accountId" defaultValue={preselected ?? choices[0].id} label={t("bankAccount.ledgerAccount")}
        hint={t("bankAccount.ledgerAccountHint")}
        options={choices.map((choice) => ({ value: choice.id, label: `${choice.code} · ${choice.name}` }))} />
      {error && error !== "bankName" && error !== "iban" && <p role="alert" className="text-sm text-bad">{t(BANK_ACCOUNT_ERRORS[error])}</p>}
      <div>
        <Button type="submit" variant="primary" disabled={pending}>{t(pending ? "bankAccount.saving" : "bankAccount.save")}</Button>
      </div>
    </form>
  );
}
