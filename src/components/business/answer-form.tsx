"use client";

// The owner's answer in words (#389): to the question of a waiting draft, or to a request of the accountant.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { answerQuestion } from "../../modules/documents/actions";
import type { AnswerErrorCode } from "../../modules/documents/types";
import { useT } from "../shell/i18n";
import { Button, TextField } from "../ui";

export function AnswerForm({ kind, id }: { kind: "request" | "draft"; id: string }) {
  const t = useT();
  const router = useRouter();
  const [error, setError] = useState<AnswerErrorCode | null>(null);
  const [pending, start] = useTransition();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = String(new FormData(event.currentTarget).get("text") ?? "").trim();
    if (!text) return setError("invalid");
    start(async () => {
      const result = await answerQuestion({ kind, id, text }).catch(() => ({ ok: false as const, code: "failed" as const }));
      setError(result.ok ? null : result.code);
      if (result.ok) router.refresh();
    });
  }
  return (
    <form onSubmit={submit} noValidate className="mt-2 flex flex-col items-start gap-2">
      <div className="w-full">
        <TextField name="text" required maxLength={500} autoComplete="off" label={t("bank.question.answer.label")}
          error={error ? t(`ceo.answer.error.${error}`) : undefined} />
      </div>
      <Button type="submit" disabled={pending}>{t(pending ? "bank.question.sending" : "bank.question.answer.send")}</Button>
    </form>
  );
}
