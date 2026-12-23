"use client";

// "TVSH: raste të veçanta" (#217): the fields of the three cases, a service bought abroad, goods imported with
// their customs document (DUD), and a sale without VAT. Each account list holds only the accounts the database
// accepts for that line; the VAT accounts aren't listed, because the database puts the VAT on them itself.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { useState } from "react";
import { SALE_REASONS, type CaseCode, type SaleReason } from "../../modules/vat-cases/cases";
import type { CaseAccount, CaseAccountType } from "../../modules/vat-cases/queries";
import { useI18n } from "../shell/i18n";
import type { MessageKey } from "../shell/messages";
import { SelectField, TextField } from "../ui/Field";
import { MoneyField } from "../ui/MoneyField";

/** Which case a form is for: the question's answers lead here. */
export type CaseForm = { kind: "service" } | { kind: "goods" } | { kind: "sale"; reason: SaleReason };
/** What was typed, kept while the person looks at the entry and goes back to change it. */
export type CaseValues = Record<string, string>;

const NAMES = ["companyId", "vatCode", "entryDate", "documentNo", "partnerName", "partnerNui", "reason", "amount",
  "accountId", "counterAccountId", "vatPaidFromId"] as const;

/** The form's fields by name, as previewVatCase and postVatCase read them. The actions check all of it again. */
export function caseValues(data: FormData): CaseValues {
  return Object.fromEntries(NAMES.map((name) => [name, String(data.get(name) ?? "")]));
}

/** The VAT code of a form; an import's comes from its rate field. */
export const formCode = (form: CaseForm): CaseCode | null =>
  form.kind === "service" ? "rc_services_abroad" : form.kind === "sale" ? SALE_REASONS[form.reason] : null;

const ABROAD: SaleReason[] = ["export", "servicesAbroad"];

// The account codes each question can mean (the chart in 20261114150000_companies_periods.sql): goods go to stock,
// raw materials or equipment; a service to an expense that isn't wages, depreciation or the cost of goods sold;
// a buyer pays into a customer account or a money account; a purchase is owed to a supplier, a loan, or paid at once.
const ANY = /./;
const GOODS = /^(21|22|12[0-8]|601)/;
const SERVICE = /^(12[0-8]|6(?!030|1|300))/;
const BUYER = /^(24[123]|26)/;
const OWED = /^(40|46|26)/;

/** The defaults of each account list, by code: what the design books for each case. */
function defaults(form: CaseForm) {
  if (form.kind === "service") return { account: "6830", counter: "4020", paidFrom: "" };
  if (form.kind === "goods") return { account: "2100", counter: "4020", paidFrom: "2610" };
  return { account: form.reason === "export" ? "7010" : "7020", counter: ABROAD.includes(form.reason) ? "2420" : "2410", paidFrom: "" };
}

export function CaseFields({ form, accounts, companyId, firstDay, values }: {
  form: CaseForm; accounts: CaseAccount[]; companyId: string; firstDay: string; values: CaseValues;
}) {
  const { t, lang } = useI18n();
  const [amount, setAmount] = useState<string | null>(values.amount || null);
  // Only what fits the question: who is owed and the money accounts, not every account the database would take.
  // The one that was chosen before always stays in its list.
  const options = (name: string, fits: RegExp, ...types: CaseAccountType[]) => accounts
    .filter((a) => types.includes(a.type) && (fits.test(a.code) || a.id === values[name]))
    .map((a) => ({ value: a.id, label: `${a.code} ${lang === "sq" ? a.nameSq : a.nameEn}` }));
  const start = defaults(form);
  const pick = (name: string, code: string) => values[name] || accounts.find((a) => a.code === code)?.id || "";
  const f = (key: string) => t(`vatCases.form.${key}` as MessageKey);
  const kind = form.kind;
  const code = formCode(form);
  const sale = form.kind === "sale" ? form.reason : null;
  return (
    <>
      <input type="hidden" name="companyId" value={companyId} />
      {code && <input type="hidden" name="vatCode" value={code} />}
      <TextField name="partnerName" required maxLength={200} autoComplete="off" defaultValue={values.partnerName}
        label={f(kind === "service" ? "supplier" : kind === "goods" ? "seller" : "buyer")} />
      {sale && !ABROAD.includes(sale) && (
        <TextField name="partnerNui" inputMode="numeric" maxLength={9} pattern="\d{9}" autoComplete="off"
          defaultValue={values.partnerNui} label={f("buyerNui")} hint={f("buyerNuiHint")} />
      )}
      <TextField name="documentNo" required maxLength={100} autoComplete="off" defaultValue={values.documentNo}
        label={f(kind === "goods" ? "dudNo" : "invoiceNo")} />
      <TextField name="entryDate" type="date" required defaultValue={values.entryDate || firstDay}
        label={f(kind === "goods" ? "dudDate" : "invoiceDate")} />
      <MoneyField label={f(kind === "goods" ? "dudBase" : kind === "service" ? "amountNet" : "amountSale")} value={amount}
        onChange={setAmount} labels={{
          invalid: t("opening.money.invalid"),
          question: (value) => t("opening.money.question", { amount: value }),
          yes: t("opening.money.yes"),
          no: t("opening.money.no"),
        }} />
      <input type="hidden" name="amount" value={amount ?? ""} />
      {kind === "goods" && (
        <SelectField name="vatCode" label={f("rate")} defaultValue={values.vatCode || "in_import_18"} options={[
          { value: "in_import_18", label: f("rateStandard") }, { value: "in_import_8", label: f("rateReduced") },
        ]} />
      )}
      {sale && (
        <TextField name="reason" required maxLength={300} autoComplete="off"
          defaultValue={values.reason ?? (ABROAD.includes(sale) ? t(`vatCases.reasonDefault.${sale}` as MessageKey) : "")}
          label={f("reason")} hint={f("reasonHint")} />
      )}
      {sale ? (
        <>
          <SelectField name="accountId" label={f("revenue")} options={options("accountId", ANY, "revenue")} defaultValue={pick("accountId", start.account)} />
          <SelectField name="counterAccountId" label={f("paidBy")} options={options("counterAccountId", BUYER, "asset")} defaultValue={pick("counterAccountId", start.counter)} />
        </>
      ) : (
        <>
          <SelectField name="accountId" label={f(kind === "goods" ? "goods" : "bought")} options={options("accountId", kind === "goods" ? GOODS : SERVICE, "expense", "asset")}
            defaultValue={pick("accountId", start.account)} />
          <SelectField name="counterAccountId" label={f("owedTo")} options={options("counterAccountId", OWED, "liability", "asset")}
            defaultValue={pick("counterAccountId", start.counter)} />
          {kind === "goods" && (
            <SelectField name="vatPaidFromId" label={f("paidFrom")} options={options("vatPaidFromId", OWED, "asset", "liability")}
              defaultValue={pick("vatPaidFromId", start.paidFrom)} />
          )}
        </>
      )}
    </>
  );
}
