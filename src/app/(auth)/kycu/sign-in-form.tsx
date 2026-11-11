"use client";

import { useActionState } from "react";
import { useI18n } from "@/components/shell/i18n";
import { Button, TextField } from "@/components/ui";
import { signIn, type SignInState } from "@/modules/tenancy/actions";

export function SignInForm() {
  const { t } = useI18n();
  const [state, action, pending] = useActionState<SignInState, FormData>(signIn, {});

  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <TextField
        label={t("auth.email")}
        name="email"
        type="email"
        autoComplete="username"
        inputMode="email"
        defaultValue={state.email}
        required
        autoFocus
      />
      <TextField label={t("auth.password")} name="password" type="password" autoComplete="current-password" required />
      {state.error && (
        <p role="alert" className="rounded-(--r) bg-bad-bg px-3 py-2 text-sm text-bad">
          {t(state.error)}
        </p>
      )}
      <Button type="submit" variant="primary" disabled={pending}>
        {pending ? t("auth.submitting") : t("auth.submit")}
      </Button>
    </form>
  );
}
