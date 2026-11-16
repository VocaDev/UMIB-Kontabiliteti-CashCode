"use client";

import { useT } from "@/components/shell/i18n";
import { PASSWORD_MIN, parseReset } from "@/modules/tenancy";
import { updatePassword } from "@/modules/tenancy/actions";
import { AuthField, AuthHeading, FormAlert, SubmitButton, useAuthForm } from "../auth-ui";

export function ResetForm() {
  const t = useT();
  const { state, formAction, pending, fields, onSubmit, clear } = useAuthForm(updatePassword, parseReset);

  return (
    <>
      <AuthHeading title={t("auth.reset.title")} lede={t("auth.reset.lede")} />
      <form action={formAction} onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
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
