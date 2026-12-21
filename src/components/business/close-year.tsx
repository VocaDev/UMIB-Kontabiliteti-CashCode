"use client";

// "Mbylle vitin" (#238), on Viti and beside an open December: the button and the dialog that says what
// happens before it happens. close_year checks the role and the list again. A disabled button says why.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition } from "react";
import { closeYear } from "../../modules/periods/actions";
import { CLOSE_YEAR_ERROR_KEYS } from "../../modules/periods/errors";
import { useT } from "../shell/i18n";
import type { MessageKey } from "../shell/messages";
import { Button } from "../ui";

export function CloseYear({ companyId, companyName, year, result, hasActivity, blocked }: {
  companyId: string; companyName: string; year: number;
  /** The year's profit or loss as the screens write it: a bigint can't cross to the browser. */
  result: string;
  /** False for a year with no revenue and no expenses: it closes without a closing entry. */
  hasActivity: boolean;
  /** Why the year can't be closed now. */
  blocked?: string;
}) {
  const t = useT();
  const router = useRouter();
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<MessageKey | null>(null);
  const [pending, start] = useTransition();
  if (blocked) return <Button variant="primary" disabledReason={blocked}>{t("year.close.button")}</Button>;

  const steps = [
    hasActivity ? t("year.close.step.entry", { year, result }) : t("year.close.step.noEntry", { year }),
    t("year.close.step.december", { year }),
    t("year.close.step.next", { next: year + 1 }),
  ];
  return (
    <>
      <Button variant="primary" onClick={() => { setError(null); dialog.current?.showModal(); }}>{t("year.close.button")}</Button>
      <dialog ref={dialog} aria-labelledby={`${id}-title`} aria-describedby={`${id}-warning`}
        className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-(--r-lg) border border-rule bg-bg p-5 text-left text-ink backdrop:bg-black/40">
        <div className="flex flex-col gap-4">
          <h2 id={`${id}-title`} className="text-base font-semibold wrap-anywhere">{t("year.close.title", { year, company: companyName })}</h2>
          <p className="text-sm text-ink-2">{t("year.close.intro")}</p>
          <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm">{steps.map((step) => <li key={step}>{step}</li>)}</ol>
          <p id={`${id}-warning`} className="text-sm font-medium">{t("year.close.final", { year })}</p>
          {error && <p role="alert" className="text-sm text-bad">{t(error)}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" disabled={pending} onClick={() => dialog.current?.close()}>{t("period.seal.cancel")}</Button>
            <Button variant="primary" disabled={pending} onClick={() => start(async () => {
              const answer = await closeYear({ companyId, year }).catch(() => ({ ok: false as const, code: "failed" as const }));
              setError(answer.ok ? null : CLOSE_YEAR_ERROR_KEYS[answer.code]);
              if (answer.ok) dialog.current?.close();
              // Also after a refusal: what the page shows may be out of date.
              router.refresh();
            })}>{pending ? t("year.close.saving") : t("year.close.confirm", { year })}</Button>
          </div>
        </div>
      </dialog>
    </>
  );
}
