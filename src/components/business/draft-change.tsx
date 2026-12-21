"use client";

// "Ndrysho" (#214): the owner corrects what the AI read (what it was, the total, the VAT, the date, how it
// was paid) in the words of "Shkruaj me dorë". Saving only changes the draft; "Po" on Dokumentet records it.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useI18n } from "../shell/i18n";
import type { MessageKey } from "../shell/messages";
import { Button, DateField, MoneyField, SelectField, checkPostingDate, formatDate, type PostingDateCheck } from "../ui";
import { errorMessageKey, type ActionResult, type LedgerErrorCode, type PaidBy } from "../../modules/ledger";
import type { DraftToChange } from "../../modules/documents/change";
import { Choices, dateMessages, moneyLabels } from "../ledger/draft-form";
import { checkPlainDraft, defaultVat, vatChoices, type FormData } from "../ledger/plain-draft";

type Change = { draftId: string; entryDate: string; categoryId: string; amount: string; vatCodeId: string | null; paidBy: PaidBy };
export type ChangeDraft = (input: Change) => Promise<ActionResult<{ draftId: string }>>;

/** Another category keeps the rate the AI read on the bill, under the code that category uses; else the category's usual code. */
export function vatFor(categoryId: string, vatCodeId: string | null, data: FormData): string | null {
  if (!data.vatRegistered) return null;
  const category = data.categories.find((c) => c.id === categoryId);
  const all = data.categories.flatMap((c) => vatChoices("in", data.vatCodes, c));
  const rate = all.find((c) => c.id === vatCodeId)?.rate;
  return vatChoices("in", data.vatCodes, category).find((c) => c.rate === rate)?.id ?? defaultVat(category, data.vatCodes);
}

export function DraftChangeForm({ draft, data, changeDraft, backHref }: {
  draft: DraftToChange; data: FormData; changeDraft: ChangeDraft; backHref: string;
}) {
  const { t, lang } = useI18n();
  const router = useRouter();
  const [busy, startTransition] = useTransition();
  const [categoryId, setCategoryId] = useState(data.categories.some((c) => c.id === draft.categoryId) ? draft.categoryId : "");
  const [amount, setAmount] = useState(draft.amount);
  const [vatCodeId, setVatCodeId] = useState(draft.vatCodeId);
  const [date, setDate] = useState<PostingDateCheck | null>(() => checkPostingDate(formatDate(draft.entryDate), data.posting));
  const [paidBy, setPaidBy] = useState(draft.paidBy);
  const [error, setError] = useState<LedgerErrorCode | null>(null);

  const category = data.categories.find((c) => c.id === categoryId);
  const vat = vatChoices("in", data.vatCodes, category);
  const input: Change = {
    draftId: draft.id, categoryId, amount: amount ?? "", vatCodeId, paidBy: paidBy ?? ("" as PaidBy),
    entryDate: date && "date" in date ? date.date : "",
  };
  const check = checkPlainDraft({ ...input, id: draft.id, companyId: data.companyId, description: "", partnerId: null, documentId: null }, data);

  function save() {
    startTransition(async () => {
      setError(null);
      // A lost connection, for example: a message next to the button, not the error page.
      const saved = await changeDraft(input).catch(() => ({ ok: false as const, code: "failed" as const }));
      if (!saved.ok) return setError(saved.code);
      router.push(backHref);
    });
  }

  return (
    <form className="flex max-w-md flex-col gap-6" onSubmit={(e) => { e.preventDefault(); if (check.ok && !busy) save(); }}>
      <p className="text-ink-2">{t("business.documents.change.supplier")}: <b className="text-ink">{draft.supplier}</b></p>
      <SelectField
        label={t("ledger.plain.category.out")}
        placeholder={t("ledger.plain.pick")}
        value={categoryId}
        onChange={(e) => { setCategoryId(e.target.value); setVatCodeId(vatFor(e.target.value, vatCodeId, data)); }}
        options={data.categories.map((c) => ({ value: c.id, label: (lang === "en" && c.labelEn) || c.labelSq }))}
      />
      <MoneyField label={t("ledger.plain.amount.out")} hint={t("ledger.plain.amountHint")} value={amount} onChange={setAmount} labels={moneyLabels(t)} />
      {data.vatRegistered && vat.length > 0 && (
        <Choices legend={t("ledger.plain.vat")} value={vatCodeId} onChange={setVatCodeId}
          options={vat.map((c) => ({ value: c.id, label: t(`ledger.plain.vat.${c.rate}` as MessageKey) }))} />
      )}
      <DateField label={t("ledger.plain.date")} placeholder={t("ledger.date.placeholder")} defaultValue={draft.entryDate}
        today={data.posting.today} openMonths={data.posting.openMonths} sealedMonths={data.posting.sealedMonths}
        messages={dateMessages(t)} onCheck={setDate} />
      <Choices<PaidBy> legend={t("ledger.plain.paidBy")} value={paidBy} onChange={setPaidBy}
        options={[
          { value: "unpaid", label: t("ledger.plain.paidBy.unpaid") },
          { value: "cash", label: t("ledger.plain.paidBy.cash") },
          { value: "bank", label: t("ledger.plain.paidBy.bank") },
        ]} />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" variant="primary" disabled={busy}
          disabledReason={busy || check.ok ? undefined : t(`ledger.plain.blocked.${check.problem}` as MessageKey)}>
          {busy ? t("business.documents.draft.busy") : t("business.documents.change.save")}
        </Button>
        <Link href={backHref} className="inline-flex h-10 items-center rounded-(--r) px-3.5 sm:h-9 text-sm font-medium text-ink-2 hover:bg-hover">
          {t("ledger.plain.back")}
        </Link>
      </div>
      {error && <p role="alert" className="text-sm text-bad">{t(errorMessageKey(error))}</p>}
    </form>
  );
}
