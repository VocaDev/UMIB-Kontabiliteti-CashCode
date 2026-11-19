"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type FormEvent } from "react";
import { translate, type Lang, type MessageKey } from "@/components/shell/messages";
import { Button, MoneyField, SelectField, TextField } from "@/components/ui";
import { formatDate } from "@/components/ui/postingDate";
import { formatMoney, toCents } from "@/lib/money";
import { postInvoice, saveInvoice } from "@/modules/invoices/actions";
import type { InvoiceRate, SalesAccount, SalesInvoice } from "@/modules/invoices/form-data";
import { fitsInvoiceTotals, INVOICE_LINE_LIMIT, invoiceTotals, lineAmounts, parseInvoice } from "@/modules/invoices/schema";
import type { T } from "./i18n";
import { Eur } from "./parts";

type Failure = Extract<Awaited<ReturnType<typeof saveInvoice>>, { ok: false }>["code"];
const errorKey = (code: Failure) => (code.startsWith("KX") || ["invalid", "failed", "signedOut", "vat"].includes(code)
  ? `ledger.error.${code}` : `invoice.error.${code}`) as MessageKey;

function Totals({ totals, showVat, t }: { totals: ReturnType<typeof invoiceTotals>; showVat: boolean; t: T }) {
  return <dl className="grid gap-2 rounded-(--r-lg) border border-rule p-4 text-sm" aria-live="polite">
    {showVat && <>
      <div className="flex flex-wrap justify-between gap-x-3"><dt>{t("invoice.net")}</dt><dd><Eur value={totals.net} /></dd></div>
      <div className="flex flex-wrap justify-between gap-x-3"><dt>{t("invoice.vat")}</dt><dd><Eur value={totals.vat} /></dd></div>
    </>}
    <div className="flex flex-wrap justify-between gap-x-3 font-semibold"><dt>{t("invoice.total")}</dt><dd><Eur value={totals.gross} /></dd></div>
  </dl>;
}

type EditorProps = {
  lang: Lang; date: string; companyId: string; requestId: string; showVat: boolean; rates: InvoiceRate[];
  customers: { id: string; name: string; nui: string | null }[]; accounts: SalesAccount[];
};

const blankLine = (key: number, rateId: string) => ({ key, description: "", quantity: "1", unitPrice: null as string | null, rateId });

export function InvoiceEditor({ lang, date, companyId, requestId, showVat, rates, customers, accounts }: EditorProps) {
  const router = useRouter();
  const t: T = (key, vars) => translate(lang, key, vars);
  const standard = rates.find((rate) => rate.code === "standard")?.id ?? "";
  const nextKey = useRef(1);
  const [customerId, setCustomerId] = useState("");
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [dueDate, setDueDate] = useState("");
  const [lines, setLines] = useState([blankLine(0, standard)]);
  const [error, setError] = useState<Failure>();
  const [pending, startTransition] = useTransition();
  const totals = invoiceTotals(lines.map((line) =>
    lineAmounts(line, showVat ? rates.find((rate) => rate.id === line.rateId)?.rate ?? null : null)));

  function editLine(key: number, change: Partial<ReturnType<typeof blankLine>>) {
    setLines((rows) => rows.map((line) => line.key === key ? { ...line, ...change } : line));
    if (error === "lines" || error === "vat") setError(undefined);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = { companyId, requestId, customerId, accountId, issueDate: date, dueDate, lines };
    const parsed = parseInvoice(input);
    if (!parsed.ok) {
      setError(parsed.code);
      const field = parsed.code === "customer" ? "#invoice-customer" : parsed.code === "dueDate" ? "#invoice-due" : null;
      if (field) event.currentTarget.querySelector<HTMLElement>(field)?.focus();
      return;
    }
    if (!fitsInvoiceTotals(totals)) { setError("lines"); return; }
    setError(undefined);
    startTransition(async () => {
      const result = await saveInvoice(input);
      if (!result.ok) setError(result.code);
      else router.replace(`/sales/new?invoice=${result.invoiceId}`);
    });
  }

  if (!customers.length || !accounts.length || (showVat && !rates.length)) {
    return <p role="status" className="text-ink-2">{t(!customers.length ? "invoice.noCustomers" : "invoice.setupMissing")}</p>;
  }

  return <form onSubmit={submit} noValidate>
    <fieldset disabled={pending} className="grid min-w-0 gap-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField required id="invoice-customer" label={t("business.partner.customer")}
          placeholder={t("invoice.selectCustomer")} value={customerId} onChange={(event) => {
            setCustomerId(event.target.value);
            if (error === "customer") setError(undefined);
          }}
          error={error === "customer" ? t(errorKey(error)) : undefined}
          options={customers.map(({ id, name, nui }) => ({ value: id, label: nui ? `${name} · ${nui}` : name }))} />
        <SelectField label={t("invoice.salesAccount")} value={accountId} onChange={(event) => setAccountId(event.target.value)}
          options={accounts.map((account) => ({ value: account.id, label: lang === "en" ? account.name_en ?? account.name_sq : account.name_sq }))} />
        <TextField label={t("invoice.issueDate")} readOnly value={formatDate(date)} />
        <TextField required id="invoice-due" label={t("invoice.dueDate")} placeholder={t("invoice.dateFormat")}
          autoComplete="off" value={dueDate} error={error === "dueDate" ? t(errorKey(error)) : undefined}
          onChange={(event) => {
            setDueDate(event.target.value);
            if (error === "dueDate") setError(undefined);
          }} />
      </div>
      {lines.map((line, index) => (
        <fieldset key={line.key} className="grid min-w-0 gap-3 rounded-(--r-lg) border border-rule p-3 sm:grid-cols-2">
          <legend className="px-1 text-sm font-medium">{t("invoice.line", { number: index + 1 })}</legend>
          <TextField required label={t("invoice.description")} maxLength={500} value={line.description}
            onChange={(event) => editLine(line.key, { description: event.target.value })} />
          <TextField required inputMode="decimal" label={t("invoice.quantity")} maxLength={19} value={line.quantity}
            onChange={(event) => editLine(line.key, { quantity: event.target.value })} />
          <MoneyField required label={t("invoice.unitPrice")} value={line.unitPrice} maxLength={24}
            onChange={(unitPrice) => editLine(line.key, { unitPrice })}
            onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }}
            labels={{ invalid: t("invoice.error.price"), question: (amount) => t("invoice.confirmPrice", { amount }),
              yes: t("invoice.confirm"), no: t("invoice.change") }} />
          {showVat && <SelectField required label={t("invoice.vat")} value={line.rateId}
            placeholder={t("invoice.selectRate")} onChange={(event) => editLine(line.key, { rateId: event.target.value })}
            options={rates.map((rate) => ({ value: rate.id, label: lang === "sq" ? rate.label_sq : rate.label_en }))} />}
          {lines.length > 1 && <div className="sm:col-span-2"><Button onClick={() => setLines(lines.filter((row) => row.key !== line.key))}>
            {t("invoice.removeLine", { number: index + 1 })}
          </Button></div>}
        </fieldset>
      ))}
      <div><Button disabled={lines.length >= INVOICE_LINE_LIMIT} onClick={() => {
        const key = nextKey.current++;
        setLines((rows) => [...rows, blankLine(key, standard)]);
      }}>{t("invoice.addLine")}</Button></div>
      <Totals {...{ totals, showVat, t }} />
      {error && error !== "customer" && error !== "dueDate" && <p role="alert" className="text-sm text-bad">{t(errorKey(error))}</p>}
      <div><Button type="submit" variant="primary">{t(pending ? "invoice.saving" : "invoice.save")}</Button></div>
    </fieldset>
  </form>;
}

export function InvoiceDetails({ invoice, companyId, showVat, canPost, lang }: {
  invoice: SalesInvoice; companyId: string; showVat: boolean; canPost: boolean; lang: Lang;
}) {
  const router = useRouter();
  const t: T = (key, vars) => translate(lang, key, vars);
  const [error, setError] = useState<Failure>();
  const [pending, startTransition] = useTransition();
  const posted = invoice.status === "posted";
  const totals = posted
    ? { net: toCents(invoice.net_total), vat: toCents(invoice.vat_total), gross: toCents(invoice.gross_total) }
    : invoiceTotals(invoice.invoice_lines.map((line) => ({ net: toCents(line.net), vat: toCents(line.vat) })));

  return <div className="grid gap-4">
    <dl className="grid gap-3 rounded-(--r-lg) border border-rule p-4 sm:grid-cols-3">
      <div className="min-w-0"><dt className="text-sm text-ink-2">{t("business.partner.customer")}</dt>
        <dd className="wrap-anywhere">{invoice.partner.name}</dd></div>
      <div><dt className="text-sm text-ink-2">{t("invoice.issueDate")}</dt><dd>{formatDate(invoice.issue_date)}</dd></div>
      {invoice.due_date && <div><dt className="text-sm text-ink-2">{t("invoice.dueDate")}</dt><dd>{formatDate(invoice.due_date)}</dd></div>}
    </dl>
    <ol className="divide-y divide-rule rounded-(--r-lg) border border-rule">
      {invoice.invoice_lines.map((line) => <li key={line.line_no} className="flex flex-wrap justify-between gap-2 p-4">
        <div className="min-w-0">
          <p className="font-medium wrap-anywhere">{line.description}</p>
          <p className="text-sm text-ink-2">
            {line.quantity.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "").replace(".", ",")} ×{" "}
            {/\.\d{2}00$/.test(line.unit_price) ? formatMoney(line.unit_price.slice(0, -2)) : line.unit_price.replace(".", ",")} €
          </p>
        </div>
        <Eur value={toCents(line.net) + toCents(line.vat)} />
      </li>)}
    </ol>
    <Totals {...{ totals, showVat, t }} />
    {!posted && error && <p role="alert" className="text-sm text-bad">{t(errorKey(error))}</p>}
    {posted ? <div><Button disabledReason={t("invoice.pdfUnavailable")}>{t("invoice.pdf")}</Button></div> : canPost &&
      <div><Button variant="primary" disabled={pending || !invoice.invoice_lines.length} onClick={() => {
        setError(undefined);
        startTransition(async () => {
          const result = await postInvoice(companyId, invoice.id);
          if (!result.ok) setError(result.code);
          else router.refresh();
        });
      }}>{t(pending ? "invoice.posting" : "business.sales.issue")}</Button></div>}
  </div>;
}
