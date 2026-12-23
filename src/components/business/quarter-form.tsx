"use client";

// The quarter of a small business (#392): what each income is, the tax it gives, and "Regjistro si të deklaruar". The
// browser computes only to show it: the database computes it again.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { useState, useTransition } from "react";
import { formatMoney, fromCents, toCents } from "../../lib/money";
import { errorMessageKey, type LedgerErrorCode } from "../../modules/ledger/errors";
import { declareQuarter } from "../../modules/quarter/actions";
import { INCOME_SOURCES, smallTax, sumActivities, type Activities, type Activity, type Income, type IncomeSource, type LegalForm, type SmallRates } from "../../modules/quarter/calc";
import { useT } from "../shell/i18n";
import { Button } from "../ui/Button";
import { SelectField } from "../ui/Field";

/** The usual answer. Other income and old debts have none: only the owner knows what they are. */
export const USUAL: Activities = { products: "trade", services: "services" };

/** Amounts and rates as text: a bigint can't go to a client component. */
export function QuarterForm({ companyId, year, quarter, legalForm, income, rates, dueDate, notYet, canDeclare }: {
  companyId: string; year: number; quarter: number; legalForm: LegalForm; income: Record<IncomeSource, string>;
  rates: Record<Exclude<keyof SmallRates, "minimumWage">, string> & { minimumWage: string | null };
  dueDate: string;
  /** The last day of a quarter that isn't over. */
  notYet: string | null; canDeclare: boolean;
}) {
  const t = useT();
  const [activities, setActivities] = useState<Activities>(USUAL);
  const [busy, startTransition] = useTransition();
  const [error, setError] = useState<LedgerErrorCode | null>(null);
  const cents = Object.fromEntries(INCOME_SOURCES.map((source) => [source, toCents(income[source])])) as Income;
  const big = (value: string) => BigInt(value);
  const parsedRates: SmallRates = {
    trade: big(rates.trade), services: big(rates.services), rent: big(rates.rent), rentDeduction: big(rates.rentDeduction), minimum: big(rates.minimum),
    pensionDivisor: big(rates.pensionDivisor), pensionMinimum: big(rates.pensionMinimum), minimumWage: rates.minimumWage === null ? null : big(rates.minimumWage),
  };
  const rate = (value: string) => fromCents(big(value)).replace(/\.?0+$/, "").replace(".", ",");
  const sources = INCOME_SOURCES.filter((source) => cents[source] !== BigInt(0));
  const sums = sumActivities(cents, activities);
  const due = sums && smallTax(legalForm, sums, parsedRates);
  const money = (value: bigint) => `${formatMoney(value)} €`;
  const options: { value: Activity; label: string }[] = [
    { value: "trade", label: t("quarter.activity.trade", { rate: rate(rates.trade) }) },
    { value: "services", label: t("quarter.activity.services", { rate: rate(rates.services) }) },
    ...(legalForm === "company" ? [{ value: "rent" as const, label: t("quarter.activity.rent") }] : []),
    { value: "none", label: t("quarter.activity.none") },
  ];
  const blocked = notYet ? t("quarter.blocked.notYet", { date: notYet }) : !due ? t("quarter.blocked.answer") : undefined;

  return (
    <form className="flex max-w-xl flex-col gap-4" onSubmit={(event) => {
      event.preventDefault();
      if (busy || blocked) return;
      const answers = Object.fromEntries(sources.map((source) => [source, activities[source]]));
      startTransition(async () => {
        setError(null);
        const result = await declareQuarter({ companyId, year, quarter, activities: answers }).catch(() => ({ ok: false as const, code: "failed" as const }));
        if (!result.ok) setError(result.code);
      });
    }}>
      {sources.length === 0 && <p className="text-sm">{t("quarter.noIncome")}</p>}
      {sources.map((source) => (
        <SelectField key={source} label={`${t(`quarter.source.${source}`)}: ${money(cents[source])}`} placeholder={t("quarter.pick")}
          hint={source === "debts" ? t("quarter.source.debtsHelp") : undefined}
          value={activities[source] ?? ""} onChange={(event) => setActivities((now) => ({ ...now, [source]: (event.target.value || undefined) as Activity | undefined }))}
          options={options} />
      ))}
      {due && <dl role="status" className="grid max-w-md grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-sm">
        <dt>{t("quarter.tax")}</dt><dd className="text-right tabular-nums">{money(due.tax)}</dd>
        {legalForm === "individual" && <><dt>{t("quarter.pension")}</dt><dd className="text-right tabular-nums">{money(due.pension)}</dd></>}
        <dt className="font-semibold">{t("quarter.toPay", { date: dueDate })}</dt><dd className="text-right font-semibold tabular-nums">{money(due.total)}</dd>
      </dl>}
      {canDeclare && <>
        <p className="text-sm text-ink-2">{t("quarter.edi", { form: t(`quarter.form.${legalForm}`) })}</p>
        <div><Button type="submit" variant="soft" disabled={busy} disabledReason={busy ? undefined : blocked}>{t("quarter.declare")}</Button></div>
      </>}
      {error && <p role="alert" className="text-sm text-bad">{t(error === "KX007" || error === "KX010" ? "quarter.error.changed" : errorMessageKey(error))}</p>}
    </form>
  );
}
