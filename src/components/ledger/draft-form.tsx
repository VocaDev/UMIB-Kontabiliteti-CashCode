"use client";

// The draft form. One file, two layouts (agreed with Alberti):
// - "plain" (#118, here): the owner's form in plain words, for an expense or for cash in and out.
// - "lines" (#117, Alberti): the accountant's journal entry with lines. It reuses the shared parts.
// The form only shows and checks; it posts through the actions it gets as props (recordPlainDraft of
// @/modules/ledger, which saves and posts in one step).
import Link from "next/link";
import { useEffect, useId, useState, useTransition, type ReactNode } from "react";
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
import { formatMoney, fromCents } from "../../lib/money";
import type { RentDecision } from "../../modules/ledger/rent-schema";
import { SaveError, saveError } from "./save-error";
import {
  FLOW_DIRECTION,
  billPreview,
  checkPlainDraft,
  checkUnpaidBill,
  checkUnpaidSale,
  isRent,
  rentPreview,
  defaultVat,
  describe,
  isCustomer,
  needsSupplier,
  toUnpaidBill,
  toUnpaidSale,
  vatChoices,
  type Flow,
  type FormData,
  type IssueUnpaidSale,
  type LedgerErrorCode,
  type PaidBy,
  type PlainDraftInput,
  type RecordPlain,
  type SaveUnpaidBill,
} from "./plain-draft";
import { NewSupplier, type AddSupplier } from "./new-supplier";

type T = ReturnType<typeof useI18n>["t"];
/** issueInvoice's own refusals, with their texts from "Lësho faturë". */
const SALE_CODES = ["invalid", "customer", "lines", "dueDate", "vat"] as const;

// ---- Shared parts, for both layouts ----

/** `payment`: paying what is owed moves money, never VAT, so the earlier month's text doesn't speak of VAT. */
export function dateMessages(t: T, payment = false): DateFieldMessages {
  const month = (ym: string) => t(`month.${Number(ym.slice(5, 7))}` as MessageKey);
  return {
    previous: (c) => t(payment ? "ledger.date.previousPayment" : "ledger.date.previous", { month: month(c.month) }),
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
export function Choices<V extends string>({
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
  recordPlainDraft: RecordPlain;
  /**
   * "Ende s'e kam paguar" (#157, part C): saveUnpaidBill of @/modules/ledger. Only passed once the
   * payment functions (#155) are on the database, so the choice stays hidden until then.
   */
  saveUnpaidBill?: SaveUnpaidBill;
  /** "+ Furnitor i ri" (B15): adds a supplier and returns it. Without it, the list is only the company's partners. */
  addSupplier?: AddSupplier;
  /**
   * "Ende s'është paguar" on a manual sale (B95): issueInvoice of "Lësho faturë" (B11), so the sale becomes
   * an open sales invoice that "Arkëto" collects. Without it, a sale is paid in cash or into the bank only.
   */
  issueUnpaidSale?: IssueUnpaidSale;
  /** "+ Klient i ri" (B11): adds a customer and returns it. */
  addCustomer?: AddSupplier;
  /** The photographed document this is typed from ("Plotëso me dorë" on Dokumentet). */
  documentId?: string | null;
  /** Shown above the form while it is being filled in, not above the message that it is recorded. */
  notice?: ReactNode;
  /** Where "Kthehu" goes after recording. */
  backHref: string;
};

export type DraftFormProps = PlainProps;

export function DraftForm(props: DraftFormProps) {
  const [round, setRound] = useState(0);
  // A new round empties the form after "Shto një tjetër". The document belongs to the first entry only.
  return <PlainForm key={round} {...props} documentId={round ? null : props.documentId}
    notice={round ? null : props.notice} onAnother={() => setRound((r) => r + 1)} />;
}

function PlainForm({
  mode, data: given, recordPlainDraft, saveUnpaidBill, addSupplier, issueUnpaidSale, addCustomer, documentId = null, notice, backHref, onAnother,
}: PlainProps & { onAnother: () => void }) {
  // Suppliers added here join the list at once, for the choice and for the checks.
  const [added, setAdded] = useState<FormData["partners"]>([]);
  // The page's refresh may already bring them from the server, so each id is listed once.
  const extra = added.filter((p) => !given.partners.some((g) => g.id === p.id));
  const data = extra.length ? { ...given, partners: [...given.partners, ...extra] } : given;
  const { t, lang } = useI18n();
  const [busy, startTransition] = useTransition();
  const [flow, setFlow] = useState<Flow>(mode === "income" ? "moneyIn" : "moneyOut");
  const [categoryId, setCategoryId] = useState("");
  const [partnerId, setPartnerId] = useState("");
  const [amount, setAmount] = useState<string | null>(null);
  const [vatCodeId, setVatCodeId] = useState<string | null>(null);
  const [date, setDate] = useState<PostingDateCheck | null>(() => checkPostingDate(formatDate(data.posting.today), data.posting));
  const [paidBy, setPaidBy] = useState<PaidBy | null>(mode === "cash" ? "cash" : null);
  const [billNumber, setBillNumber] = useState("");
  // The rule for rent (#392): the tax is held back, unless the landlord is exempt.
  const [rentTax, setRentTax] = useState<RentDecision>("withheld");
  const [error, setError] = useState<LedgerErrorCode | null>(null);
  // A refusal of issueInvoice that isn't a ledger code (the customer, the lines, the VAT).
  const [saleError, setSaleError] = useState<MessageKey | null>(null);
  // One per form, sent again on a retry: an entry or a sale whose answer was lost is never posted twice (B11, #388).
  const [requestId] = useState(() => crypto.randomUUID());
  const [done, setDone] = useState<string | null>(null);
  const [edited, setEdited] = useState(false);
  const dirty = !done && (edited || !!categoryId || !!partnerId || amount !== null || !!billNumber);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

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
  const rent = flow === "moneyOut" && isRent(categoryId, data);
  const withheld = rent && rentTax === "withheld";
  const input: PlainDraftInput = {
    id: requestId,
    companyId: data.companyId,
    entryDate: date && "date" in date ? date.date : "",
    description: category ? describe(category, partner) : "",
    categoryId,
    amount: amount ?? "",
    vatCodeId,
    paidBy: paidBy ?? ("" as PaidBy),
    partnerId: partner ? partner.id : null,
    documentId,
    ...(rent ? { rentTax } : {}),
  };
  const split = withheld ? rentPreview(input, data) : null;
  const unpaid = mode === "expense" && paidBy === "unpaid" && !!saveUnpaidBill;
  const unpaidSale = mode === "income" && paidBy === "unpaid" && !!issueUnpaidSale;
  // Deductible VAT needs the supplier's NUI in the purchase book (#387); without VAT the supplier stays optional.
  const deductible = flow === "moneyOut" && needsSupplier(input, data);
  const supplierRequired = unpaid || deductible || withheld;
  const check = checkPlainDraft(input, data);
  const bill = unpaid || unpaidSale ? billPreview(input, data.vatCodes) : null;
  const problem = !check.ok ? check.problem
    : unpaid ? checkUnpaidBill(input, billNumber, data.vatCodes)
      : unpaidSale ? checkUnpaidSale(input, data.vatCodes)
        : supplierRequired && !input.partnerId ? "supplier" : null;
  const blocked = problem ? t(`ledger.plain.blocked.${problem}` as MessageKey) : undefined;

  const rentAmounts = split && { landlord: formatMoney(fromCents(split.landlord)), tax: formatMoney(fromCents(split.tax)) };
  const rentDone = rentAmounts ? ` ${t("ledger.plain.rent.done", rentAmounts)}` : "";

  function record() {
    startTransition(async () => {
      setError(null);
      setSaleError(null);
      if (unpaidSale) {
        // A sales invoice, numbered SH-… by post_invoice and left open on Shitjet for "Arkëto".
        const sale = toUnpaidSale(input, requestId, data.vatCodes);
        if (!sale) return setError("invalid");
        const issued = await issueUnpaidSale(sale).catch(() => ({ ok: false as const, code: "failed" }));
        if (!issued.ok) {
          return (SALE_CODES as readonly string[]).includes(issued.code)
            ? setSaleError(`invoice.issue.error.${issued.code}` as MessageKey)
            : setError(await saveError(issued.code as LedgerErrorCode));
        }
        return setDone(t("ledger.plain.doneSale", { number: issued.number, amount: formatMoney(issued.gross), partner: partner?.name ?? "" }));
      }
      if (unpaid) {
        // A purchase invoice, posted by post_invoice. A retry finds it by supplier and number.
        const saved = await saveUnpaidBill(toUnpaidBill(input, billNumber)).catch(() => ({ ok: false as const, code: "failed" as const }));
        if (!saved.ok) return setError(await saveError(saved.code));
        const bill = t("ledger.plain.doneBill", { number: billNumber.trim(), partner: partner?.name ?? "" });
        return setDone(saved.data.rentTaxOpen ? `${bill} ${t("ledger.plain.rent.open")}` : bill + rentDone);
      }
      const result = await recordPlainDraft(input).catch(() => ({ ok: false as const, code: "failed" as const }));
      if (!result.ok) return setError(await saveError(result.code));
      setDone(t("ledger.plain.done", { category: category ? label(category) : "", amount: formatMoney(input.amount), date: formatDate(input.entryDate) }) + rentDone);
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
          <Link href={backHref} className="inline-flex h-10 items-center rounded-(--r) px-3.5 sm:h-9 text-sm font-medium text-ink-2 hover:bg-hover">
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
      onChangeCapture={() => setEdited(true)}
      onSubmit={(e) => {
        e.preventDefault();
        if (!problem && !busy) record();
      }}
    >
      {notice}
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
            label={t(supplierRequired ? "ledger.plain.partnerRequired" : "ledger.plain.partner")}
            hint={withheld ? t("ledger.plain.rent.landlord") : deductible ? t("ledger.plain.partnerVat") : undefined}
            placeholder={t(supplierRequired ? "ledger.plain.pick" : "ledger.plain.partnerNone")}
            value={partnerId}
            onChange={(e) => setPartnerId(e.target.value)}
            options={data.partners.map((p) => ({ value: p.id, label: p.name }))}
          />,
        )}
      {flow === "moneyOut" && addSupplier && (
        <div className="-mt-3 max-w-md">
          <NewSupplier companyId={data.companyId} addSupplier={addSupplier}
            onAdded={(p) => { setAdded((list) => [...list, p]); setPartnerId(p.id); }} />
        </div>
      )}
      {field(
        <MoneyField
          label={t(rent ? "ledger.plain.rent.amount" : flow === "moneyOut" ? "ledger.plain.amount.out" : "ledger.plain.amount.in")}
          hint={t(rent ? "ledger.plain.rent.amountHint" : "ledger.plain.amountHint")}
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
      {rent && data.rent && (
        <div>
          <Choices
            legend={t("ledger.plain.rent.question", { rate: data.rent.rate.replace(/\.?0+$/, "") })}
            value={rentTax}
            onChange={setRentTax}
            options={[
              { value: "withheld", label: t("ledger.plain.rent.yes") },
              { value: "exempt", label: t("ledger.plain.rent.no") },
            ]}
          />
          <p role="status" className="mt-2 max-w-md text-sm text-ink-2">
            {t(rentTax === "exempt" ? "ledger.plain.rent.exempt" : rentAmounts ? "ledger.plain.rent.split" : "ledger.plain.rent.why", rentAmounts ?? undefined)}
          </p>
        </div>
      )}
      {/* An unpaid bill is posted from its net (post_invoice), so the split is shown before posting (B38). */}
      {(unpaid || unpaidSale) && bill && (
        <p role="status" className={`text-sm ${bill.exact ? "text-ink-2" : "text-bad"}`}>
          {t("ledger.plain.billSplit", { net: formatMoney(fromCents(bill.net)), vat: formatMoney(fromCents(bill.vat)), total: formatMoney(fromCents(bill.gross)) })}
        </p>
      )}
      {field(
        <DateField
          reserveNotice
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
          onChange={(p) => {
            setPaidBy(p);
            // The customer is only asked for a sale not paid yet, so it must not stay on a paid one.
            if (p !== "unpaid") setPartnerId("");
          }}
          options={[
            { value: "cash", label: t("ledger.plain.paidBy.cash") },
            { value: "bank", label: t("ledger.plain.receivedBy.bank") },
            ...(issueUnpaidSale ? [{ value: "unpaid" as const, label: t("ledger.plain.receivedBy.unpaid") }] : []),
          ]}
        />
      )}
      {unpaidSale &&
        field(
          <SelectField
            label={t("ledger.plain.customer")}
            placeholder={t("ledger.plain.pick")}
            value={partnerId}
            onChange={(e) => setPartnerId(e.target.value)}
            options={data.partners.filter(isCustomer).map((p) => ({ value: p.id, label: p.name }))}
          />,
        )}
      {unpaidSale && addCustomer && (
        <div className="-mt-3 max-w-md">
          <NewSupplier kind="customer" companyId={data.companyId} addSupplier={addCustomer}
            onAdded={(p) => { setAdded((list) => [...list, { ...p, kind: "customer" }]); setPartnerId(p.id); }} />
        </div>
      )}
      <div>
        <Button type="submit" variant="primary" disabled={busy} disabledReason={busy ? undefined : blocked}>
          {busy ? t("ledger.plain.busy") : t("ledger.plain.submit")}
        </Button>
        {(error || saleError) && (
          <p role="alert" className="mt-2 text-sm text-bad">
            {saleError ? t(saleError) : error && <SaveError code={error} />}
          </p>
        )}
      </div>
    </form>
  );
}
