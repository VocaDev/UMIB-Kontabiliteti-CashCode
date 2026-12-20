"use client";

// "Dërgo raportin klientit" on Periudhat (#236), after a seal: a dialog with an optional note.
// send_month_report (#298) checks the role and the seal, and sends a month once.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition, type FormEvent } from "react";
import { sendMonthReport } from "../../modules/periods/actions";
import { REPORT_ERROR_KEYS } from "../../modules/periods/errors";
import { REPORT_NOTE_MAX } from "../../modules/periods/schema";
import { useT } from "../shell/i18n";
import type { MessageKey } from "../shell/messages";
import { Button } from "../ui";

export function SendReport({ periodId, month }: { periodId: string; month: string }) {
  const t = useT();
  const router = useRouter();
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<MessageKey | null>(null);
  const [pending, start] = useTransition();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const note = new FormData(event.currentTarget).get("note");
    start(async () => {
      const result = await sendMonthReport(periodId, note).catch(() => ({ ok: false as const, code: "failed" as const }));
      setError(result.ok ? null : REPORT_ERROR_KEYS[result.code]);
      if (result.ok) dialog.current?.close();
      // Also after a refusal: the month may have been reopened or already sent.
      router.refresh();
    });
  }

  return (
    <>
      <Button variant="primary" onClick={() => { setError(null); dialog.current?.showModal(); }}>{t("firm.report.button")}</Button>
      <dialog ref={dialog} aria-labelledby={`${id}-title`}
        className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-(--r-lg) border border-rule bg-bg p-5 text-ink backdrop:bg-black/40">
        <form onSubmit={submit} className="flex flex-col gap-4">
          <h2 id={`${id}-title`} className="text-base font-semibold">{t("firm.report.title", { month })}</h2>
          <p className="text-sm text-ink-2">{t("firm.report.explain")}</p>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${id}-note`} className="text-[13px] font-medium text-ink-2">{t("firm.report.note")}</label>
            <textarea id={`${id}-note`} name="note" rows={4} maxLength={REPORT_NOTE_MAX}
              className="w-full rounded-(--r) border border-input bg-field px-3 py-2 text-ink" />
          </div>
          {error && <p role="alert" className="text-sm text-bad">{t(error)}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" disabled={pending} onClick={() => dialog.current?.close()}>{t("period.seal.cancel")}</Button>
            <Button type="submit" variant="primary" disabled={pending}>{t(pending ? "firm.report.sending" : "firm.report.send")}</Button>
          </div>
        </form>
      </dialog>
    </>
  );
}
