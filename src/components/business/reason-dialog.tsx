"use client";

// A button that opens a dialog with a required reason: "Vulos muajin" (#178) and "Rihap muajin" (#352).
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { SEAL_REASON_MAX } from "../../modules/periods/schema";
import { useT } from "../shell/i18n";
import type { MessageKey } from "../shell/messages";
import { Button, TextField } from "../ui";

/** B42: the reason is required. The dialog says so in the app's language, not in the browser's. */
export const reasonMissing = (reason: FormDataEntryValue | null) => typeof reason !== "string" || !reason.trim();

export function ReasonDialog({ variant, button, title, children, hint, missing, confirm, saving, submit }: {
  variant: "primary" | "soft"; button: string; title: string; children: ReactNode;
  hint: string; missing: string; confirm: string; saving: string;
  /** Calls the server action. Returns the message of what went wrong, or null when it worked. */
  submit: (reason: FormDataEntryValue | null) => Promise<MessageKey | null>;
}) {
  const t = useT();
  const router = useRouter();
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<MessageKey | null>(null);
  const [reasonError, setReasonError] = useState(false);
  const [pending, start] = useTransition();

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reason = new FormData(event.currentTarget).get("reason");
    if (reasonMissing(reason)) {
      setReasonError(true);
      event.currentTarget.querySelector<HTMLInputElement>('input[name="reason"]')?.focus();
      return;
    }
    start(async () => {
      const failed = await submit(reason);
      setError(failed);
      if (!failed) dialog.current?.close();
      // Also after a refusal: what the page shows may be out of date.
      router.refresh();
    });
  }

  return (
    <>
      <Button variant={variant} onClick={() => { setError(null); setReasonError(false); dialog.current?.showModal(); }}>{button}</Button>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-(--r-lg) border border-rule bg-bg p-5 text-ink backdrop:bg-black/40"
      >
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          <h2 id={titleId} className="text-base font-semibold">{title}</h2>
          {children}
          <TextField name="reason" required maxLength={SEAL_REASON_MAX} autoComplete="off" label={t("period.seal.reason")} hint={hint}
            error={reasonError ? missing : undefined} onInput={() => setReasonError(false)} />
          {error && <p role="alert" className="text-sm text-bad">{t(error)}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" disabled={pending} onClick={() => dialog.current?.close()}>{t("period.seal.cancel")}</Button>
            <Button type="submit" variant="primary" disabled={pending}>{pending ? saving : confirm}</Button>
          </div>
        </form>
      </dialog>
    </>
  );
}
