"use client";

// The buttons of bank matching (#179): "Lidhe" on each suggestion and "Prano të sigurtat" for the safe
// ones; and the field for a question to the client or its answer (#355). The server actions come in as props, so the accountant's view (#237) can pass the same ones.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import type { AcceptSafeResult, MatchError, MatchResult, QuestionError, QuestionResult } from "../../modules/bank/matching-actions";
import { useT } from "../shell/i18n";
import { Button } from "../ui/Button";
import { TextField } from "../ui/Field";

export type ConfirmMatch = (input: { companyId: string; lineId: string; invoiceId: string | null; entryId: string | null }) => Promise<MatchResult>;
export type AcceptSafe = (input: { companyId: string }) => Promise<AcceptSafeResult>;

export const matchErrorKey = (code: MatchError) => `bank.match.error.${code}` as const;

export function LinkButton({ companyId, lineId, invoiceId, entryId, label, primary, confirm }: {
  companyId: string; lineId: string; invoiceId: string | null; entryId: string | null;
  /** "Lidhe me SH-2026-0002", so each button says what it links. */
  label: string; primary: boolean; confirm: ConfirmMatch;
}) {
  const t = useT();
  const router = useRouter();
  const [error, setError] = useState<MatchError | null>(null);
  const [pending, start] = useTransition();
  const click = () => start(async () => {
    const result = await confirm({ companyId, lineId, invoiceId, entryId });
    setError(result.ok ? null : result.code);
    if (result.ok || result.code === "alreadyMatched") router.refresh();
  });
  return (
    <span className="inline-flex flex-col gap-1">
      <Button variant={primary ? "primary" : "soft"} onClick={click} disabled={pending} aria-label={label}>
        {pending ? t("bank.match.linking") : t("bank.match.link")}
      </Button>
      {error && <span role="alert" className="text-sm text-bad">{t(matchErrorKey(error))}</span>}
    </span>
  );
}

type AcceptMessage = { text: string; bad: boolean };

/**
 * Always drawn for who may match, also with nothing safe left: the refresh after the last safe line would
 * otherwise take the result ("U lidhën: 1.") away with the button.
 */
export function AcceptSafeButton({ companyId, count, accept }: { companyId: string; count: number; accept: AcceptSafe }) {
  const t = useT();
  const router = useRouter();
  const [message, setMessage] = useState<AcceptMessage | null>(null);
  const [pending, start] = useTransition();
  const click = () => start(async () => {
    const result = await accept({ companyId });
    setMessage(result.ok
      ? { text: [t("bank.match.accepted", { count: result.accepted }),
          ...(result.skipped ? [t("bank.match.skipped", { count: result.skipped })] : [])].join(" "), bad: false }
      : { text: t(matchErrorKey(result.code)), bad: true });
    router.refresh();
  });
  return <AcceptSafeView {...{ count, message, pending, click }} />;
}

/** The button while there is something safe, the last result under it, and nothing at all without either. */
export function AcceptSafeView({ count, message, pending, click }: {
  count: number; message: AcceptMessage | null; pending: boolean; click: () => void;
}) {
  const t = useT();
  if (!count && !message) return null;
  return (
    <div className="mb-3 flex flex-col items-start gap-1">
      {count > 0 && <Button variant="primary" onClick={click} disabled={pending}>
        {pending ? t("bank.match.linking") : t("bank.match.acceptSafe", { count })}
      </Button>}
      {message && <span role={message.bad ? "alert" : "status"} className={`text-sm ${message.bad ? "text-bad" : "text-ink-2"}`}>{message.text}</span>}
    </div>
  );
}

/** One short text about one bank line: the accountant's question ("ask") or the client's answer ("answer"). */
export function QuestionForm({ companyId, lineId, kind, send }: {
  companyId: string; lineId: string; kind: "ask" | "answer";
  send: (input: { companyId: string; lineId: string; text: string }) => Promise<QuestionResult>;
}) {
  const t = useT();
  const router = useRouter();
  const [error, setError] = useState<QuestionError | null>(null);
  const [pending, start] = useTransition();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = String(new FormData(event.currentTarget).get("text") ?? "").trim();
    if (!text) return setError("invalid");
    start(async () => {
      const result = await send({ companyId, lineId, text });
      setError(result.ok ? null : result.code);
      // "closed": someone matched, asked or answered meanwhile, so the line is drawn again.
      if (result.ok || result.code === "closed") router.refresh();
    });
  }
  return (
    <form onSubmit={submit} noValidate className="mt-2 flex flex-col items-start gap-2">
      <div className="w-full">
        <TextField name="text" required maxLength={500} autoComplete="off" label={t(`bank.question.${kind}.label`)}
          error={error ? t(`bank.question.error.${error}`) : undefined} />
      </div>
      <Button type="submit" disabled={pending}>{pending ? t("bank.question.sending") : t(`bank.question.${kind}.send`)}</Button>
    </form>
  );
}
