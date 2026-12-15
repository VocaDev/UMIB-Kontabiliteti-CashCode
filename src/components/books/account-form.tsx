"use client";

// "Llogari e re" (#226): the form. It only collects; addAccount adds the account as the user, and row security
// and the table's unique key decide. Relative imports, so vitest can load this file (it has no "@/" alias).
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useT } from "../shell/i18n";
import type { MessageKey } from "../shell/messages";
import { Button, SelectField, TextField } from "../ui";
import { errorMessageKey, type ActionResult } from "../../modules/ledger/errors";
import { ACCOUNT_TYPES, type AccountErrorCode } from "../../modules/ledger/account-schema";

export type AddAccount = (input: unknown) => Promise<ActionResult<{ accountId: string }, AccountErrorCode>>;

export function accountErrorKey(code: AccountErrorCode): MessageKey {
  return code === "codeTaken" ? "ledger.account.codeTaken" : errorMessageKey(code);
}

export function AccountForm({ companyId, addAccount }: { companyId: string; addAccount: AddAccount }) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [code, setCode] = useState<AccountErrorCode | null>(null);

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const form = new FormData(e.currentTarget);
    const input = {
      companyId,
      code: form.get("code"),
      nameSq: form.get("nameSq"),
      nameEn: form.get("nameEn"),
      type: form.get("type"),
    };
    start(async () => {
      const result = await addAccount(input).catch(() => ({ ok: false, code: "failed" }) as const);
      if (result.ok) {
        router.push("/chart-of-accounts");
        router.refresh();
        return;
      }
      setCode(result.code);
    });
  }

  return (
    <form onSubmit={submit} className="flex max-w-xl flex-col gap-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
        <TextField label={t("ledger.account.code")} name="code" required maxLength={20} autoComplete="off" inputMode="numeric" autoFocus />
        <SelectField
          label={t("ledger.account.type")}
          name="type"
          required
          defaultValue=""
          placeholder={t("ledger.account.typePick")}
          options={ACCOUNT_TYPES.map((type) => ({ value: type, label: t(`books.type.${type}`) }))}
        />
      </div>
      <TextField label={t("ledger.account.nameSq")} name="nameSq" required maxLength={200} autoComplete="off" />
      <TextField label={t("ledger.account.nameEn")} hint={t("ledger.account.nameEnHint")} name="nameEn" maxLength={200} autoComplete="off" />
      {code && <p role="alert" className="rounded-(--r) bg-bad-bg px-3 py-2 text-sm text-bad">{t(accountErrorKey(code))}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? t("ledger.account.adding") : t("ledger.account.add")}
        </Button>
        <Link href="/chart-of-accounts" className="text-sm text-ink-2 underline">{t("ledger.account.cancel")}</Link>
      </div>
    </form>
  );
}
