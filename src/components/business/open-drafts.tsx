"use client";

// The open drafts of a month on Muaji and Periudhat (#388): date, text, amount and "Hiqe". "Rregullo" of the close
// checklist leads here. Relative imports, so vitest can load this file (it has no "@/" alias).
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { rejectDraft, type LedgerErrorCode } from "../../modules/ledger";
import { removeDraftInvoice } from "../../modules/invoices/draft-actions";
import type { OpenDraft } from "../../modules/periods/open-drafts";
import { SaveError, saveError } from "../ledger/save-error";
import { useT } from "../shell/i18n";
import { formatDate, formatMoney } from "../ui";
import { ConfirmButton } from "./confirm-button";
import { OPEN_DRAFTS_ID } from "./open-drafts-id";
import { Section } from "./parts";

/** `answerHref`: where the AI's drafts are answered, Dokumentet or Për miratim. `canRemoveInvoice`: the admin and the accountant. */
export function OpenDrafts({ drafts, answerHref, canRemoveInvoice }: { drafts: OpenDraft[]; answerHref: string; canRemoveInvoice: boolean }) {
  const t = useT();
  if (!drafts.length) return null;
  return (
    <div id={OPEN_DRAFTS_ID} className="scroll-mt-20">
      <Section title={t("period.drafts.title")} count={drafts.length}>
        <p className="mb-2 text-sm text-ink-2">{t("period.drafts.help")}</p>
        <ul className="divide-y divide-rule rounded-(--r-lg) border border-rule-2">
          {drafts.map((draft) => <DraftRow key={draft.id} draft={draft} answerHref={answerHref}
            canRemove={canRemoveInvoice || draft.kind === "ai" || draft.kind === "entry"} />)}
        </ul>
      </Section>
    </div>
  );
}

function DraftRow({ draft, answerHref, canRemove }: { draft: OpenDraft; answerHref: string; canRemove: boolean }) {
  const t = useT();
  const router = useRouter();
  const [busy, start] = useTransition();
  const [error, setError] = useState<LedgerErrorCode | null>(null);
  const remove = () => start(async () => {
    const action = draft.kind === "ai" || draft.kind === "entry" ? rejectDraft : removeDraftInvoice;
    const result = await action({ draftId: draft.id }).catch(() => ({ ok: false as const, code: "failed" as const }));
    setError(result.ok ? null : await saveError(result.code));
    router.refresh();
  });
  return (
    <li className="flex min-h-12 flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2">
      <div className="min-w-0 flex-1 basis-56">
        <p className="font-medium wrap-anywhere">{draft.text}</p>
        <p className="text-sm text-ink-2">
          {formatDate(draft.date)} · {t(`period.drafts.kind.${draft.kind}`)}
          {draft.amount !== null && <> · <span className="tabular-nums whitespace-nowrap">{formatMoney(draft.amount)} €</span></>}
        </p>
        {error && <p role="alert" className="mt-1 text-sm text-bad"><SaveError code={error} /></p>}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {draft.kind === "ai" && <Link href={answerHref} className="text-sm font-medium text-link underline">{t("period.drafts.answer")}</Link>}
        {canRemove && <ConfirmButton label={t("period.drafts.remove")} ariaLabel={t("period.drafts.removeNamed", { text: draft.text })}
          question={t("period.drafts.ask")} confirm={t("period.drafts.confirm")} cancel={t("period.drafts.cancel")} busy={busy} onConfirm={remove} />}
      </div>
    </li>
  );
}
