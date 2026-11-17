"use client";

// The interactive parts of Dokumentet: the upload, the AI draft cards, and the refresh while
// the AI reads. Texts come from the translation files; the data from the documents module.
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { useT } from "@/components/shell/i18n";
import type { MessageKey } from "@/components/shell/messages";
import {
  Button,
  DateField,
  MoneyField,
  PhotoUpload,
  checkPostingDate,
  formatDate,
  isPostingAllowed,
  SNIFF_BYTES,
  sniffUploadType,
  type DateFieldMessages,
  type PostingDateCheck,
} from "@/components/ui";
import { formatMoney } from "@/lib/money";
import { createClient } from "@/lib/supabase/client";
import { approveDraft, changeDraft, confirmUpload, requestUpload } from "@/modules/documents/actions";
import type { DocumentsErrorCode, DraftCard, PostingContext } from "@/modules/documents";
import { Disclosure } from "./parts";

type T = ReturnType<typeof useT>;
const errorText = (t: T, code: DocumentsErrorCode) => t(`business.documents.error.${code}` as MessageKey);

function ErrorLine({ code }: { code: DocumentsErrorCode | null }) {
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
      const mimeType = sniffUploadType(new Uint8Array(await file.slice(0, SNIFF_BYTES).arrayBuffer()));
      if (!mimeType) return fail("fileType");
      const details = { companyId, fileName: file.name, mimeType, sizeBytes: file.size };
      const asked = await requestUpload(details);
      if (!asked.ok) return fail(asked.code);
      // The file goes straight to Storage. The mock has no Storage, so it skips this step.
      const target = asked.data.target;
      if (target) {
        const { error: stored } = await createClient()
          .storage.from("documents")
          .uploadToSignedUrl(target.path, target.token, file, { contentType: mimeType });
        if (stored) return fail("failed");
      }
      const done = await confirmUpload({ ...details, id: asked.data.documentId });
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

function dateMessages(t: T): DateFieldMessages {
  const month = (ym: string) => t(`month.${Number(ym.slice(5, 7))}` as MessageKey);
  return {
    previous: (c) => t("field.date.previous", { month: month(c.month) }),
    future: (c) => t("field.date.future", { month: month(c.month) }),
    sealed: (c) => t("field.date.sealed", { month: month(c.month) }),
    wrongYear: (c) => t("field.date.wrongYear", { date: formatDate(c.suggestion) }),
    outOfRange: () => t("field.date.outOfRange"),
    invalid: t("field.date.invalid"),
    useDate: (date) => t("field.date.use", { date }),
  };
}

export function DraftCardView({ draft, posting }: { draft: DraftCard; posting: PostingContext }) {
  const t = useT();
  const router = useRouter();
  const [busy, startTransition] = useTransition();
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<DocumentsErrorCode | null>(null);
  const savedCheck = () => checkPostingDate(formatDate(draft.entryDate), posting);
  const [amount, setAmount] = useState<string | null>(draft.amount);
  const [check, setCheck] = useState<PostingDateCheck | null>(savedCheck);

  const run = (action: () => Promise<{ ok: boolean; code?: DocumentsErrorCode }>, after?: () => void) =>
    startTransition(async () => {
      setError(null);
      try {
        const result = await action();
        if (!result.ok) return setError(result.code ?? "failed");
      } catch {
        // A lost connection, for example: a message next to the button, not the error page.
        return setError("failed");
      }
      after?.();
      router.refresh();
    });

  function cancel() {
    setEditing(false);
    setError(null);
    setAmount(draft.amount);
    setCheck(savedCheck());
  }

  const target = { companyId: draft.companyId, id: draft.id };
  const canSave = amount !== null && check !== null && isPostingAllowed(check);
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

      {editing ? (
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <MoneyField
            label={t("business.documents.draft.amount")}
            value={amount}
            onChange={setAmount}
            labels={{
              invalid: t("field.money.invalid"),
              question: (a) => t("field.money.question", { amount: a }),
              yes: t("business.yes"),
              no: t("field.no"),
            }}
          />
          <DateField
            label={t("business.documents.draft.date")}
            placeholder={t("field.date.placeholder")}
            defaultValue={draft.entryDate}
            today={posting.today}
            openMonths={posting.openMonths}
            sealedMonths={posting.sealedMonths}
            messages={dateMessages(t)}
            onCheck={setCheck}
          />
          <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
            <Button
              variant="primary"
              disabledReason={canSave ? undefined : t("business.documents.draft.saveBlocked")}
              disabled={busy}
              onClick={() =>
                check && "date" in check && amount && run(() => changeDraft({ ...target, amount, entryDate: check.date }), () => setEditing(false))
              }
            >
              {busy ? t("business.documents.draft.busy") : t("business.documents.draft.save")}
            </Button>
            <Button variant="ghost" disabled={busy} onClick={cancel}>
              {t("business.documents.draft.cancel")}
            </Button>
          </div>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="primary" disabled={busy} onClick={() => run(() => approveDraft(target))}>
            {busy ? t("business.documents.draft.busy") : t("business.yes")}
          </Button>
          <Button disabled={busy} onClick={() => setEditing(true)}>
            {t("business.change")}
          </Button>
        </div>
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
