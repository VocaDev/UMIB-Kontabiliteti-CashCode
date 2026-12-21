"use client";

// A document the AI couldn't read (#389): why, in one sentence, with "Provo përsëri" and, for who may post,
// "Shkruaje vetë", the expense form with the document attached. Used on Dokumentet, the accountant's inbox and
// the CEO's lists. Relative imports, so vitest can load this file (it has no "@/" alias).
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { retryDocument } from "../../modules/documents/actions";
import { failureKey } from "../../modules/documents/failure";
import type { DocumentsErrorCode } from "../../modules/documents/types";
import { useT } from "../shell/i18n";
import { useOpenClient } from "../shell/open-client";
import { Button } from "../ui";
import { LinkButton } from "./parts";

const formHref = (id: string) => `/expenses/new?document=${id}`;

/**
 * `write`: "here" when the document is of the open company, "client" on the accountant's inbox, which lists every
 * client's documents, so the form opens for that client. Without it (the CEO) the accountant types it.
 */
export function FailedDocument({ companyId, id, code, write }: { companyId: string; id: string; code: string; write?: "here" | "client" }) {
  const t = useT();
  const router = useRouter();
  const [busy, start] = useTransition();
  const [error, setError] = useState<DocumentsErrorCode | null>(null);
  const retry = () => start(async () => {
    const result = await retryDocument({ companyId, id }).catch(() => ({ ok: false as const, code: "failed" as const }));
    setError(result.ok ? null : result.code);
    if (result.ok || result.code === "notFailed") router.refresh();
  });
  return (
    <div className="mt-1">
      <p className="text-sm">{t(failureKey(code))}{!write && <> {t("business.documents.failed.accountant")}</>}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button disabled={busy} onClick={retry}>{t(busy ? "business.documents.failed.retrying" : "business.documents.failed.retry")}</Button>
        {write === "here" && <LinkButton href={formHref(id)}>{t("business.documents.failed.write")}</LinkButton>}
        {write === "client" && <WriteForClient companyId={companyId} id={id} />}
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-bad">{t(`business.documents.error.${error}`)}</p>}
    </div>
  );
}

function WriteForClient({ companyId, id }: { companyId: string; id: string }) {
  const t = useT();
  const openClient = useOpenClient();
  return <Button onClick={() => openClient(companyId, formHref(id))}>{t("business.documents.failed.write")}</Button>;
}
