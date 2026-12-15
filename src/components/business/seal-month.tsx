"use client";

// "Vulos muajin" (#178): the button with its confirm dialog and the required reason. A disabled button
// says why. The server action calls seal_period as the signed-in user, which checks everything again.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition, type FormEvent } from "react";
import { sealMonth } from "../../modules/periods/actions";
import { SEAL_ERROR_KEYS } from "../../modules/periods/errors";
import { SEAL_REASON_MAX } from "../../modules/periods/schema";
import { useT } from "../shell/i18n";
import { Button, TextField } from "../ui";

/** B42: the reason is required. The dialog says so in the app's language, not in the browser's. */
export const reasonMissing = (reason: FormDataEntryValue | null) => typeof reason !== "string" || !reason.trim();

export function SealMonth({ periodId, month, ready, canSeal }: {
  periodId: string; month: string; ready: boolean; canSeal: boolean;
}) {
  const t = useT();
  const router = useRouter();
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [reasonError, setReasonError] = useState(false);
  const [pending, start] = useTransition();

  if (!canSeal || !ready) {
    return <Button variant="primary" disabledReason={t(canSeal ? "period.seal.notReady" : "period.seal.noRole")}>{t("period.seal.button")}</Button>;
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reason = new FormData(event.currentTarget).get("reason");
    if (reasonMissing(reason)) {
      setReasonError(true);
      event.currentTarget.querySelector<HTMLInputElement>('input[name="reason"]')?.focus();
      return;
    }
    start(async () => {
      const result = await sealMonth({ periodId, reason });
      if (result.ok) {
        setError(null);
        dialog.current?.close();
      } else {
        setError(t(SEAL_ERROR_KEYS[result.code]));
      }
      // Also after a refusal: the checklist on the page may be out of date.
      router.refresh();
    });
  }

  return (
    <>
      <Button variant="primary" onClick={() => { setError(null); setReasonError(false); dialog.current?.showModal(); }}>{t("period.seal.button")}</Button>
      <dialog
        ref={dialog}
        aria-labelledby={title}
        className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-(--r-lg) border border-rule bg-bg p-5 text-ink backdrop:bg-black/40"
      >
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <h2 id={title} className="text-base font-semibold">{t("period.seal.title", { month })}</h2>
          <p className="text-sm text-ink-2">{t("period.seal.explain")}</p>
          <TextField name="reason" required maxLength={SEAL_REASON_MAX} autoComplete="off" label={t("period.seal.reason")} hint={t("period.seal.reasonHint")}
            error={reasonError ? t("period.seal.reasonRequired") : undefined} onInput={() => setReasonError(false)} />
          {error && <p role="alert" className="text-sm text-bad">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" disabled={pending} onClick={() => dialog.current?.close()}>{t("period.seal.cancel")}</Button>
            <Button type="submit" variant="primary" disabled={pending}>{t(pending ? "period.seal.saving" : "period.seal.confirm")}</Button>
          </div>
        </form>
      </dialog>
    </>
  );
}
