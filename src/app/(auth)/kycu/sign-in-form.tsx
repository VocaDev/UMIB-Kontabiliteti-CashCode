"use client";

import Link from "next/link";
import { useT } from "@/components/shell/i18n";
import { FORGOT_PATH, SIGN_UP_PATH, parseSignIn } from "@/modules/tenancy";
import { signIn } from "@/modules/tenancy/actions";
import { AuthField, FormAlert, SubmitButton, SwitchLine, useAuthForm } from "../auth-ui";

export function SignInForm({ next }: { next?: string }) {
  const t = useT();
  const { state, form, pending, fields, clear } = useAuthForm(signIn, parseSignIn);

  return (
    <>
      <form {...form} className="flex flex-col gap-5">
        {next && <input type="hidden" name="next" value={next} />}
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
        <AuthField
          label={t("auth.password")}
          name="password"
          type="password"
          autoComplete="current-password"
          error={fields.password}
          onEdit={() => clear("password")}
          required
          aside={
            <Link href={FORGOT_PATH} className="-my-3 inline-flex min-h-11 items-center text-[13px] font-medium text-link underline-offset-4 hover:underline">
              {t("auth.signIn.forgot")}
            </Link>
          }
        />
        <FormAlert error={state.error} />
        <SubmitButton pending={pending} label={t("auth.signIn.submit")} pendingLabel={t("auth.signIn.submitting")} />
      </form>
      <SwitchLine text={t("auth.signIn.noAccount")} href={next ? `${SIGN_UP_PATH}?next=${encodeURIComponent(next)}` : SIGN_UP_PATH} link={t("auth.signIn.toSignUp")} />
    </>
  );
}
