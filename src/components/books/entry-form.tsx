"use client";

// Regjistrim i ri: the accountant's manual journal entry. Live totals, Enter moves to the next
// field, Ctrl+Enter posts. The form only collects; the database decides (post_entry, KX001 to KX013).
import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import { useT } from "@/components/shell/i18n";
import type { MessageKey } from "@/components/shell/messages";
import { Button, DateField, MoneyField, SelectField, TextField, formatMoney, sumCents, type DateFieldMessages, type MoneyFieldLabels } from "@/components/ui";
import { postEntry, type PostState } from "@/modules/ledger/entry-actions";
import { errorMessageKey } from "@/modules/ledger/errors";

export type EntryFormAccount = { id: string; label: string };
type Line = { key: number; account: string; debit: string | null; credit: string | null };

const START_LINES = 2;
const ZERO = BigInt(0);
const FIELD = "[data-entry-field]";

export function EntryForm({
  companyId,
  sourceId,
  accounts,
  today,
  openMonths,
  sealedMonths,
}: {
  companyId: string;
  /** One id for this form, made on the server: posting twice with it is KX010, not two entries. */
  sourceId: string;
  accounts: EntryFormAccount[];
  today: string;
  openMonths: string[];
  sealedMonths: string[];
}) {
  const t = useT();
  const form = useRef<HTMLFormElement>(null);
  const [state, post, pending] = useActionState<PostState, FormData>(postEntry, {});
  const [description, setDescription] = useState("");
  const next = useRef(START_LINES);
  const [lines, setLines] = useState<Line[]>(() => Array.from({ length: START_LINES }, (_, key) => ({ key, account: "", debit: null, credit: null })));
  const focusNewLine = useRef(false);

  const month = (ym: string) => `${t(`month.${Number(ym.slice(5, 7))}` as MessageKey)} ${ym.slice(0, 4)}`;
  const dateMessages: DateFieldMessages = {
    previous: (c) => t("ledger.date.previous", { month: month(c.month) }),
    future: (c) => t("ledger.date.future", { month: month(c.month) }),
    sealed: (c) => t("ledger.date.sealed", { month: month(c.month) }),
    wrongYear: (c) => t("ledger.date.wrongYear", { date: c.suggestion.split("-").reverse().join(".") }),
    outOfRange: () => t("ledger.date.outOfRange"),
    invalid: t("ledger.date.invalid"),
    useDate: (date) => t("ledger.date.use", { date }),
  };
  const moneyLabels: MoneyFieldLabels = {
    invalid: t("ledger.money.invalid"),
    question: (amount) => t("ledger.money.question", { amount }),
    yes: t("ledger.money.yes"),
    no: t("ledger.money.no"),
  };

  const debit = sumCents(lines.map((l) => l.debit ?? "0"));
  const credit = sumCents(lines.map((l) => l.credit ?? "0"));
  const difference = debit - credit;

  const change = (key: number, patch: Partial<Line>) => setLines((all) => all.map((l) => (l.key === key ? { ...l, ...patch } : l)));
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

  return (
    <form ref={form} action={post} onKeyDown={onKeyDown} className="flex max-w-3xl flex-col gap-4">
      <input type="hidden" name="companyId" value={companyId} />
      <input type="hidden" name="sourceId" value={sourceId} />

      <div className="grid gap-4 sm:grid-cols-[12rem_1fr]">
        <DateField
          label={t("ledger.form.date")}
          name="entryDate"
          placeholder={t("ledger.form.datePlaceholder")}
          defaultValue={today}
          today={today}
          openMonths={openMonths}
          sealedMonths={sealedMonths.map((m) => ({ month: m, sealedBy: "" }))}
          messages={dateMessages}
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
              name="account"
              value={line.account}
              onChange={(e) => change(line.key, { account: e.target.value })}
              options={accounts.map((a) => ({ value: a.id, label: a.label }))}
              placeholder={t("ledger.form.accountPick")}
              data-entry-field=""
            />
            <MoneyField label={t("ledger.form.debit")} labels={moneyLabels} value={line.debit} onChange={(debit) => change(line.key, { debit })} data-entry-field="" />
            <MoneyField label={t("ledger.form.credit")} labels={moneyLabels} value={line.credit} onChange={(credit) => change(line.key, { credit })} data-entry-field="" />
            {/* The decimal strings post_entry takes. Money stays text, never a float. */}
            <input type="hidden" name="debit" value={line.debit ?? ""} />
            <input type="hidden" name="credit" value={line.credit ?? ""} />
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
          <dd className={`font-medium tabular-nums ${difference === ZERO ? "text-ok" : "text-bad"}`}>
            {formatMoney(difference)}
            {difference !== ZERO ? ` · ${t("ledger.form.unbalanced")}` : debit > ZERO ? ` · ${t("ledger.form.balanced")}` : ""}
          </dd>
        </div>
      </dl>

      {state.code && (
        <p role="alert" className="rounded-(--r) bg-bad-bg px-3 py-2 text-sm text-bad">
          {t(errorMessageKey(state.code))} {state.code.startsWith("KX") && <span className="text-xs opacity-70">({state.code})</span>}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        {/* One click posts once: the button is off while the action runs, and sourceId makes a retry KX010. */}
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? t("ledger.form.posting") : t("ledger.form.post")}
        </Button>
        <Link href="/journal" className="text-sm text-ink-2 underline">
          {t("ledger.form.cancel")}
        </Link>
      </div>
      <p className="text-xs text-ink-3">{t("ledger.form.keys")}</p>
    </form>
  );
}

