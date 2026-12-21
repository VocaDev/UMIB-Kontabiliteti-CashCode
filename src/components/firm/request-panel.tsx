"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useT } from "../shell/i18n";
import { Button } from "../ui";
import { formatDate } from "../ui/postingDate";
import type { DocumentRequest } from "../../modules/documents/requests";
import { REQUEST_KINDS } from "../../modules/documents/request-input";
import { changeDocumentRequest, type RequestResult } from "../../modules/documents/request-actions";

const field = "h-10 w-full rounded-(--r) border border-input bg-field px-2";
export function RequestPanel({ companyId, companyName, requests }: {
  companyId: string; companyName: string; requests: DocumentRequest[];
}) {
  const t = useT();
  const router = useRouter();
  const [busy, start] = useTransition();
  const [status, setStatus] = useState<RequestResult | null>(null);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element, (event.nativeEvent as SubmitEvent).submitter);
    start(async () => {
      const result = await changeDocumentRequest(companyId, form).catch(() => "failed" as const);
      setStatus(result);
      if (result === "ok") { element.reset(); router.refresh(); }
    });
  }
  return <section className="mt-6 space-y-4">
    <h2 className="text-lg font-semibold">{t("firm.requests.title")} · {companyName}</h2>
    <form onSubmit={submit} className="grid max-w-2xl gap-3 sm:grid-cols-2">
      <input type="hidden" name="operation" value="create" />
      <label>{t("firm.requests.kind")}<select name="kind" className={field}>{REQUEST_KINDS.map((kind) => <option key={kind} value={kind}>{t(`ceo.requests.${kind}`)}</option>)}</select></label>
      <label>{t("firm.requests.month")}<input type="month" name="month" required className={field} /></label>
      <label>{t("firm.requests.due")}<input type="date" name="due" required className={field} /></label>
      <label>{t("firm.requests.note")}<textarea name="note" maxLength={500} className="w-full rounded-(--r) border border-input bg-field p-2" /></label>
      <Button type="submit" variant="primary" disabled={busy}>{t("firm.requests.title")}</Button>
    </form>
    {status && <p role={status === "ok" ? "status" : "alert"}>{t(`firm.requests.${status}`)}</p>}
    {!requests.length && <p>{t("ceo.requests.empty")}</p>}
    <ul className="divide-y divide-rule rounded-(--r-lg) border border-rule">
      {requests.map((request) => <li key={request.id} className="space-y-2 p-3">
        <p className="font-medium">{t(request.draft_id ? "ceo.requests.question" : `ceo.requests.${request.kind}`)}</p>
        {request.note && <p className="wrap-anywhere">{request.note}</p>}
        <p className="text-sm text-ink-2">{request.month && request.month.slice(0, 7)} {request.due_date && " · " + formatDate(request.due_date)}</p>
        {request.last_reminded_at && <p>{t("ceo.requests.reminded", { date: formatDate(request.last_reminded_at.slice(0, 10)) })}</p>}
        {request.answer && <p className="font-medium wrap-anywhere">{t("draft.question.answered")} {request.answer}</p>}
        {request.status === "fulfilled" ? <p>{t("ceo.requests.done")}</p> :
          <form onSubmit={submit} className="flex gap-2">
            <input type="hidden" name="request" value={request.id} />
            <Button type="submit" disabled={busy} name="operation" value="remind">{t("firm.requests.remind")}</Button>
            <Button type="submit" disabled={busy} name="operation" value="cancel">{t("firm.requests.cancel")}</Button>
          </form>}
      </li>)}
    </ul>
  </section>;
}
