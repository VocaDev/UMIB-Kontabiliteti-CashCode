"use client";

// The buttons of bank matching (#179): "Lidhe" on each suggestion and "Prano të sigurtat" for the safe
// ones. The server actions come in as props, so the accountant's view (#237) can pass the same ones.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { AcceptSafeResult, MatchError, MatchResult } from "../../modules/bank/matching-actions";
import { useT } from "../shell/i18n";
import { Button } from "../ui/Button";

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

export function AcceptSafeButton({ companyId, count, accept }: { companyId: string; count: number; accept: AcceptSafe }) {
  const t = useT();
  const router = useRouter();
  const [message, setMessage] = useState<{ text: string; bad: boolean } | null>(null);
  const [pending, start] = useTransition();
  const click = () => start(async () => {
    const result = await accept({ companyId });
    setMessage(result.ok
      ? { text: [t("bank.match.accepted", { count: result.accepted }),
          ...(result.skipped ? [t("bank.match.skipped", { count: result.skipped })] : [])].join(" "), bad: false }
      : { text: t(matchErrorKey(result.code)), bad: true });
    router.refresh();
  });
  return (
    <span className="inline-flex flex-col gap-1">
      <Button variant="primary" onClick={click} disabled={pending}>
        {pending ? t("bank.match.linking") : t("bank.match.acceptSafe", { count })}
      </Button>
      {message && <span role={message.bad ? "alert" : "status"} className={`text-sm ${message.bad ? "text-bad" : "text-ink-2"}`}>{message.text}</span>}
    </span>
  );
}
