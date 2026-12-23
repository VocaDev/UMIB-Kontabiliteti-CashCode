"use client";

// Regjistrim i ri (#226, from the form of #146): the accountant's manual journal entry for the open company.
// Live totals, Enter moves to the next field, Ctrl+Enter posts. The form only collects; recordDraft
// posts it, and the database decides (debit = credit, a sealed month, the accounts).
// Relative imports, so vitest can load this file (it has no "@/" alias).
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { dateMessages } from "../ledger/draft-form";
import { useT } from "../shell/i18n";
import { Button, DateField, MoneyField, SelectField, TextField, checkPostingDate, formatDate, formatMoney, isPostingAllowed, type MoneyFieldLabels, type PostingDateCheck } from "../ui";
import { SaveError, saveError } from "../ledger/save-error";
import type { LedgerErrorCode } from "../../modules/ledger/errors";
import { NO_VAT, PAYMENT, entryTotals, lineVats, partnerSide, recordEntry, toDraft, vatNeed, type EntryActions, type EntryLine, type EntryVat } from "./entry-lines";

export type EntryFormAccount = { id: string; label: string };
export type EntryFormPartner = { id: string; name: string; kind: string };
/** What the form starts with: "Pagesë TVSH-je" fills in the two accounts and, for a declared month, the amount. */
export type EntryFormStart = { description: string; lines: Omit<EntryLine, "key">[] };

const START_LINES = 2;
const ZERO = BigInt(0);
const FIELD = "[data-entry-field]";
/** The columns of the lines, their heading and their totals: the number, the account, debit, credit, "×". */
const COLUMNS = "sm:grid-cols-[1.25rem_minmax(0,1fr)_9rem_9rem_2.25rem] sm:gap-x-3";

export function EntryForm({ companyId, accounts, today, openMonths, sealedMonths, actions, vat = null, partners = [], initial }: {
  companyId: string;
  accounts: EntryFormAccount[];
  today: string;
  openMonths: string[];
  sealedMonths: string[];
  actions: EntryActions;
  /** The VAT accounts and codes, for a VAT-registered company (#385). */
  vat?: EntryVat | null;
  partners?: EntryFormPartner[];
  initial?: EntryFormStart;
}) {
  const t = useT();
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  // One per form: a retry after a lost answer sends the same id (KX010 if it did post), never a second entry.
  const [draftId] = useState(() => crypto.randomUUID());
  const [pending, start] = useTransition();
  const [code, setCode] = useState<LedgerErrorCode | null>(null);
  const [description, setDescription] = useState(initial?.description ?? "");
  const [partnerId, setPartnerId] = useState("");
  const next = useRef(initial?.lines.length ?? START_LINES);
  const [lines, setLines] = useState<EntryLine[]>(() => initial?.lines.map((line, key) => ({ ...line, key }))
    ?? Array.from({ length: START_LINES }, (_, key) => ({ key, account: "", debit: null, credit: null })));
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
  const vats = lineVats(lines, vat);
  const side = partnerSide(lines, vat);
  const listed = partners.filter((p) => p.kind === "both" || p.kind === (side === "input" ? "supplier" : "customer"));
  const partner = listed.some((p) => p.id === partnerId) ? partnerId : null;
  const need = vatNeed(lines, vat, partner);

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
    if (pending || dateBlocked || need) return;
    const entryDate = date && "date" in date ? date.date : "";
    start(async () => {
      const result = await recordEntry(toDraft({ draftId, companyId, entryDate, description, lines, vat, partnerId: partner }), actions);
      if (result.ok) {
        router.push("/journal");
        router.refresh();
        return;
      }
      setCode(await saveError(result.code));
    });
  }

  return (
    <form ref={form} onSubmit={submit} onKeyDown={onKeyDown} className="flex max-w-4xl flex-col gap-4" noValidate>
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

      <div className="rounded-(--r-lg) border border-rule-2">
      <div aria-hidden className={`hidden rounded-t-(--r-lg) border-b border-rule-2 bg-head px-3 py-1.5 text-[13px] font-medium text-ink-2 sm:grid ${COLUMNS}`}>
        <span /><span>{t("ledger.form.account")}</span><span className="text-right">{t("ledger.form.debit")}</span><span className="text-right">{t("ledger.form.credit")}</span><span />
      </div>
      <ol className="divide-y divide-rule">
        {lines.map((line, index) => (
          <li key={line.key} className={`grid grid-cols-2 gap-3 px-3 py-3 sm:gap-y-2 sm:py-1.5 ${COLUMNS}`}>
            <span aria-hidden className="hidden text-sm text-ink-3 tabular-nums sm:block sm:leading-9">{index + 1}</span>
            <div className="col-span-2 min-w-0 sm:col-span-1">
            <SelectField
              label={`${t("ledger.form.line", { n: index + 1 })}: ${t("ledger.form.account")}`}
              value={line.account}
              onChange={(e) => change(line.key, { account: e.target.value, vat: undefined })}
              options={accounts.map((a) => ({ value: a.id, label: a.label }))}
              placeholder={t("ledger.form.accountPick")}
              tableCell
              data-entry-field=""
            />
            </div>
            <MoneyField tableCell label={t("ledger.form.debit")} labels={moneyLabels} value={line.debit} onChange={(debit) => change(line.key, { debit })} data-entry-field="" />
            <MoneyField tableCell label={t("ledger.form.credit")} labels={moneyLabels} value={line.credit} onChange={(credit) => change(line.key, { credit })} data-entry-field="" />
            {lines.length > START_LINES && (
              <Button variant="ghost" className="max-sm:col-span-2 max-sm:justify-self-end sm:px-0" onClick={() => setLines((all) => all.filter((l) => l.key !== line.key))} aria-label={t("ledger.form.removeLine", { n: index + 1 })}>
                ×
              </Button>
            )}
            <LineVatField n={index + 1} lineVat={vats[index]} vat={vat} onChange={(vat) => change(line.key, { vat })} />
          </li>
        ))}
      </ol>
      {/* The totals stand under their columns. The words beside the difference keep their room, so the button never moves. */}
      <dl className={`grid grid-cols-2 gap-x-3 gap-y-2 rounded-b-(--r-lg) border-t border-rule-2 bg-head px-3 py-2.5 text-sm ${COLUMNS}`} aria-live="polite">
        <div className="col-span-2 flex flex-wrap items-baseline gap-x-2 max-sm:order-1">
          <dt className="text-[13px] text-ink-2">{t("ledger.form.difference")}</dt>
          <dd className={`flex flex-wrap gap-x-2 font-medium tabular-nums ${difference === ZERO ? "text-ok" : "text-bad"}`}>
            {formatMoney(difference)}
            <span className="grid">
              <span aria-hidden="true" className="invisible col-start-1 row-start-1">{t("ledger.form.unbalanced")}</span>
              <span className="col-start-1 row-start-1">
                {difference !== ZERO ? t("ledger.form.unbalanced") : debit > ZERO ? t("ledger.form.balanced") : ""}
              </span>
            </span>
          </dd>
        </div>
        <div className="sm:pr-8 sm:text-right">
          <dt className="text-[13px] text-ink-2 sm:sr-only">{t("ledger.form.totalDebit")}</dt>
          <dd className="font-medium tabular-nums">{formatMoney(debit)}</dd>
        </div>
        <div className="sm:pr-8 sm:text-right">
          <dt className="text-[13px] text-ink-2 sm:sr-only">{t("ledger.form.totalCredit")}</dt>
          <dd className="font-medium tabular-nums">{formatMoney(credit)}</dd>
        </div>
      </dl>
      </div>

      {side && (
        <div className="max-w-md">
          <SelectField
            label={t(side === "input" ? "ledger.form.supplier" : "ledger.form.customer")}
            hint={t(side === "input" ? "ledger.form.supplierHint" : "ledger.form.customerHint")}
            value={partner ?? ""}
            onChange={(e) => setPartnerId(e.target.value)}
            placeholder={t(side === "input" ? "ledger.plain.pick" : "ledger.form.customerNone")}
            options={listed.map((p) => ({ value: p.id, label: p.name }))}
          />
        </div>
      )}

      {code && <p role="alert" className="rounded-(--r) bg-bad-bg px-3 py-2 text-sm text-bad"><SaveError code={code} /></p>}

      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={addLine}>{t("ledger.form.addLine")}</Button>
        {/* One click posts once: the button is off while it posts, and the form's own id makes a retry KX010. */}
        <Button type="submit" variant="primary" disabled={pending} disabledReason={dateBlocked ? t("ledger.form.dateFirst") : need ? t(`ledger.form.vatNeed.${need}`) : undefined}>
          {pending ? t("ledger.form.posting") : t("ledger.form.post")}
        </Button>
        <Link href="/journal" className="text-sm text-ink-2 underline">{t("ledger.form.cancel")}</Link>
      </div>
      <p className="text-xs text-ink-3">{t("ledger.form.keys")}</p>
    </form>
  );
}

/**
 * The VAT of one line (#385), under its amounts. On 4710 and 4720 the code is asked, with the sales codes on one and
 * the purchase codes on the other. On the lines beside it, what their taxable amount belongs to.
 */
function LineVatField({ n, lineVat, vat, onChange }: {
  n: number; lineVat: ReturnType<typeof lineVats>[number]; vat: EntryVat | null; onChange: (vat: string) => void;
}) {
  const t = useT();
  if (!lineVat || !vat) return null;
  const label = (id: string) => vat.codes.find((c) => c.id === id)?.label ?? "";
  const line = t("ledger.form.line", { n });
  return (
    <div className="col-span-2 max-w-md sm:col-span-3 sm:col-start-2">
      {lineVat.kind === "tax" ? (
        <SelectField
          label={`${line}: ${t("ledger.form.vatCode")}`}
          hint={t("ledger.form.vatHint")}
          value={lineVat.payment ? PAYMENT : (lineVat.codeId ?? "")}
          onChange={(e) => onChange(e.target.value)}
          placeholder={t("ledger.plain.pick")}
          options={[
            ...vat.codes.filter((c) => c.side === lineVat.side).map((c) => ({ value: c.id, label: c.label })),
            { value: PAYMENT, label: t("ledger.form.vatPayment") },
          ]}
        />
      ) : (
        <SelectField
          label={`${line}: ${t("ledger.form.vatBase")}`}
          value={lineVat.none ? NO_VAT : (lineVat.codeId ?? "")}
          onChange={(e) => onChange(e.target.value)}
          placeholder={t("ledger.plain.pick")}
          options={[...lineVat.codeIds.map((id) => ({ value: id, label: label(id) })), { value: NO_VAT, label: t("ledger.form.vatNone") }]}
        />
      )}
    </div>
  );
}
