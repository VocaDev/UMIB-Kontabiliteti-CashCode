"use client";

// "Lësho faturë" (#157, B11): a minimal sales invoice. The customer (pick one or add one), what was sold,
// the date and due date, the lines (description, quantity, price, VAT 18 / 8 / 0) and the total, then "Lësho".
// It saves and posts through issueInvoice; post_invoice numbers it, and Shitjet then shows it open for "Arkëto".
// The PDF is on Shitjet. Relative imports, so vitest can load this file (it has no "@/" alias).
import Link from "next/link";
import { useState, useTransition } from "react";
import type { MessageKey } from "../shell/messages";
import { useI18n } from "../shell/i18n";
import { Button, DateField, MoneyField, SelectField, TextField, checkPostingDate, formatDate, formatMoney, fromCents, isPostingAllowed, parseDateInput, type PostingDateCheck } from "../ui";
import { toCents } from "../../lib/money";
import { errorMessageKey, type LedgerErrorCode } from "../../modules/ledger/errors";
import { issueTotals, lineNet, MAX_LINES, toThousandths, type IssueLine, type IssueRateCode } from "../../modules/invoices/issue";
import type { IssueResult } from "../../modules/invoices/issue-actions";
import type { IssueFormData } from "../../modules/invoices/issue-data";
import { dateMessages, moneyLabels } from "../ledger/draft-form";
import { NewSupplier, type AddSupplier } from "../ledger/new-supplier";

type Line = { description: string; quantity: string; price: string | null; rateCode: IssueRateCode | null };
type Problem = "customer" | "category" | "lines" | "quantity" | "amount" | "date" | "dueDate";
const OWN = ["invalid", "customer", "lines", "dueDate", "vat"] as const;

export function IssueInvoiceForm({ data, issueInvoice, addCustomer }: {
  data: IssueFormData;
  issueInvoice: (input: unknown) => Promise<IssueResult>;
  addCustomer: AddSupplier;
}) {
  const { t, lang } = useI18n();
  const [busy, start] = useTransition();
  const [requestId] = useState(() => crypto.randomUUID());
  const [added, setAdded] = useState<{ id: string; name: string }[]>([]);
  const customers = [...data.customers, ...added.filter((a) => !data.customers.some((c) => c.id === a.id))];
  const [customerId, setCustomerId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [date, setDate] = useState<PostingDateCheck | null>(() => checkPostingDate(formatDate(data.posting.today), data.posting));
  const [due, setDue] = useState("");
  const firstRate: IssueRateCode | null = data.vatRegistered ? (data.rates[0]?.code ?? null) : null;
  const [lines, setLines] = useState<Line[]>([{ description: "", quantity: "1", price: null, rateCode: firstRate }]);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ number: string; gross: string } | null>(null);

  const rates = new Map(data.rates.map((r) => [r.code, toCents(r.rate)]));
  const issueDate = date && "date" in date ? date.date : "";
  const dueDate = due.trim() ? parseDateInput(due) : null;
  const quantities = lines.map((l) => toThousandths(l.quantity));
  const valid = lines.every((l, i) => l.description.trim() && l.price && quantities[i] && lineNet(quantities[i]!, toCents(l.price)) > BigInt(0));
  const totals = valid ? issueTotals(lines.map((l) => ({ quantity: l.quantity, price: l.price!, rateCode: l.rateCode })), rates) : null;

  const problem: Problem | null =
    !customerId ? "customer" : !categoryId ? "category" : !lines.every((l) => l.description.trim()) ? "lines"
      : quantities.includes(null) ? "quantity" : !valid ? "amount" : !date || !isPostingAllowed(date) ? "date" : due.trim() && (!dueDate || dueDate < issueDate) ? "dueDate" : null;

  const setLine = (i: number, patch: Partial<Line>) => setLines((all) => all.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  function submit() {
    start(async () => {
      setError(null);
      const result = await issueInvoice({
        companyId: data.companyId, requestId, customerId, categoryId, issueDate, dueDate,
        lines: lines.map((l): IssueLine => ({ description: l.description, quantity: l.quantity, price: l.price ?? "", rateCode: l.rateCode })),
      }).catch((): IssueResult => ({ ok: false, code: "failed" }));
      if (result.ok) return setDone({ number: result.number, gross: result.gross });
      setError(t((OWN as readonly string[]).includes(result.code) ? `invoice.issue.error.${result.code}` as MessageKey : errorMessageKey(result.code as LedgerErrorCode)));
    });
  }

  if (done) {
    return (
      <div role="status" className="flex flex-col items-start gap-3 rounded-(--r-lg) bg-ok-bg p-4">
        <p className="font-medium text-ok">{t("invoice.issue.done", { number: done.number, amount: formatMoney(done.gross) })}</p>
        <Link href="/sales" className="inline-flex h-10 items-center rounded-(--r) px-3.5 sm:h-9 text-sm font-medium text-ink-2 hover:bg-hover">{t("invoice.issue.back")}</Link>
      </div>
    );
  }

  const field = (node: React.ReactNode) => <div className="max-w-md">{node}</div>;
  const label = (c: IssueFormData["categories"][number]) => (lang === "en" && c.labelEn) || c.labelSq;

  return (
    <form className="flex flex-col gap-6" onSubmit={(e) => { e.preventDefault(); if (!problem && !busy) submit(); }}>
      {field(<SelectField label={t("invoice.issue.customer")} placeholder={t("ledger.plain.pick")} value={customerId}
        onChange={(e) => setCustomerId(e.target.value)} options={customers.map((c) => ({ value: c.id, label: c.name }))} />)}
      <div className="-mt-3 max-w-md">
        <NewSupplier kind="customer" companyId={data.companyId} addSupplier={addCustomer}
          onAdded={(p) => { setAdded((list) => [...list, p]); setCustomerId(p.id); }} />
      </div>
      {field(<SelectField label={t("invoice.issue.category")} placeholder={t("ledger.plain.pick")} value={categoryId}
        onChange={(e) => setCategoryId(e.target.value)} options={data.categories.map((c) => ({ value: c.id, label: label(c) }))} />)}
      <div className="grid max-w-md gap-4 sm:grid-cols-2">
        <DateField label={t("invoice.issue.date")} placeholder={t("ledger.date.placeholder")} defaultValue={data.posting.today}
          today={data.posting.today} openMonths={data.posting.openMonths} sealedMonths={data.posting.sealedMonths}
          messages={dateMessages(t)} onCheck={setDate} />
        <TextField label={t("invoice.issue.due")} hint={t("invoice.issue.dueHint")} placeholder={t("ledger.date.placeholder")}
          value={due} onChange={(e) => setDue(e.target.value)} inputMode="numeric" />
      </div>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1.5 text-[13px] font-medium text-ink-2">{t("invoice.issue.lines")}</legend>
        {lines.map((line, i) => (
          <div key={i} className="grid gap-3 rounded-(--r) border border-rule-2 p-3 sm:grid-cols-[2fr_5.5rem_1fr_auto]">
            <TextField label={t("invoice.issue.description")} value={line.description} maxLength={500}
              onChange={(e) => setLine(i, { description: e.target.value })} />
            <TextField label={t("invoice.issue.quantity")} value={line.quantity} maxLength={13} inputMode="decimal" autoComplete="off"
              onChange={(e) => setLine(i, { quantity: e.target.value })} />
            <MoneyField label={t("invoice.issue.price")} value={line.price} onChange={(price) => setLine(i, { price })} labels={moneyLabels(t)} />
            {data.vatRegistered && data.rates.length > 0 && (
              <SelectField label={t("invoice.issue.vat")} value={line.rateCode ?? ""}
                onChange={(e) => setLine(i, { rateCode: e.target.value as IssueRateCode })}
                options={data.rates.map((r) => ({ value: r.code, label: t(`invoice.issue.rate.${r.code}` as MessageKey) }))} />
            )}
            {lines.length > 1 && (
              <div className="sm:col-span-4"><Button variant="ghost" onClick={() => setLines((all) => all.filter((_, j) => j !== i))}>{t("invoice.issue.removeLine")}</Button></div>
            )}
          </div>
        ))}
        {lines.length < MAX_LINES && (
          <div><Button variant="ghost" onClick={() => setLines((all) => [...all, { description: "", quantity: "1", price: null, rateCode: firstRate }])}>{t("invoice.issue.addLine")}</Button></div>
        )}
      </fieldset>

      {totals && (
        <p role="status" className="text-sm">
          {t("invoice.issue.totals", { net: formatMoney(fromCents(totals.net)), vat: formatMoney(fromCents(totals.vat)), total: formatMoney(fromCents(totals.gross)) })}
        </p>
      )}
      <div>
        <Button type="submit" variant="primary" disabled={busy} disabledReason={busy || !problem ? undefined : t(`invoice.issue.blocked.${problem}` as MessageKey)}>
          {t(busy ? "invoice.issue.busy" : "invoice.issue.submit")}
        </Button>
        {error && <p role="alert" className="mt-2 text-sm text-bad">{error}</p>}
      </div>
    </form>
  );
}
