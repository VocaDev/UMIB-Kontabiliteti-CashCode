"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useT } from "@/components/shell/i18n";
import { Button, MoneyField, toCents, type MoneyFieldLabels } from "@/components/ui";
import { capitalCents, OPENING_PURPOSES, openingErrorKey, type OpeningPurpose } from "@/modules/ledger/opening";
import { postOpeningBalances } from "@/modules/ledger/opening-actions";
import { Eur } from "./parts";

const LABEL = {
  bank: "opening.bank", cash: "opening.cash", receivables: "opening.receivables", payables: "opening.payables",
} as const;
const HINT = { bank: "opening.bank.hint", cash: "opening.cash.hint", receivables: "opening.optional", payables: "opening.optional" } as const;

type Values = Record<OpeningPurpose, string | null>;

/** The four amounts and the capital that balances them. Posts once; the page then shows the entry read-only. */
export function OpeningForm({ companyId, date }: { companyId: string; date: string }) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [values, setValues] = useState<Values>({ bank: null, cash: null, receivables: null, payables: null });
  const [error, setError] = useState<string | null>(null);

  const labels: MoneyFieldLabels = {
    invalid: t("opening.money.invalid"),
    question: (amount) => t("opening.money.question", { amount }),
    yes: t("opening.money.yes"),
    no: t("opening.money.no"),
  };
  const cents = Object.fromEntries(OPENING_PURPOSES.map((p) => [p, values[p] ? toCents(values[p]) : BigInt(0)])) as Record<OpeningPurpose, bigint>;
  const capital = capitalCents(cents);
  const empty = OPENING_PURPOSES.every((p) => cents[p] <= BigInt(0));

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    start(async () => {
      const result = await postOpeningBalances({ companyId, description: t("opening.entryDescription"), amounts: values });
      if (!result.ok) return setError(t(openingErrorKey(result.code)));
      router.refresh();
    });
  }

  return (
    <form onSubmit={submit} className="flex max-w-xl flex-col gap-4" noValidate>
      <p className="text-sm text-ink-2">{t("opening.date", { date })}</p>
      {OPENING_PURPOSES.map((purpose) => (
        <MoneyField key={purpose} label={t(LABEL[purpose])} hint={t(HINT[purpose])} labels={labels}
          value={values[purpose]} onChange={(value) => setValues((old) => ({ ...old, [purpose]: value }))} />
      ))}
      <div className="rounded-(--r-lg) border border-rule-2 p-4">
        <div className="text-[13px] text-ink-2">{t(capital < BigInt(0) ? "opening.capital.negative" : "opening.capital")}</div>
        <Eur value={capital < BigInt(0) ? -capital : capital} className="mt-1 block text-xl font-medium" />
        <div className="mt-1 text-xs text-ink-2">{t("opening.capital.hint")}</div>
      </div>
      {error && <p role="alert" className="text-sm text-bad">{error}</p>}
      <div>
        <Button type="submit" variant="primary" disabled={pending || empty}>
          {t(pending ? "opening.submitting" : "opening.submit")}
        </Button>
      </div>
    </form>
  );
}
