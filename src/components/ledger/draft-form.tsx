"use client";

// The draft form. One file, two layouts (agreed with Alberti):
// - "plain" (#118, here): the owner's form in plain words, for an expense or for cash in and out.
// - "lines" (#117, Alberti): the accountant's journal entry with lines. It reuses the shared parts.
// The form only shows and checks; it saves and posts through the actions it gets as props
// (#116's savePlainDraft and postDraft, a mock until then).
import Link from "next/link";
import { useId, useState, useTransition, type ReactNode } from "react";
import { useI18n } from "@/components/shell/i18n";
import type { MessageKey } from "@/components/shell/messages";
import {
  Button,
  DateField,
  MoneyField,
  SelectField,
  checkPostingDate,
  formatDate,
  type DateFieldMessages,
  type PostingDateCheck,
} from "@/components/ui";
import { formatMoney } from "@/lib/money";
import {
  FLOW_DIRECTION,
  checkPlainDraft,
  defaultVat,
  describe,
  vatChoices,
  type ActionResult,
  type Flow,
  type FormData,
  type LedgerErrorCode,
  type PaidBy,
  type PlainDraftInput,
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

/**
 * The message for a code from the ledger actions.
 * TODO(#116): use errorMessageKey(code) from @/modules/ledger, which has a text for every code.
 */
export function ledgerErrorKey(code: LedgerErrorCode): MessageKey {
  const known: Partial<Record<LedgerErrorCode, string>> = {
    signedOut: "signedOut",
    invalid: "invalid",
    vat: "vat",
    KX004: "sealed",
    KX005: "date",
    KX007: "amount",
  };
  return `ledger.plain.blocked.${known[code] ?? "failed"}` as MessageKey;
}

export function moneyLabels(t: T) {
  return {
    invalid: t("ledger.money.invalid"),
    question: (amount: string) => t("ledger.money.question", { amount }),
    yes: t("business.yes"),
    no: t("ledger.no"),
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
  /** "expense": money out, paid by cash, bank or not yet. "cash": cash in or out, through the till. */
  mode: "expense" | "cash";
  data: FormData;
  /** #116's savePlainDraft and postDraft (a mock until it is merged). */
  savePlainDraft: (input: PlainDraftInput) => Promise<ActionResult<{ draftId: string }>>;
  postDraft: (input: { draftId: string }) => Promise<ActionResult<{ entryId: string }>>;
  /** The photographed document this is typed from ("Plotëso me dorë" on Dokumentet). */
  documentId?: string | null;
  /** Where "Kthehu" goes after recording. */
  backHref: string;
};

export type DraftFormProps = PlainProps;

export function DraftForm(props: DraftFormProps) {
  const [round, setRound] = useState(0);
  // A new round empties the form after "Shto një tjetër".
  return <PlainForm key={round} {...props} onAnother={() => setRound((r) => r + 1)} />;
}

function PlainForm({ mode, data, savePlainDraft, postDraft, documentId = null, backHref, onAnother }: PlainProps & { onAnother: () => void }) {
  const { t, lang } = useI18n();
  const [busy, startTransition] = useTransition();
  const [flow, setFlow] = useState<Flow>("moneyOut");
  const [categoryId, setCategoryId] = useState("");
  const [partnerId, setPartnerId] = useState("");
  const [amount, setAmount] = useState<string | null>(null);
  const [vatCodeId, setVatCodeId] = useState<string | null>(null);
  const [date, setDate] = useState<PostingDateCheck | null>(() => checkPostingDate(formatDate(data.posting.today), data.posting));
  const [paidBy, setPaidBy] = useState<PaidBy | null>(mode === "cash" ? "cash" : null);
  const [error, setError] = useState<LedgerErrorCode | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const direction = FLOW_DIRECTION[flow];
  const categories = data.categories.filter((c) => c.direction === direction);
  const category = categories.find((c) => c.id === categoryId);
  const label = (c: (typeof categories)[number]) => (lang === "en" && c.labelEn) || c.labelSq;

  function chooseCategory(id: string) {
    setCategoryId(id);
    setVatCodeId(defaultVat(data.categories.find((c) => c.id === id), data.vatCodes));
  }
  function chooseFlow(f: Flow) {
    setFlow(f);
    setCategoryId("");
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
  const check = checkPlainDraft(input, data);
  const blocked = check.ok ? undefined : t(`ledger.plain.blocked.${check.problem}` as MessageKey);

  function record() {
    startTransition(async () => {
      setError(null);
      try {
        const saved = await savePlainDraft(input);
        if (!saved.ok) return setError(saved.code);
        const posted = await postDraft({ draftId: saved.data.draftId });
        if (!posted.ok) return setError(posted.code);
        setDone(t("ledger.plain.done", { category: category ? label(category) : "", amount: formatMoney(input.amount), date: formatDate(input.entryDate) }));
      } catch {
        // A lost connection, for example: a message next to the button, not the error page.
        setError("failed");
      }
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
  const vat = vatChoices(direction, data.vatCodes);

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
            label={t("ledger.plain.partner")}
            placeholder={t("ledger.plain.partnerNone")}
            value={partnerId}
            onChange={(e) => setPartnerId(e.target.value)}
            options={data.partners.map((p) => ({ value: p.id, label: p.name }))}
          />,
        )}
      {field(
        <MoneyField
          label={t(flow === "moneyOut" ? "ledger.plain.amount.out" : "ledger.plain.amount.in")}
          hint={t("ledger.plain.amountHint")}
          value={amount}
          onChange={setAmount}
          labels={moneyLabels(t)}
        />,
      )}
      {vat.length > 0 && (
        <Choices
          legend={t("ledger.plain.vat")}
          value={vatCodeId ?? "none"}
          onChange={(v) => setVatCodeId(v === "none" ? null : v)}
          options={vat.map((c) => ({ value: c.rate === "none" ? "none" : c.id, label: t(`ledger.plain.vat.${c.rate}` as MessageKey) }))}
        />
      )}
      {field(
        <DateField
          label={t("ledger.plain.date")}
          placeholder={t("ledger.date.placeholder")}
          defaultValue={data.posting.today}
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
            { value: "unpaid", label: t("ledger.plain.paidBy.unpaid") },
          ]}
        />
      )}
      <div>
        <Button type="submit" variant="primary" disabled={busy} disabledReason={busy ? undefined : blocked}>
          {busy ? t("ledger.plain.busy") : t("ledger.plain.submit")}
        </Button>
        {error && (
          <p role="alert" className="mt-2 text-sm text-bad">
            {t(ledgerErrorKey(error))}
          </p>
        )}
      </div>
    </form>
  );
}
