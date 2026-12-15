"use client";

import Link from "next/link";
import {
  useActionState,
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
  type FocusEvent,
  type FormEvent,
  type InputHTMLAttributes,
  type ReactNode,
} from "react";
import { useTheme } from "@/components/shell/hooks";
import { useI18n, useT } from "@/components/shell/i18n";
import { Icon } from "@/components/shell/icons";
import type { MessageKey } from "@/components/shell/messages";
import { setTheme } from "@/components/shell/preferences";
import { PASSWORD_MAX, PASSWORD_MIN, SIGN_IN_PATH, type FieldErrors } from "@/modules/tenancy";
import { resendEmail, type FormError, type FormState } from "@/modules/tenancy/actions";

// The shared parts of the auth pages (#66). Every tap target is at least 44 px,
// and inputs use 16 px text so phones don't zoom in on focus.

const LIMITS = { min: PASSWORD_MIN, max: PASSWORD_MAX };

function focusFirst(form: HTMLFormElement | null, errors: Record<string, unknown>) {
  const first = Object.keys(errors).find((name) => errors[name]);
  if (first) form?.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus();
}

// One form's state. The server's checks also run in the browser: a field is checked
// when the user leaves it (if something was typed) and all fields on submit, never
// while typing. An error goes away as soon as its field is edited. After a check
// fails, in the browser or on the server, the first wrong field gets the focus.
export function useAuthForm<F extends string>(
  action: (state: FormState<F>, form: FormData) => Promise<FormState<F>>,
  parse: (form: FormData) => { ok: true } | { ok: false; fields: FieldErrors<F> },
) {
  const ref = useRef<HTMLFormElement>(null);
  const [state, formAction, pending] = useActionState(action, {});
  const [local, setLocal] = useState<{ after: FormState<F>; fields: FieldErrors<F> } | null>(null);
  const fields: FieldErrors<F> = local && local.after === state ? local.fields : (state.fields ?? {});

  // The server's answer: field errors from Supabase (a weak password).
  useEffect(() => {
    if (state.fields) focusFirst(ref.current, state.fields);
  }, [state]);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    const parsed = parse(new FormData(event.currentTarget));
    if (parsed.ok) return setLocal(null);
    event.preventDefault();
    setLocal({ after: state, fields: parsed.fields });
    focusFirst(event.currentTarget, parsed.fields);
  }

  function onBlur(event: FocusEvent<HTMLFormElement>) {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || input.type === "radio" || input.type === "hidden") return;
    // Pasted emails often carry spaces.
    if (input.type === "email") input.value = input.value.trim();
    // Leaving an empty field, or moving to its own show-password button, isn't "done".
    if (!input.value || input.parentElement?.contains(event.relatedTarget)) return;
    const parsed = parse(new FormData(event.currentTarget));
    const name = input.name as F;
    const error = parsed.ok ? undefined : parsed.fields[name];
    if (error !== fields[name]) setLocal({ after: state, fields: { ...fields, [name]: error } });
  }

  function clear(name: F) {
    if (fields[name]) setLocal({ after: state, fields: { ...fields, [name]: undefined } });
  }

  const form = { ref, action: formAction, onSubmit, onBlur, noValidate: true };
  return { state, form, pending, fields, clear };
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

const INPUT = "h-11 w-full rounded-(--r) border bg-field px-3.5 text-base text-ink placeholder:text-ink-3";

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
  const isEmail = type === "email";
  // The hint (the password rule) shows before typing; an error takes its place.
  const describedBy = error ? `${id}-err` : hint ? `${id}-hint` : undefined;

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
          aria-describedby={describedBy}
          className={`${INPUT} ${error ? "border-bad" : "border-input"} ${isPassword ? "pr-12" : ""}`}
          onChange={onEdit}
          {...(isEmail || isPassword ? { autoCapitalize: "none", autoCorrect: "off", spellCheck: false } : {})}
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
      {error && (
        <p id={`${id}-err`} className="text-[13px] text-bad">
          {t(error, LIMITS)}
        </p>
      )}
      {hint && !error && (
        <p id={`${id}-hint`} className="text-[13px] text-ink-3">
          {hint}
        </p>
      )}
    </div>
  );
}

function Spinner() {
  return (
    <svg className="h-4 w-4 flex-none motion-safe:animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity=".3" strokeWidth="2.5" />
      <path d="M21 12a9 9 0 00-9-9" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

export function SubmitButton({ pending, label, pendingLabel }: { pending: boolean; label: string; pendingLabel: string }) {
  return (
    <button
      type="submit"
      disabled={pending}
      className="mt-2 inline-flex h-11 w-full items-center justify-center gap-2.5 rounded-(--r) bg-primary px-4 text-[15px] font-medium text-primary-ink transition-opacity hover:opacity-90 disabled:cursor-wait disabled:opacity-70"
    >
      {pending && <Spinner />}
      {pending ? pendingLabel : label}
    </button>
  );
}

// "No account yet? Sign up": the line under each form that leads to the other page.
export function SwitchLine({ text, href, link }: { text: string; href: string; link: string }) {
  return (
    <p className="mt-8 text-sm text-ink-2">
      {text} <TextLink href={href}>{link}</TextLink>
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

// Supabase sends one auth email per address per minute (its default), so "send it
// again" waits that long, with a countdown, instead of failing.
const RESEND_WAIT_MS = 60_000;

// "Check your email": shown in place of the form once a link was sent, with a way
// to send it again. `next` is the invitation link (#234) a sign-up came from, so neither way out loses it.
export function SentState({ text, email, kind, next }: { text: MessageKey; email: string; kind: "signup" | "reset"; next?: string }) {
  const t = useT();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<{ ok: true } | { ok: false; error: FormError } | null>(null);
  const [readyAt, setReadyAt] = useState(() => Date.now() + RESEND_WAIT_MS);
  const [now, setNow] = useState(() => Date.now());
  const [before, after] = t(text).split("{email}");
  const wait = Math.max(0, Math.ceil((readyAt - now) / 1000));

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const resend = () =>
    startTransition(async () => {
      const answer = await resendEmail(kind, email, next);
      // Updates after an await need their own transition to land with it.
      startTransition(() => {
        setResult(answer);
        if (answer.ok) setReadyAt(Date.now() + RESEND_WAIT_MS);
      });
    });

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

      <div className="mt-6 flex flex-wrap items-center gap-x-6">
        <button
          type="button"
          onClick={resend}
          disabled={pending || wait > 0}
          className="inline-flex min-h-11 items-center gap-2 font-medium text-link underline-offset-4 hover:underline disabled:cursor-default disabled:text-ink-3 disabled:no-underline"
        >
          {pending && <Spinner />}
          {pending ? t("auth.sent.resending") : wait > 0 ? t("auth.sent.resendIn", { s: wait }) : t("auth.sent.resend")}
        </button>
        {kind === "reset" && <TextLink href={SIGN_IN_PATH}>{t("auth.sent.back")}</TextLink>}
      </div>
      <p role="status" className={`mt-2 text-sm ${result && !result.ok ? "text-bad" : "text-ok"}`}>
        {result && (result.ok ? t("auth.sent.resent") : t(result.error))}
      </p>
      {/* For everybody: an email that already has an account gets no link, and the screen must not say so (#327). */}
      {kind === "signup" && <SwitchLine text={t("auth.signUp.haveAccount")} href={next ? `${SIGN_IN_PATH}?next=${encodeURIComponent(next)}` : SIGN_IN_PATH} link={t("auth.signUp.toSignIn")} />}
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
