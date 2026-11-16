"use client";

import { useT } from "@/components/shell/i18n";
import { SIGN_IN_PATH, parseForgot } from "@/modules/tenancy";
import { requestPasswordReset } from "@/modules/tenancy/actions";
import { AuthField, AuthHeading, FormAlert, SentState, SubmitButton, SwitchLine, useAuthForm } from "../auth-ui";

export function ForgotForm() {
  const t = useT();
  const { state, formAction, pending, fields, onSubmit, clear } = useAuthForm(requestPasswordReset, parseForgot);
  if (state.sentTo) return <SentState text="auth.sent.reset" email={state.sentTo} />;

  return (
    <>
      <AuthHeading title={t("auth.forgot.title")} lede={t("auth.forgot.lede")} />
      <form action={formAction} onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
        <AuthField
          label={t("auth.email")}
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          defaultValue={state.values?.email}
          error={fields.email}
          onEdit={() => clear("email")}
          required
          autoFocus
        />
        <FormAlert error={state.error} />
        <SubmitButton pending={pending} label={t("auth.forgot.submit")} pendingLabel={t("auth.forgot.submitting")} />
      </form>
      <SwitchLine text={t("auth.forgot.remembered")} href={SIGN_IN_PATH} link={t("auth.signUp.toSignIn")} />
    </>
  );
}
