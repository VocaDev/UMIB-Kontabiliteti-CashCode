"use client";

// The draft form. One file, two layouts (agreed with Alberti):
// - "plain" (#118, here): the owner's form in plain words, for an expense or for cash in and out.
// - "lines" (#117, Alberti): the accountant's journal entry with lines. It reuses the shared parts.
// The form only shows and checks; it saves and posts through the actions it gets as props
// (savePlainDraft and postDraft of @/modules/ledger).
import Link from "next/link";
import { useId, useState, useTransition, type ReactNode } from "react";
import { useI18n } from "../shell/i18n";
import type { MessageKey } from "../shell/messages";
import {
  Button,
  DateField,
  MoneyField,
  SelectField,
  TextField,
  checkPostingDate,
  formatDate,
  type DateFieldMessages,
  type PostingDateCheck,
} from "../ui";
import { formatMoney } from "../../lib/money";
import { errorMessageKey } from "../../modules/ledger";
import {
  FLOW_DIRECTION,
  checkPlainDraft,
  checkUnpaidBill,
  defaultVat,
  describe,
  saveAndPost,
  toUnpaidBill,
  vatChoices,
  type Flow,
  type FormData,
  type LedgerErrorCode,
  type PaidBy,
  type PlainActions,
  type PlainDraftInput,
  type PlainInitial,
  type SaveUnpaidBill,
} from "./plain-draft";

type T = ReturnType<typeof useI18n>["t"];

// ---- Shared parts, for both layouts ----

export function dateMessages(t: T): DateFieldMessages {
  const month = (ym: string) => t(`month.${Number(ym.slice(5, 7))}` as MessageKey);
  return {
    previous: (c) => t("ledger.date.previous", { month: month(c.month) }),
    future: (c) => t("ledger.date.future", { month: month(c.month) }),
    sealed: (c) => t("ledger.date.sealed", { month: month(c.month) }),
    wrongYear: (c) => t("ledger.date.wrongYear", { date: formatDate(c.suggestion) }),
    outOfRange: () => t("ledger.date.outOfRange"),
    invalid: t("ledger.date.invalid"),
    useDate: (date) => t("ledger.date.use", { date }),
  };
}

export function moneyLabels(t: T) {
  return {
    invalid: t("ledger.money.invalid"),
    question: (amount: string) => t("ledger.money.question", { amount }),
    yes: t("ledger.money.yes"),
    no: t("ledger.money.no"),
  };
}

/** Radio buttons drawn as big touch targets, phone first. */
function Choices<V extends string>({
  legend,
  value,
  options,
  onChange,
}: {
  legend: string;
  value: V | null;
  options: { value: V; label: string }[];
  onChange: (value: V) => void;
}) {
  const name = useId();
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-[13px] font-medium text-ink-2">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <label
            key={o.value}
            className={`inline-flex min-h-10 cursor-pointer items-center rounded-(--r) border px-3.5 text-sm has-focus-visible:outline-2 ${
              value === o.value ? "border-ink-2 bg-sel font-medium" : "border-input bg-field hover:bg-hover"
            }`}
          >
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} className="sr-only" />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

// ---- Layout "plain" ----

type PlainProps = {
  layout: "plain";
  /**
   * "expense": money out, paid by cash, bank or not yet. "income": a sale paid in cash or into the bank.
   * "cash": cash in or out, through the till.
   */
  mode: "expense" | "income" | "cash";
  data: FormData;
  /** savePlainDraft and postDraft of @/modules/ledger. */
  savePlainDraft: PlainActions["savePlainDraft"];
  postDraft: PlainActions["postDraft"];
  /**
   * "Ende s'e kam paguar" (#157, part C): saveUnpaidBill of @/modules/ledger. Only passed once the
   * payment functions (#155) are on the database, so the choice stays hidden until then.
   */
  saveUnpaidBill?: SaveUnpaidBill;
  /** The photographed document this is typed from ("Plotëso me dorë" on Dokumentet). */
  documentId?: string | null;
  /** "Ndrysho": the saved draft to open with. Only the first round uses it, not "Shto një tjetër". */
  initial?: PlainInitial;
  /** Where "Kthehu" goes after recording. */
  backHref: string;
};

export type DraftFormProps = PlainProps;

export function DraftForm(props: DraftFormProps) {
  const [round, setRound] = useState(0);
  // A new round empties the form after "Shto një tjetër".
  return <PlainForm key={round} {...props} initial={round === 0 ? props.initial : undefined} onAnother={() => setRound((r) => r + 1)} />;
}

function PlainForm({
  mode, data, savePlainDraft, postDraft, saveUnpaidBill, documentId: givenDocumentId = null, backHref, initial, onAnother,
}: PlainProps & { onAnother: () => void }) {
  const { t, lang } = useI18n();
  const [busy, startTransition] = useTransition();
  const [flow, setFlow] = useState<Flow>(mode === "income" ? "moneyIn" : "moneyOut");
  const startDate = initial?.entryDate ?? data.posting.today;
  const documentId = initial?.documentId ?? givenDocumentId;
  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? "");
  const [partnerId, setPartnerId] = useState(initial?.partnerId ?? "");
  const [amount, setAmount] = useState<string | null>(initial?.amount ?? null);
  const [vatCodeId, setVatCodeId] = useState<string | null>(initial?.vatCodeId ?? null);
  const [date, setDate] = useState<PostingDateCheck | null>(() => checkPostingDate(formatDate(startDate), data.posting));
  // A draft read as "not paid yet" is asked again: an unpaid bill is a purchase invoice, not this draft.
  const [paidBy, setPaidBy] = useState<PaidBy | null>(mode === "cash" ? "cash" : initial?.paidBy === "unpaid" ? null : (initial?.paidBy ?? null));
  const [billNumber, setBillNumber] = useState("");
  const [error, setError] = useState<LedgerErrorCode | null>(null);
  const [done, setDone] = useState<string | null>(null);
  // The draft saved by an earlier click whose post failed.
  const [draftId, setDraftId] = useState<string | null>(initial?.draftId ?? null);

  const direction = FLOW_DIRECTION[flow];
  const categories = data.categories.filter((c) => c.direction === direction);
  const category = categories.find((c) => c.id === categoryId);
  const label = (c: (typeof categories)[number]) => (lang === "en" && c.labelEn) || c.labelSq;

  function chooseCategory(id: string) {
    setCategoryId(id);
    // A company that isn't VAT-registered charges and deducts no VAT.
    setVatCodeId(data.vatRegistered ? defaultVat(data.categories.find((c) => c.id === id), data.vatCodes) : null);
  }
  function chooseFlow(f: Flow) {
    setFlow(f);
    setCategoryId("");
    // The supplier is only asked for money out, so it must not stay in a sale's description.
    setPartnerId("");
    setVatCodeId(null);
  }

  const partner = data.partners.find((p) => p.id === partnerId);
  const input: PlainDraftInput = {
    id: null,
    companyId: data.companyId,
    entryDate: date && "date" in date ? date.date : "",
    description: category ? describe(category, partner) : "",
    categoryId,
    amount: amount ?? "",
    vatCodeId,
    paidBy: paidBy ?? ("" as PaidBy),
    partnerId: partner ? partner.id : null,
    documentId,
  };
  const unpaid = paidBy === "unpaid" && !!saveUnpaidBill;
  const check = checkPlainDraft(input, data);
  const problem = check.ok ? (unpaid ? checkUnpaidBill(input, billNumber) : null) : check.problem;
  const blocked = problem ? t(`ledger.plain.blocked.${problem}` as MessageKey) : undefined;

  function record() {
    startTransition(async () => {
      setError(null);
      if (unpaid) {
        // A purchase invoice, posted by post_invoice. A retry finds it by supplier and number.
        const saved = await saveUnpaidBill(toUnpaidBill(input, billNumber)).catch(() => ({ ok: false as const, code: "failed" as const }));
        if (!saved.ok) return setError(saved.code);
        return setDone(t("ledger.plain.doneBill", { number: billNumber.trim(), partner: partner?.name ?? "" }));
      }
      const result = await saveAndPost(input, draftId, { savePlainDraft, postDraft });
      // Kept for the next click, so a retry after a failed post doesn't make a second draft.
      setDraftId(result.draftId);
      if (!result.ok) return setError(result.code);
      setDone(t("ledger.plain.done", { category: category ? label(category) : "", amount: formatMoney(input.amount), date: formatDate(input.entryDate) }));
    });
  }

  if (done) {
    return (
      <div role="status" className="flex flex-col items-start gap-3 rounded-(--r-lg) bg-ok-bg p-4">
        <p className="font-medium text-ok">{done}</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={onAnother}>
            {t("ledger.plain.another")}
          </Button>
          <Link href={backHref} className="inline-flex h-9 items-center rounded-(--r) px-3.5 text-sm font-medium text-ink-2 hover:bg-hover">
            {t("ledger.plain.back")}
          </Link>
        </div>
      </div>
    );
  }

  const field = (children: ReactNode) => <div className="max-w-md">{children}</div>;
  const vat = vatChoices(direction, data.vatCodes, category);

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        if (check.ok && !busy) record();
      }}
    >
      {mode === "cash" && (
        <Choices
          legend={t("ledger.plain.direction")}
          value={flow}
          onChange={chooseFlow}
          options={[
            { value: "moneyOut", label: t("ledger.plain.out") },
            { value: "moneyIn", label: t("ledger.plain.in") },
          ]}
        />
      )}
      {field(
        <SelectField
          label={t(flow === "moneyOut" ? "ledger.plain.category.out" : "ledger.plain.category.in")}
          placeholder={t("ledger.plain.pick")}
          value={categoryId}
          onChange={(e) => chooseCategory(e.target.value)}
          options={categories.map((c) => ({ value: c.id, label: label(c) }))}
        />,
      )}
      {flow === "moneyOut" &&
        field(
          <SelectField
            label={t(unpaid ? "ledger.plain.partnerRequired" : "ledger.plain.partner")}
            placeholder={t(unpaid ? "ledger.plain.pick" : "ledger.plain.partnerNone")}
            value={partnerId}
            onChange={(e) => setPartnerId(e.target.value)}
            options={data.partners.map((p) => ({ value: p.id, label: p.name }))}
          />,
        )}
      {field(
        <MoneyField
          label={t(unpaid ? "ledger.plain.amount.net" : flow === "moneyOut" ? "ledger.plain.amount.out" : "ledger.plain.amount.in")}
          hint={t(unpaid ? "ledger.plain.amountHint.net" : "ledger.plain.amountHint")}
          value={amount}
          onChange={setAmount}
          labels={moneyLabels(t)}
        />,
      )}
      {data.vatRegistered && vat.length > 0 && (
        <Choices
          legend={t("ledger.plain.vat")}
          value={vatCodeId}
          onChange={setVatCodeId}
          options={vat.map((c) => ({ value: c.id, label: t(`ledger.plain.vat.${c.rate}` as MessageKey) }))}
        />
      )}
      {field(
        <DateField
          label={t("ledger.plain.date")}
          placeholder={t("ledger.date.placeholder")}
          defaultValue={startDate}
          today={data.posting.today}
          openMonths={data.posting.openMonths}
          sealedMonths={data.posting.sealedMonths}
          messages={dateMessages(t)}
          onCheck={setDate}
        />,
      )}
      {mode === "expense" && (
        <Choices
          legend={t("ledger.plain.paidBy")}
          value={paidBy}
          onChange={setPaidBy}
          options={[
            { value: "cash", label: t("ledger.plain.paidBy.cash") },
            { value: "bank", label: t("ledger.plain.paidBy.bank") },
            ...(saveUnpaidBill ? [{ value: "unpaid" as const, label: t("ledger.plain.paidBy.unpaid") }] : []),
          ]}
        />
      )}
      {unpaid &&
        field(
          <TextField
            label={t("ledger.plain.billNumber")}
            hint={t("ledger.plain.billNumberHint")}
            value={billNumber}
            maxLength={40}
            onChange={(e) => setBillNumber(e.target.value)}
          />,
        )}
      {mode === "income" && (
        <Choices
          legend={t("ledger.plain.receivedBy")}
          value={paidBy}
          onChange={setPaidBy}
          options={[
            { value: "cash", label: t("ledger.plain.paidBy.cash") },
            { value: "bank", label: t("ledger.plain.receivedBy.bank") },
          ]}
        />
      )}
      <div>
        <Button type="submit" variant="primary" disabled={busy} disabledReason={busy ? undefined : blocked}>
          {busy ? t("ledger.plain.busy") : t("ledger.plain.submit")}
        </Button>
        {error && (
          <p role="alert" className="mt-2 text-sm text-bad">
            {t(errorMessageKey(error))}
          </p>
        )}
      </div>
    </form>
  );
}
