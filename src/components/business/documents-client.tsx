"use client";

// The interactive parts of Dokumentet: the upload, the AI draft cards, and the refresh while
// the AI reads. Texts come from the translation files; the data from the documents module.
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { useT } from "@/components/shell/i18n";
import type { MessageKey } from "@/components/shell/messages";
import { Button, PhotoUpload, formatDate, SNIFF_BYTES, sha256Hex, sniffUploadType } from "@/components/ui";
import { formatMoney } from "@/lib/money";
import { createClient } from "@/lib/supabase/client";
import { approveDraft, confirmUpload, requestUpload } from "@/modules/documents/actions";
import type { ApproveErrorCode, DocumentsErrorCode, DraftCard } from "@/modules/documents";
import { errorMessageKey, type LedgerErrorCode } from "@/modules/ledger";
import { Disclosure } from "./parts";

type T = ReturnType<typeof useT>;
const OWN_CODES: readonly string[] = ["signedOut", "invalid", "notFound", "fileType", "fileSize", "fileEmpty", "duplicate", "failed"] satisfies DocumentsErrorCode[];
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

export function DocumentUpload({ companyId }: { companyId: string }) {
  const t = useT();
  const router = useRouter();
  const [round, setRound] = useState(0);
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<DocumentsErrorCode | null>(null);

  async function send(file: File | null) {
    if (!file) return;
    setState("sending");
    setError(null);
    const fail = (code: DocumentsErrorCode) => {
      setError(code);
      setState("idle");
    };
    try {
      // The type comes from the file's first bytes, not from its name.
      const bytes = new Uint8Array(await file.arrayBuffer());
      const mimeType = sniffUploadType(bytes.subarray(0, SNIFF_BYTES));
      if (!mimeType) return fail("fileType");
      const asked = await requestUpload({ companyId, fileName: file.name, mimeType, sizeBytes: file.size });
      if (!asked.ok) return fail(asked.code);
      // The file goes straight to the bucket: members may upload to {companyId}/{documentId}.
      // The mock has no Storage, so it skips this step.
      const target = asked.data.target;
      if (target) {
        const { error: stored } = await createClient()
          .storage.from(target.bucket)
          .upload(target.path, file, { contentType: mimeType, upsert: false });
        if (stored) return fail("failed");
      }
      // The hash finds the same file sent twice (add_document refuses it).
      const fileSha256 = await sha256Hex(bytes);
      const done = await confirmUpload({ companyId, id: asked.data.documentId, fileName: file.name, fileSha256 });
      if (!done.ok) return fail(done.code);
      setState("sent");
      setRound((r) => r + 1);
      router.refresh();
    } catch {
      // A lost connection, for example. The owner can try again right away.
      fail("failed");
    }
  }

  return (
    <div>
      <PhotoUpload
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
      />
      <p role="status" className="mt-2 text-sm text-ink-2">
        {state === "sending" ? t("business.documents.upload.sending") : state === "sent" ? t("business.documents.upload.sent") : ""}
      </p>
      <ErrorLine code={error} />
    </div>
  );
}

/**
 * One AI draft that waits for an answer. "Po" posts it (admins and accountants only, as
 * post_draft). TODO(#118): "Ndrysho" opens the plain form with the draft's data and saves it
 * with savePlainDraft and the draft's id, once that form is merged (PR #144).
 */
export function DraftCardView({ draft, canPost }: { draft: DraftCard; canPost: boolean }) {
  const t = useT();
  const router = useRouter();
  const [busy, startTransition] = useTransition();
  const [error, setError] = useState<ApproveErrorCode | null>(null);

  const approve = () =>
    startTransition(async () => {
      setError(null);
      try {
        const result = await approveDraft({ companyId: draft.companyId, id: draft.id });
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
      <Disclosure label={t("business.why")}>
        <span className="block">{draft.reason}</span>
        {draft.confidence !== null && <span className="mt-1 block">{t("business.why.score", { value: draft.confidence })}</span>}
        <small className="mt-1 block">{t("business.why.log")}</small>
      </Disclosure>

      {canPost ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="primary" disabled={busy} onClick={approve}>
            {busy ? t("business.documents.draft.busy") : t("business.yes")}
          </Button>
        </div>
      ) : (
        <p className="mt-3 text-sm text-ink-2">{t("business.documents.draft.accountantPosts")}</p>
      )}
      <ErrorLine code={error} />
    </li>
  );
}

/** While the AI reads a document, the page checks again every 2 seconds, for up to 2 minutes. */
export function RefreshWhileReading({ active }: { active: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    let left = 60;
    const timer = setInterval(() => {
      if (--left <= 0) clearInterval(timer);
      router.refresh();
    }, 2000);
    return () => clearInterval(timer);
  }, [active, router]);
  return null;
}
