"use client";

import Link from "next/link";
import { useT } from "@/components/shell/i18n";
import { Icon } from "@/components/shell/icons";
import { PASSWORD_MIN, parseReset } from "@/modules/tenancy";
import { updatePassword } from "@/modules/tenancy/actions";
import { AuthField, AuthHeading, FormAlert, SubmitButton, useAuthForm } from "../auth-ui";

export function ResetForm() {
  const t = useT();
  const { state, form, pending, fields, clear } = useAuthForm(updatePassword, parseReset);

  if (state.done) {
    return (
      <div role="status">
        <span className="mb-6 flex h-11 w-11 items-center justify-center rounded-(--r) bg-ok-bg text-ok">
          <Icon name="approve" />
        </span>
        <AuthHeading title={t("auth.reset.doneTitle")} lede={t("auth.reset.done")} />
        <Link
          href={state.done}
          autoFocus
          className="inline-flex h-11 w-full items-center justify-center rounded-(--r) bg-primary px-4 text-[15px] font-medium text-primary-ink hover:opacity-90"
        >
          {t("auth.reset.continue")}
        </Link>
      </div>
    );
  }

  return (
    <>
      <AuthHeading title={t("auth.reset.title")} lede={t("auth.reset.lede")} />
      <form {...form} className="flex flex-col gap-5">
        <AuthField
          label={t("auth.reset.password")}
          name="password"
          type="password"
          autoComplete="new-password"
          hint={t("auth.passwordHint", { min: PASSWORD_MIN })}
          error={fields.password}
          onEdit={() => clear("password")}
          required
          autoFocus
        />
        <AuthField
          label={t("auth.reset.confirm")}
          name="confirm"
          type="password"
          autoComplete="new-password"
          error={fields.confirm}
          onEdit={() => clear("confirm")}
          required
        />
        <FormAlert error={state.error} />
        <SubmitButton pending={pending} label={t("auth.reset.submit")} pendingLabel={t("auth.reset.submitting")} />
      </form>
    </>
  );
}
