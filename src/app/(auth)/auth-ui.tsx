"use client";

import Link from "next/link";
import { useActionState, useId, useState, type FormEvent, type InputHTMLAttributes, type ReactNode } from "react";
import { useTheme } from "@/components/shell/hooks";
import { useI18n, useT } from "@/components/shell/i18n";
import { Icon } from "@/components/shell/icons";
import type { MessageKey } from "@/components/shell/messages";
import { setTheme } from "@/components/shell/preferences";
import { PASSWORD_MAX, PASSWORD_MIN, type FieldErrors } from "@/modules/tenancy";
import type { FormState } from "@/modules/tenancy/actions";

// The shared parts of the auth pages (#66). Every tap target is at least 44 px,
// and inputs use 16 px text so phones don't zoom in on focus.

const LIMITS = { min: PASSWORD_MIN, max: PASSWORD_MAX };

// One form's state. The same checks as the server run in the browser first, so the
// errors show at once; the server still checks everything. An error goes away as
// soon as its field is edited.
export function useAuthForm<F extends string>(
  action: (state: FormState<F>, form: FormData) => Promise<FormState<F>>,
  parse: (form: FormData) => { ok: true } | { ok: false; fields: FieldErrors<F> },
) {
  const [state, formAction, pending] = useActionState(action, {});
  const [local, setLocal] = useState<{ after: FormState<F>; fields: FieldErrors<F> } | null>(null);
  const fields: FieldErrors<F> = local && local.after === state ? local.fields : (state.fields ?? {});

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    const parsed = parse(new FormData(event.currentTarget));
    if (parsed.ok) return setLocal(null);
    event.preventDefault();
    setLocal({ after: state, fields: parsed.fields });
    const first = Object.keys(parsed.fields)[0];
    event.currentTarget.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus();
  }

  function clear(name: F) {
    if (fields[name]) setLocal({ after: state, fields: { ...fields, [name]: undefined } });
  }

  return { state, formAction, pending, fields, onSubmit, clear };
}

export function AuthHeading({ title, lede }: { title: string; lede?: ReactNode }) {
  return (
    <div className="mb-8">
      <h1 className="text-2xl leading-tight font-semibold tracking-[-0.01em] text-ink">{title}</h1>
      {lede && <p className="mt-2 text-[15px] text-ink-2">{lede}</p>}
    </div>
  );
}

export function FormAlert({ error }: { error?: MessageKey }) {
  const t = useT();
  if (!error) return null;
  return (
    <p role="alert" className="rounded-(--r) bg-bad-bg px-3.5 py-3 text-sm text-bad">
      {t(error, LIMITS)}
    </p>
  );
}

const INPUT =
  "h-11 w-full rounded-(--r) border bg-field px-3.5 text-base text-ink placeholder:text-ink-3 aria-invalid:border-bad";

type FieldProps = {
  label: string;
  name: string;
  error?: MessageKey;
  hint?: string;
  aside?: ReactNode;
  onEdit?: () => void;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "name">;

export function AuthField({ label, name, error, hint, aside, onEdit, type = "text", ...rest }: FieldProps) {
  const t = useT();
  const id = useId();
  const [shown, setShown] = useState(false);
  const isPassword = type === "password";
  const message = error ? t(error, LIMITS) : hint;

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-end justify-between gap-3">
        <label htmlFor={id} className="text-[13px] font-medium text-ink-2">
          {label}
        </label>
        {aside}
      </div>
      <div className="relative">
        <input
          id={id}
          name={name}
          type={isPassword && shown ? "text" : type}
          aria-invalid={error ? true : undefined}
          aria-describedby={message ? `${id}-msg` : undefined}
          className={`${INPUT} ${error ? "border-bad" : "border-input"} ${isPassword ? "pr-12" : ""}`}
          onChange={onEdit}
          {...rest}
        />
        {isPassword && (
          <button
            type="button"
            className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-(--r) text-ink-3 hover:text-ink"
            aria-label={t(shown ? "auth.hidePassword" : "auth.showPassword")}
            aria-pressed={shown}
            onClick={() => setShown(!shown)}
          >
            <svg className="shell-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
              <circle cx="12" cy="12" r="3" />
              {shown && <path d="M4 4l16 16" />}
            </svg>
          </button>
        )}
      </div>
      {message && (
        <p id={`${id}-msg`} className={`text-[13px] ${error ? "text-bad" : "text-ink-3"}`}>
          {message}
        </p>
      )}
    </div>
  );
}

export function SubmitButton({ pending, label, pendingLabel }: { pending: boolean; label: string; pendingLabel: string }) {
  return (
    <button
      type="submit"
      disabled={pending}
      aria-disabled={pending}
      className="mt-2 inline-flex h-11 w-full items-center justify-center rounded-(--r) bg-primary px-4 text-[15px] font-medium text-primary-ink transition-opacity hover:opacity-90 disabled:cursor-wait disabled:opacity-60"
    >
      {pending ? pendingLabel : label}
    </button>
  );
}

// "No account yet? Sign up": the line under each form that leads to the other page.
export function SwitchLine({ text, href, link }: { text: string; href: string; link: string }) {
  return (
    <p className="mt-8 text-sm text-ink-2">
      {text}{" "}
      <TextLink href={href}>{link}</TextLink>
    </p>
  );
}

export function TextLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="inline-flex min-h-11 min-w-11 items-center font-medium text-link underline-offset-4 hover:underline">
      {children}
    </Link>
  );
}

// "Check your email": shown in place of the form once a link was sent.
export function SentState({ text, email }: { text: MessageKey; email: string }) {
  const t = useT();
  const [before, after] = t(text).split("{email}");
  return (
    <div>
      <span className="mb-6 flex h-11 w-11 items-center justify-center rounded-(--r) bg-soft text-ink">
        <Icon name="inbox" />
      </span>
      <AuthHeading
        title={t("auth.sent.title")}
        lede={
          <>
            {before}
            <strong className="font-semibold break-all text-ink">{email}</strong>
            {after}
          </>
        }
      />
      <p className="-mt-4 text-sm text-ink-3">{t("auth.sent.hint")}</p>
      <p className="mt-6">
        <TextLink href="/kycu">{t("auth.sent.back")}</TextLink>
      </p>
    </div>
  );
}

// Language and theme, the same two switches as in the app's top bar.
export function AuthTools() {
  const { lang, setLang, t } = useI18n();
  const theme = useTheme();
  const langLabel = t("lang.change", { lang: t("lang.code") });
  const themeLabel = t(theme === "dark" ? "theme.toLight" : "theme.toDark");
  const tool = "inline-flex h-11 min-w-11 items-center justify-center rounded-(--r) px-2 text-sm font-medium text-ink-2 hover:bg-hover hover:text-ink";

  return (
    <div className="flex items-center gap-1">
      <button type="button" className={tool} aria-label={langLabel} title={langLabel} onClick={() => setLang(lang === "sq" ? "en" : "sq")}>
        {t("lang.code")}
      </button>
      <button
        type="button"
        className={tool}
        aria-label={themeLabel}
        title={themeLabel}
        onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
      >
        <Icon name="moon" className="auth-moon" />
        <Icon name="sun" className="auth-sun" />
      </button>
    </div>
  );
}
