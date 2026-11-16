"use client";

import { useT } from "@/components/shell/i18n";
import { Icon, type IconName } from "@/components/shell/icons";
import type { MessageKey } from "@/components/shell/messages";
import { PASSWORD_MIN, SIGN_IN_PATH, parseSignUp, type AccountType } from "@/modules/tenancy";
import { signUp } from "@/modules/tenancy/actions";
import { AuthField, AuthHeading, FormAlert, SentState, SubmitButton, SwitchLine, useAuthForm } from "../auth-ui";

const MODES: { value: AccountType; icon: IconName; label: MessageKey; hint: MessageKey }[] = [
  { value: "accountant", icon: "clients", label: "auth.mode.accountant", hint: "auth.mode.accountantHint" },
  { value: "business", icon: "summary", label: "auth.mode.business", hint: "auth.mode.businessHint" },
];

export function SignUpForm({ mode }: { mode?: AccountType }) {
  const t = useT();
  const { state, formAction, pending, fields, onSubmit, clear } = useAuthForm(signUp, parseSignUp);
  if (state.sentTo) return <SentState text="auth.sent.signUp" email={state.sentTo} />;

  const chosen = state.values?.accountType ?? mode;
  const modeError = fields.accountType;

  return (
    <>
      <AuthHeading title={t("auth.signUp.title")} lede={t("auth.signUp.lede")} />
      <form action={formAction} onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
        <fieldset aria-describedby={modeError ? "mode-msg" : undefined}>
          <legend className="mb-1.5 text-[13px] font-medium text-ink-2">{t("auth.mode.legend")}</legend>
          <div className="grid gap-2">
            {MODES.map((m) => (
              <label
                key={m.value}
                className={`flex min-h-11 cursor-pointer gap-3 rounded-(--r) border bg-field p-3.5 hover:bg-hover has-checked:border-primary has-checked:bg-field has-checked:shadow-[inset_0_0_0_1px_var(--primary)] has-focus-visible:outline-2 has-focus-visible:outline-(--focus) ${modeError ? "border-bad" : "border-input"}`}
              >
                <input
                  type="radio"
                  name="accountType"
                  value={m.value}
                  defaultChecked={chosen === m.value}
                  onChange={() => clear("accountType")}
                  className="peer sr-only"
                />
                <span className="flex h-8 w-8 flex-none items-center justify-center rounded-(--r) bg-soft text-ink-2 peer-checked:bg-primary peer-checked:text-primary-ink">
                  <Icon name={m.icon} />
                </span>
                <span className="flex flex-col">
                  <span className="text-sm font-semibold text-ink">{t(m.label)}</span>
                  <span className="text-[13px] text-ink-3">{t(m.hint)}</span>
                </span>
              </label>
            ))}
          </div>
          {modeError && (
            <p id="mode-msg" className="mt-1.5 text-[13px] text-bad">
              {t(modeError)}
            </p>
          )}
        </fieldset>

        <AuthField
          label={t("auth.name")}
          name="fullName"
          autoComplete="name"
          defaultValue={state.values?.fullName}
          error={fields.fullName}
          onEdit={() => clear("fullName")}
          required
        />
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
        />
        <AuthField
          label={t("auth.password")}
          name="password"
          type="password"
          autoComplete="new-password"
          hint={t("auth.passwordHint", { min: PASSWORD_MIN })}
          error={fields.password}
          onEdit={() => clear("password")}
          required
        />
        <FormAlert error={state.error} />
        <SubmitButton pending={pending} label={t("auth.signUp.submit")} pendingLabel={t("auth.signUp.submitting")} />
      </form>
      <SwitchLine text={t("auth.signUp.haveAccount")} href={SIGN_IN_PATH} link={t("auth.signUp.toSignIn")} />
    </>
  );
}
