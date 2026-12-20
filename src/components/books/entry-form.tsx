"use client";

// Regjistrim i ri (#226, from the form of #146): the accountant's manual journal entry for the open company.
// Live totals, Enter moves to the next field, Ctrl+Enter posts. The form only collects; saveDraft and
// postDraft post it, and the database decides (debit = credit, a sealed month, the accounts).
// Relative imports, so vitest can load this file (it has no "@/" alias).
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { dateMessages } from "../ledger/draft-form";
import { useT } from "../shell/i18n";
import { Button, DateField, MoneyField, SelectField, TextField, checkPostingDate, formatDate, formatMoney, isPostingAllowed, type MoneyFieldLabels, type PostingDateCheck } from "../ui";
import { SaveError, saveError } from "../ledger/save-error";
import type { LedgerErrorCode } from "../../modules/ledger/errors";
import { entryTotals, saveAndPostEntry, toDraft, type EntryActions, type EntryLine } from "./entry-lines";

export type EntryFormAccount = { id: string; label: string };

const START_LINES = 2;
const ZERO = BigInt(0);
const FIELD = "[data-entry-field]";

export function EntryForm({ companyId, accounts, today, openMonths, sealedMonths, actions }: {
  companyId: string;
  accounts: EntryFormAccount[];
  today: string;
  openMonths: string[];
  sealedMonths: string[];
  actions: EntryActions;
}) {
  const t = useT();
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  // Kept after a lost answer, so the retry saves the same draft (KX010 if it did post), never a second entry.
  const draftId = useRef<string | null>(null);
  const [pending, start] = useTransition();
  const [code, setCode] = useState<LedgerErrorCode | null>(null);
  const [description, setDescription] = useState("");
  const next = useRef(START_LINES);
  const [lines, setLines] = useState<EntryLine[]>(() => Array.from({ length: START_LINES }, (_, key) => ({ key, account: "", debit: null, credit: null })));
  const focusNewLine = useRef(false);
  const sealed = sealedMonths.map((month) => ({ month, sealedBy: "" }));
  // The date field's own check: the entry date is its ISO date, and a blocked date (a sealed month) doesn't post.
  const [date, setDate] = useState<PostingDateCheck | null>(() => checkPostingDate(formatDate(today), { today, openMonths, sealedMonths: sealed }));
  const dateBlocked = !date || !isPostingAllowed(date);

  const moneyLabels: MoneyFieldLabels = {
    invalid: t("ledger.money.invalid"),
    question: (amount) => t("ledger.money.question", { amount }),
    yes: t("ledger.money.yes"),
    no: t("ledger.money.no"),
  };
  const { debit, credit, difference } = entryTotals(lines);

  const change = (key: number, patch: Partial<EntryLine>) => setLines((all) => all.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  function addLine() {
    focusNewLine.current = true;
    setLines((all) => [...all, { key: next.current++, account: "", debit: null, credit: null }]);
  }

  // After "Add a line" or Enter on the last field, the cursor goes to the new line's account.
  useEffect(() => {
    if (!focusNewLine.current) return;
    focusNewLine.current = false;
    const fields = form.current?.querySelectorAll<HTMLElement>(FIELD);
    fields?.[fields.length - 3]?.focus();
  }, [lines.length]);

  function onKeyDown(e: React.KeyboardEvent<HTMLFormElement>) {
    if (e.key !== "Enter" || !(e.target instanceof HTMLElement) || !e.target.matches(FIELD)) return;
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) {
      // Let a money field commit what is typed, then post.
      e.target.blur();
      setTimeout(() => form.current?.requestSubmit(), 0);
      return;
    }
    const fields = Array.from(form.current?.querySelectorAll<HTMLElement>(FIELD) ?? []);
    const at = fields.indexOf(e.target);
    if (at === fields.length - 1) addLine();
    else fields[at + 1]?.focus();
  }

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending || dateBlocked) return;
    const entryDate = date && "date" in date ? date.date : "";
    start(async () => {
      const result = await saveAndPostEntry(
        toDraft({ draftId: draftId.current, companyId, entryDate, description, lines }), actions);
      draftId.current = result.draftId;
      if (result.ok) {
        router.push("/journal");
        router.refresh();
        return;
      }
      setCode(await saveError(result.code));
    });
  }

  return (
    <form ref={form} onSubmit={submit} onKeyDown={onKeyDown} className="flex max-w-3xl flex-col gap-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-[12rem_1fr]">
        <DateField
          label={t("ledger.form.date")}
          placeholder={t("ledger.form.datePlaceholder")}
          defaultValue={today}
          today={today}
          openMonths={openMonths}
          sealedMonths={sealed}
          messages={dateMessages(t)}
          onCheck={setDate}
          data-entry-field=""
          autoFocus
        />
        <TextField
          label={t("ledger.form.description")}
          name="description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={500}
          autoComplete="off"
          data-entry-field=""
        />
      </div>

      <ol className="flex flex-col gap-3">
        {lines.map((line, index) => (
          <li key={line.key} className="grid gap-3 rounded-(--r-lg) border border-rule p-3 sm:grid-cols-[1fr_9rem_9rem_auto] sm:items-end">
            <SelectField
              label={`${t("ledger.form.line", { n: index + 1 })}: ${t("ledger.form.account")}`}
              value={line.account}
              onChange={(e) => change(line.key, { account: e.target.value })}
              options={accounts.map((a) => ({ value: a.id, label: a.label }))}
              placeholder={t("ledger.form.accountPick")}
              data-entry-field=""
            />
            <MoneyField label={t("ledger.form.debit")} labels={moneyLabels} value={line.debit} onChange={(debit) => change(line.key, { debit })} data-entry-field="" />
            <MoneyField label={t("ledger.form.credit")} labels={moneyLabels} value={line.credit} onChange={(credit) => change(line.key, { credit })} data-entry-field="" />
            {lines.length > START_LINES && (
              <Button variant="ghost" onClick={() => setLines((all) => all.filter((l) => l.key !== line.key))} aria-label={t("ledger.form.removeLine", { n: index + 1 })}>
                ×
              </Button>
            )}
          </li>
        ))}
      </ol>

      <div>
        <Button onClick={addLine}>{t("ledger.form.addLine")}</Button>
      </div>

      <dl className="grid grid-cols-3 gap-3 rounded-(--r-lg) bg-head p-4 text-sm" aria-live="polite">
        <div>
          <dt className="text-xs text-ink-2">{t("ledger.form.totalDebit")}</dt>
          <dd className="font-medium tabular-nums">{formatMoney(debit)}</dd>
        </div>
        <div>
          <dt className="text-xs text-ink-2">{t("ledger.form.totalCredit")}</dt>
          <dd className="font-medium tabular-nums">{formatMoney(credit)}</dd>
        </div>
        <div>
          <dt className="text-xs text-ink-2">{t("ledger.form.difference")}</dt>
          <dd className={`grid font-medium tabular-nums ${difference === ZERO ? "text-ok" : "text-bad"}`}>
            {formatMoney(difference)}
            <span className="grid">
              <span aria-hidden="true" className="invisible col-start-1 row-start-1">{t("ledger.form.unbalanced")}</span>
              <span className="col-start-1 row-start-1">
                {difference !== ZERO ? t("ledger.form.unbalanced") : debit > ZERO ? t("ledger.form.balanced") : ""}
              </span>
            </span>
          </dd>
        </div>
      </dl>

      {code && <p role="alert" className="rounded-(--r) bg-bad-bg px-3 py-2 text-sm text-bad"><SaveError code={code} /></p>}

      <div className="flex flex-wrap items-center gap-3">
        {/* One click posts once: the button is off while it posts, and a kept draft id makes a retry KX010. */}
        <Button type="submit" variant="primary" disabled={pending} disabledReason={dateBlocked ? t("ledger.form.dateFirst") : undefined}>
          {pending ? t("ledger.form.posting") : t("ledger.form.post")}
        </Button>
        <Link href="/journal" className="text-sm text-ink-2 underline">{t("ledger.form.cancel")}</Link>
      </div>
      <p className="text-xs text-ink-3">{t("ledger.form.keys")}</p>
    </form>
  );
}
