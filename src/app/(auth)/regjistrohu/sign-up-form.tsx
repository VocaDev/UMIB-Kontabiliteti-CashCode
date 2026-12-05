"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { useT } from "@/components/shell/i18n";
import { Icon, type IconName } from "@/components/shell/icons";
import type { MessageKey } from "@/components/shell/messages";
import { PASSWORD_MIN, SIGN_IN_PATH, parseAccountType, parseSignUp, type AccountType } from "@/modules/tenancy";
import { signUp } from "@/modules/tenancy/actions";
import { AuthField, AuthHeading, FormAlert, SentState, SubmitButton, SwitchLine, useAuthForm } from "../auth-ui";

const MODES: { value: AccountType; icon: IconName; label: MessageKey; hint: MessageKey }[] = [
  { value: "accountant", icon: "clients", label: "auth.mode.accountant", hint: "auth.mode.accountantHint" },
  { value: "business", icon: "summary", label: "auth.mode.business", hint: "auth.mode.businessHint" },
];

const CARD = "flex min-h-11 items-center gap-3 rounded-(--r) border bg-field p-3.5";
const SELECTED = "border-primary shadow-[inset_0_0_0_1px_var(--primary)]";

function ModeText({ mode, selected }: { mode: (typeof MODES)[number]; selected: boolean }) {
  const t = useT();
  return (
    <>
      <span
        className={`flex h-8 w-8 flex-none items-center justify-center rounded-(--r) ${selected ? "bg-primary text-primary-ink" : "bg-soft text-ink-2"}`}
      >
        <Icon name={mode.icon} />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="text-sm font-semibold text-ink">{t(mode.label)}</span>
        <span className="text-[13px] text-ink-3">{t(mode.hint)}</span>
      </span>
    </>
  );
}

// The account type. Opened from the website's buttons (?mode=), it is already
// chosen: one selected card with "Change". Otherwise the two choices.
function ModeChoice({ preset, error, onPick }: { preset?: AccountType; error?: MessageKey; onPick: () => void }) {
  const t = useT();
  const group = useRef<HTMLFieldSetElement>(null);
  const [open, setOpen] = useState(!preset);
  const [value, setValue] = useState(preset);
  const chosen = MODES.find((m) => m.value === value);

  if (!open && chosen) {
    return (
      <div className="flex flex-col gap-1.5">
        <span className="text-[13px] font-medium text-ink-2">{t("auth.mode.legend")}</span>
        <div className={`${CARD} ${SELECTED}`}>
          <input type="hidden" name="accountType" value={chosen.value} />
          <ModeText mode={chosen} selected />
          <button
            type="button"
            className="-my-2 ml-auto inline-flex min-h-11 flex-none items-center px-1 text-[13px] font-medium text-link underline-offset-4 hover:underline"
            aria-label={t("auth.mode.changeLabel")}
            onClick={() => {
              setOpen(true);
              requestAnimationFrame(() => group.current?.querySelector<HTMLInputElement>("input:checked")?.focus());
            }}
          >
            {t("auth.mode.change")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <fieldset ref={group} aria-describedby={error ? "mode-err" : undefined}>
      <legend className="mb-1.5 text-[13px] font-medium text-ink-2">{t("auth.mode.legend")}</legend>
      <div className="grid gap-2">
        {MODES.map((m) => (
          <label
            key={m.value}
            className={`${CARD} cursor-pointer hover:bg-hover has-checked:bg-field has-focus-visible:outline-2 has-focus-visible:outline-(--focus) ${
              value === m.value ? SELECTED : error ? "border-bad" : "border-input"
            }`}
          >
            <input
              type="radio"
              name="accountType"
              value={m.value}
              defaultChecked={value === m.value}
              onChange={() => {
                setValue(m.value);
                onPick();
              }}
              className="sr-only"
            />
            <ModeText mode={m} selected={value === m.value} />
          </label>
        ))}
      </div>
      {error && (
        <p id="mode-err" className="mt-1.5 text-[13px] text-bad">
          {t(error)}
        </p>
      )}
    </fieldset>
  );
}

export function SignUpForm({ mode }: { mode?: AccountType }) {
  const t = useT();
  const { state, form, pending, fields, clear } = useAuthForm(signUp, parseSignUp);
  if (state.sentTo) return <SentState text="auth.sent.signUp" email={state.sentTo} kind="signup" />;

  return (
    <>
      <AuthHeading title={t("auth.signUp.title")} lede={t("auth.signUp.lede")} />
      <form {...form} className="flex flex-col gap-5">
        <ModeChoice
          preset={parseAccountType(state.values?.accountType) ?? mode}
          error={fields.accountType}
          onPick={() => clear("accountType")}
        />
        <AuthField
          label={t("auth.name")}
          name="fullName"
          autoComplete="name"
          autoCapitalize="words"
          defaultValue={state.values?.fullName}
          error={fields.fullName}
          onEdit={() => clear("fullName")}
          required
          autoFocus
        />
        <AuthField
          label={t("auth.email")}
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          defaultValue={state.values?.email}
          error={fields.email}
          errorAction={
            fields.email === "auth.err.emailTaken" && (
              <Link href={SIGN_IN_PATH} className="font-medium text-link underline underline-offset-4">
                {t("auth.signUp.toSignIn")}
              </Link>
            )
          }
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
      <p className="mt-4 text-xs leading-5 text-ink-3">
        {t("site.legal.signUpNotice")}{" "}
        <Link href="/privatesia" className="font-medium text-link underline underline-offset-4">
          {t("site.legal.privacy")}
        </Link>{" "}
        {t("site.legal.and")}{" "}
        <Link href="/kushtet" className="font-medium text-link underline underline-offset-4">
          {t("site.legal.terms")}
        </Link>
      </p>
      <SwitchLine text={t("auth.signUp.haveAccount")} href={SIGN_IN_PATH} link={t("auth.signUp.toSignIn")} />
    </>
  );
}
