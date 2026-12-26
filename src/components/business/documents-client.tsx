"use client";

// The interactive parts of Dokumentet and Përmbledhja: the upload, the AI draft cards, and the
// refresh while the AI reads. Texts come from the translation files; the data from the documents module.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { useI18n, useT } from "@/components/shell/i18n";
import type { MessageKey } from "@/components/shell/messages";
import {
  Button, PhotoUpload, buttonClass, formatDate, SNIFF_BYTES, checkUploadFile, sha256Hex, sniffUploadType, type UploadProblem,
} from "@/components/ui";
import { formatMoney, toCents } from "@/lib/money";
import { createClient } from "@/lib/supabase/client";
import { approveDraft, confirmUpload, fulfilDocumentRequest, rejectDraftReply, requestUpload } from "@/modules/documents/actions";
import type { ApproveErrorCode, DocumentsErrorCode, DraftCard } from "@/modules/documents";
import { errorMessageKey, type LedgerErrorCode } from "@/modules/ledger";
import { AnswerForm } from "./answer-form";
import { ConfirmButton } from "./confirm-button";
import { announce } from "./draft-notice";
import { historyText, questionText, reasonText, warningText } from "./draft-text";
import { Disclosure } from "./parts";

type T = ReturnType<typeof useT>;
export const REFRESH_EVERY_MS = 3000;
export const REFRESH_FOR_MS = 120_000;
const PROBLEM_KEY: Record<UploadProblem, MessageKey> = {
  type: "business.documents.error.fileType",
  size: "business.documents.error.fileSize",
  empty: "business.documents.error.fileEmpty",
};
const OWN_CODES: readonly string[] = ["signedOut", "invalid", "notFound", "fileType", "fileSize", "fileEmpty", "duplicate", "tooMany", "notFailed", "failed"] satisfies DocumentsErrorCode[];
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

/**
 * The upload of one file, shared by Dokumentet and "Fotografo faturën" on Përmbledhja: the file
 * goes straight to Storage, then add_document writes the row and the read_document job.
 */
function useDocumentUpload(companyId: string, requestId?: string) {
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
      // The document's id: the new one, or a failed one with the same file, which is read again (#389).
      if (requestId) setUploadedId(done.data.documentId);
      await attach(done.data.documentId);
    } catch {
      // A lost connection, for example. The owner can try again right away.
      fail("failed");
    }
  }

  return { round, state, error, uploadedId, send };
}

export function DocumentUpload({ companyId, requestId }: { companyId: string; requestId?: string }) {
  const t = useT();
  const { round, state, error, uploadedId, send } = useDocumentUpload(companyId, requestId);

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
 * "Fotografo faturën" on Përmbledhja (#218, F5): one button that opens the camera on a phone
 * and sends the photo the same way as Dokumentet. The card shows up in the list once the AI has read it.
 */
export function PhotoButton({ companyId, primary }: { companyId: string; primary: boolean }) {
  const t = useT();
  const picker = useRef<HTMLInputElement>(null);
  const { round, state, error, send } = useDocumentUpload(companyId);
  const [problem, setProblem] = useState<UploadProblem | null>(null);

  function take(file: File | undefined) {
    if (!file) return;
    // The same checks as the drop zone on Dokumentet, before anything is sent.
    const found = checkUploadFile(file);
    setProblem(found);
    if (!found) void send(file);
  }

  return (
    <div className="flex flex-col items-end">
      <Button variant={primary ? "primary" : "soft"} disabled={state === "sending"} onClick={() => picker.current?.click()}>
        {state === "sending" ? t("business.documents.upload.sending") : t("business.photo")}
      </Button>
      {/* On a phone this opens the back camera; a computer opens its file picker. PDFs go through Dokumentet. */}
      <input key={round} ref={picker} type="file" accept="image/*" capture="environment" hidden onChange={(e) => take(e.target.files?.[0])} />
      <p role="status" className="mt-1 text-sm text-ink-2">{state === "sent" ? t("business.documents.upload.sent") : ""}</p>
      {problem ? <p role="alert" className="mt-1 text-sm text-bad">{t(PROBLEM_KEY[problem])}</p> : <ErrorLine code={error === "alreadyDone" ? null : error} />}
    </div>
  );
}

/**
 * While a document is being read, the page asks the server again every few seconds, so the
 * AI's card shows up by itself. It stops when nothing is reading, or after two minutes.
 */
export function RefreshWhileReading({ reading }: { reading: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!reading) return;
    const started = Date.now();
    const timer = setInterval(() => {
      if (Date.now() - started > REFRESH_FOR_MS) return clearInterval(timer);
      router.refresh();
    }, REFRESH_EVERY_MS);
    return () => clearInterval(timer);
  }, [reading, router]);
  return null;
}

/** "Pse?" and the lines stand beside the facts of a draft; the one that opens takes the whole line. */
export const DETAILS = "flex flex-wrap items-baseline gap-x-4 gap-y-0.5 text-[13px] text-ink-2 [&>details]:mt-0 [&>details]:text-[13px] [&>details[open]]:basis-full";

/** A draft's text and its buttons: side by side while both fit, otherwise the buttons go below, so a long reason never squeezes the text (#424). */
export const DRAFT_ROW = "flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 [&>:first-child]:min-w-0 [&>:first-child]:flex-[1_1_18rem]";

type DraftLine = DraftCard["lines"][number];
const accountName = (line: DraftLine, lang: string) =>
  `${line.accountCode} ${lang === "en" ? (line.accountNameEn ?? line.accountNameSq) : line.accountNameSq}`;
/** "in_18" is the database's name of a VAT code; a person reads "18%". */
const vatName = (code: string | null) => code?.replace(/^.*_(\d+)$/, "$1%") ?? "";

/**
 * One AI draft that waits for an answer. "Po" posts it (admin, accountant and owner, as
 * post_draft). A draft without lines has nothing to post, so "Po" is disabled with the reason.
 * "Jo" asks once and then rejects it, for every member. After "Po" the page's DraftNotice says what was posted.
 * The questions to the owner about it and their answers show on it (#389); with `answerable`, who is asked answers here.
 * The warnings come first, never as a block. "Ndrysho" leads straight to the form that corrects it; the lines that would be recorded, with
 * debit and credit, open on their own (#330). `primary` fills "Po": only one filled button per page (#218).
 * `firm` is Për miratim: it lists every client's drafts, so the form opens under the draft and not in the open company.
 * There a changed draft also has its own text: who changed it isn't saved, so it doesn't say "you".
 * A Z report has no lines: the same link leads to its totals, to check and book (#330).
 * The line under the title ends with the account the amount goes to, so "Po" says what it approves.
 */
export function DraftCardView({ draft, canPost, primary = false, firm = false, answerable = false, children }: {
  draft: DraftCard; canPost: boolean; primary?: boolean; firm?: boolean; answerable?: boolean;
  /** More actions next to Po and Jo, e.g. "Hap" on Për miratim (#181). */
  children?: ReactNode;
}) {
  const { t, lang } = useI18n();
  const router = useRouter();
  const [busy, startTransition] = useTransition();
  const [error, setError] = useState<ApproveErrorCode | null>(null);

  const answer = (action: typeof approveDraft, done = "") =>
    startTransition(async () => {
      setError(null);
      announce("");
      try {
        const result = await action({ companyId: draft.companyId, id: draft.id });
        if (!result.ok) return setError(result.code);
      } catch {
        // A lost connection, for example: a message next to the button, not the error page.
        return setError("failed");
      }
      announce(done);
      router.refresh();
    });
  const facts = { partner: draft.partnerName, amount: formatMoney(draft.amount), date: formatDate(draft.entryDate) };

  const change = (
    <Link href={firm ? `/approve/${draft.id}/change` : `/business-documents/${draft.id}`} className={buttonClass("soft")}>
      {t(draft.zReport ? "business.documents.zReport.book" : draft.hasLines ? "business.change" : "business.documents.change.fill")}
    </Link>
  );
  // The largest debit line: where the money goes, such as 6600 Materiale zyre.
  const goesTo = draft.lines.reduce<DraftCard["lines"][number] | null>((top, line) =>
    toCents(line.debit) > (top ? toCents(top.debit) : BigInt(0)) ? line : top, null);
  // The AI writes in Albanian and names the category; in English the account has a name to say instead.
  const goesToName = lang === "en" ? goesTo?.accountNameEn ?? null : null;
  const title = draft.changed ? t(firm ? "approve.changed" : "business.documents.draft.changed")
    : draft.question ? questionText(t, draft.question, goesToName) : draft.partnerName;

  // With no question to ask, the facts themselves are the title, so the supplier isn't written twice.
  const factsAsTitle = title === draft.partnerName;
  const factsText = t("business.documents.draft.meta", facts);

  return (
    <li className={`${DRAFT_ROW} py-2.5`}>
      <div>
      <p className="font-medium wrap-anywhere">{factsAsTitle ? factsText : title}</p>
      <div className={DETAILS}>
      <p className="wrap-anywhere empty:hidden">
        {!factsAsTitle && factsText}
        {goesTo && <span className="text-ink-3">{!factsAsTitle && " · "}{accountName(goesTo, lang)}</span>}
      </p>
      <Disclosure label={t("business.why")}>
        {reasonText(t, draft.reason, goesToName).map((sentence) => <span key={sentence} className="block">{sentence}</span>)}
        {draft.confidence !== null && <span className="mt-1 block">{t("business.why.score", { value: draft.confidence })}</span>}
        <span className="mt-1 block">
          {t("business.why.history")}: {historyText(t, lang, draft.lastEntries)}
        </span>
        <small className="mt-1 block">{t("business.why.log")}</small>
      </Disclosure>
      {draft.hasLines && (
        <Disclosure label={t("business.documents.lines.title")}>
          <table className="w-full max-w-2xl text-left">
            <caption className="sr-only">{t("business.documents.lines.title")}</caption>
            <thead>
              <tr className="text-[13px] text-ink-3">
                <th scope="col" className="font-medium">{t("business.documents.lines.account")}</th>
                <th scope="col" className="pl-3 text-right font-medium">{t("business.documents.lines.debit")}</th>
                <th scope="col" className="pl-3 text-right font-medium">{t("business.documents.lines.credit")}</th>
                <th scope="col" className="pl-3 font-medium">{t("business.documents.lines.vat")}</th>
              </tr>
            </thead>
            <tbody>
              {draft.lines.map((l, i) => (
                <tr key={i} className="border-t border-rule-2 align-top">
                  <td className="py-1 wrap-anywhere">{accountName(l, lang)}</td>
                  <td className="py-1 pl-3 text-right tabular-nums">{formatMoney(l.debit)}</td>
                  <td className="py-1 pl-3 text-right tabular-nums">{formatMoney(l.credit)}</td>
                  <td className="py-1 pl-3">{vatName(l.vatCode)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!(canPost && draft.canChange) && <p className="mt-2"><small>{t("business.documents.lines.note")}</small></p>}
        </Disclosure>
      )}
      </div>
      {draft.warnings.length > 0 && (
        <ul aria-label={t("business.documents.warnings")} className="mt-1 space-y-0.5 text-sm text-warn">
          {draft.warnings.map((w) => (
            <li key={w.code}>{warningText(t, w)}</li>
          ))}
        </ul>
      )}
      {draft.asked?.map((q, i) => (
        <div key={i} className="mt-1 text-sm wrap-anywhere">
          <p>{t("draft.question.asked")} {q.question}</p>
          {q.answer && <p className="font-medium">{t("draft.question.answered")} {q.answer}</p>}
          {q.documentId && <p className="font-medium">{t("draft.question.answered")} <a href={`/api/documents/${q.documentId}`} target="_blank" rel="noopener"
            className="text-link underline">{t("draft.question.document")}</a></p>}
          {q.waiting && (answerable ? <AnswerForm kind="draft" id={draft.id} /> : <p className="text-ink-2">{t("draft.question.waiting")}</p>)}
        </div>
      ))}
      {!canPost && <p className="mt-1 text-sm text-ink-2">{t("business.documents.draft.accountantPosts")}</p>}
      <ErrorLine code={error} />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {canPost && (
          <Button variant={primary ? "primary" : "soft"} disabled={busy} disabledReason={draft.hasLines ? undefined : t(draft.zReport ? "business.documents.zReport.check" : "business.documents.draft.noLines")} onClick={() => answer(approveDraft, t("business.documents.draft.posted", facts))}>
            {busy ? t("business.documents.draft.busy") : t("business.yes")}
          </Button>
        )}
        <ConfirmButton label={t("business.no")} question={t("business.documents.draft.rejectAsk")} confirm={t("business.documents.draft.reject")}
          cancel={t("business.documents.draft.rejectCancel")} busy={busy} onConfirm={() => answer(rejectDraftReply)} />
        {canPost && (draft.canChange || draft.zReport) && change}
        {children}
      </div>
    </li>
  );
}
