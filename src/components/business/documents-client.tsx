"use client";

// The interactive parts of Dokumentet: the upload, the AI draft cards, and the refresh while
// the AI reads. Texts come from the translation files; the data from the documents module.
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useI18n, useT } from "@/components/shell/i18n";
import type { MessageKey } from "@/components/shell/messages";
import { Button, PhotoUpload, formatDate, SNIFF_BYTES, sha256Hex, sniffUploadType } from "@/components/ui";
import { formatMoney } from "@/lib/money";
import { createClient } from "@/lib/supabase/client";
import { approveDraft, confirmUpload, fulfilDocumentRequest, rejectDraftReply, requestUpload } from "@/modules/documents/actions";
import type { ApproveErrorCode, DocumentsErrorCode, DraftCard } from "@/modules/documents";
import { errorMessageKey, type LedgerErrorCode } from "@/modules/ledger";
import { historyText, warningText } from "./draft-text";
import { Disclosure } from "./parts";

type T = ReturnType<typeof useT>;
const OWN_CODES: readonly string[] = ["signedOut", "invalid", "notFound", "fileType", "fileSize", "fileEmpty", "duplicate", "tooMany", "failed"] satisfies DocumentsErrorCode[];
/** The module's own codes have their texts here; the ledger's (KX…, from "Po") have theirs under ledger.error. */
const errorText = (t: T, code: ApproveErrorCode) =>
  OWN_CODES.includes(code) ? t(`business.documents.error.${code}` as MessageKey) : t(errorMessageKey(code as LedgerErrorCode));

function ErrorLine({ code }: { code: ApproveErrorCode | null }) {
  const t = useT();
  if (!code) return null;
  return (
    <p role="alert" className="mt-2 text-sm text-bad">
      {errorText(t, code)}
    </p>
  );
}

export function DocumentUpload({ companyId, requestId }: { companyId: string; requestId?: string }) {
  const t = useT();
  const router = useRouter();
  const [round, setRound] = useState(0);
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<DocumentsErrorCode | "alreadyDone" | null>(null);
  const [uploadedId, setUploadedId] = useState<string | null>(null);

  async function attach(documentId: string) {
    if (requestId) {
      const result = await fulfilDocumentRequest({ requestId, documentId });
      if (!result.ok) {
        setError(result.code);
        setState("idle");
        return;
      }
    }
    setState("sent");
    setRound((r) => r + 1);
    router.refresh();
  }

  async function send(file: File | null) {
    if (!file && !uploadedId) return;
    setState("sending");
    setError(null);
    const fail = (code: DocumentsErrorCode) => {
      setError(code);
      setState("idle");
    };
    try {
      if (uploadedId) return await attach(uploadedId);
      if (!file) return;
      // The type comes from the file's first bytes, not from its name.
      const bytes = new Uint8Array(await file.arrayBuffer());
      const mimeType = sniffUploadType(bytes.subarray(0, SNIFF_BYTES));
      if (!mimeType) return fail("fileType");
      const asked = await requestUpload({ companyId, fileName: file.name, mimeType, sizeBytes: file.size });
      if (!asked.ok) return fail(asked.code);
      // The file goes straight to the bucket: members may upload to {companyId}/{documentId}.
      const target = asked.data.target;
      const { error: stored } = await createClient()
        .storage.from(target.bucket)
        .upload(target.path, file, { contentType: mimeType, upsert: false });
      if (stored) return fail("failed");
      // The hash finds the same file sent twice (add_document refuses it).
      const fileSha256 = await sha256Hex(bytes);
      const done = await confirmUpload({ companyId, id: asked.data.documentId, fileName: file.name, fileSha256 });
      if (!done.ok) return fail(done.code);
      if (requestId) setUploadedId(asked.data.documentId);
      await attach(asked.data.documentId);
    } catch {
      // A lost connection, for example. The owner can try again right away.
      fail("failed");
    }
  }

  return (
    <div>
      {!uploadedId && <PhotoUpload
        key={round}
        disabled={state === "sending"}
        onFile={send}
        labels={{
          title: t("business.documents.drop"),
          hint: t("business.documents.rules"),
          takePhoto: t("business.documents.takePhoto"),
          chooseFile: t("business.documents.chooseFile"),
          dropHere: t("business.documents.upload.dropHere"),
          remove: t("business.documents.upload.remove"),
          errors: {
            type: t("business.documents.error.fileType"),
            size: t("business.documents.error.fileSize"),
            empty: t("business.documents.error.fileEmpty"),
          },
        }}
      />}
      {uploadedId && error === "failed" && <Button onClick={() => send(null)}>{t("ceo.requests.retry")}</Button>}
      <p role="status" className="mt-2 text-sm text-ink-2">
        {state === "sending" ? t("business.documents.upload.sending") : state === "sent"
          ? t(requestId ? "ceo.requests.done" : "business.documents.upload.sent") : ""}
      </p>
      {error === "alreadyDone" ? <p role="alert" className="mt-2 text-sm text-ink-2">{t("ceo.requests.alreadyDone")}</p>
        : <ErrorLine code={error} />}
    </div>
  );
}

/**
 * One AI draft that waits for an answer. "Po" posts it (admins and accountants only, as
 * post_draft). A draft without lines has nothing to post, so "Po" is disabled with the reason.
 * "Jo" rejects it, for every member. The warnings come first, never as a block; "Ndrysho" shows
 * the lines that would be recorded.
 */
export function DraftCardView({ draft, canPost }: { draft: DraftCard; canPost: boolean }) {
  const { t, lang } = useI18n();
  const router = useRouter();
  const [busy, startTransition] = useTransition();
  const [error, setError] = useState<ApproveErrorCode | null>(null);

  const answer = (action: typeof approveDraft) =>
    startTransition(async () => {
      setError(null);
      try {
        const result = await action({ companyId: draft.companyId, id: draft.id });
        if (!result.ok) return setError(result.code);
      } catch {
        // A lost connection, for example: a message next to the button, not the error page.
        return setError("failed");
      }
      router.refresh();
    });

  const title = draft.changed ? t("business.documents.draft.changed") : (draft.question ?? draft.partnerName);

  return (
    <li className="p-4">
      <p className="font-medium">{title}</p>
      <p className="text-sm text-ink-2">
        {t("business.documents.draft.meta", {
          partner: draft.partnerName,
          amount: formatMoney(draft.amount),
          date: formatDate(draft.entryDate),
        })}
      </p>
      {draft.warnings.length > 0 && (
        <ul aria-label={t("business.documents.warnings")} className="mt-2 space-y-1 text-sm text-warn">
          {draft.warnings.map((w) => (
            <li key={w.code}>{warningText(t, w)}</li>
          ))}
        </ul>
      )}
      <Disclosure label={t("business.why")}>
        <span className="block">{draft.reason}</span>
        {draft.confidence !== null && <span className="mt-1 block">{t("business.why.score", { value: draft.confidence })}</span>}
        <span className="mt-1 block">
          {t("business.why.history")}: {historyText(t, lang, draft.lastEntries)}
        </span>
        <small className="mt-1 block">{t("business.why.log")}</small>
      </Disclosure>
      {draft.hasLines && (
        <Disclosure label={t("business.change")}>
          <table className="w-full text-left">
            <caption className="mb-1 text-left font-medium">{t("business.documents.lines.title")}</caption>
            <thead>
              <tr>
                <th scope="col">{t("business.documents.lines.account")}</th>
                <th scope="col" className="text-right">{t("business.documents.lines.debit")}</th>
                <th scope="col" className="text-right">{t("business.documents.lines.credit")}</th>
                <th scope="col">{t("business.documents.lines.vat")}</th>
              </tr>
            </thead>
            <tbody>
              {draft.lines.map((l, i) => (
                <tr key={i}>
                  <td>{`${l.accountCode} ${lang === "en" ? (l.accountNameEn ?? l.accountNameSq) : l.accountNameSq}`}</td>
                  <td className="text-right tabular-nums">{formatMoney(l.debit)}</td>
                  <td className="text-right tabular-nums">{formatMoney(l.credit)}</td>
                  <td>{l.vatCode ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <small className="mt-2 block">{t("business.documents.lines.note")}</small>
        </Disclosure>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {canPost && (
          <Button variant="primary" disabled={busy} disabledReason={draft.hasLines ? undefined : t("business.documents.draft.noLines")} onClick={() => answer(approveDraft)}>
            {busy ? t("business.documents.draft.busy") : t("business.yes")}
          </Button>
        )}
        <Button disabled={busy} onClick={() => answer(rejectDraftReply)}>
          {t("business.no")}
        </Button>
      </div>
      {!canPost && <p className="mt-2 text-sm text-ink-2">{t("business.documents.draft.accountantPosts")}</p>}
      <ErrorLine code={error} />
    </li>
  );
}
