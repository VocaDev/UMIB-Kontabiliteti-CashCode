"use client";

// The two answers to "A e mbani tatimin në qira?" (#392). The database computes the amount and posts it.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { useState, useTransition } from "react";
import { errorMessageKey, type LedgerErrorCode } from "../../modules/ledger/errors";
import { answerRentTax } from "../../modules/ledger/rent-actions";
import type { RentDecision } from "../../modules/ledger/rent-schema";
import { useT } from "../shell/i18n";
import { Button } from "../ui";

export function RentTaxAnswer({ entryId, tax, exempt }: { entryId: string; tax: string; exempt: boolean }) {
  const t = useT();
  const [busy, startTransition] = useTransition();
  const [error, setError] = useState<LedgerErrorCode | null>(null);
  const answer = (decision: RentDecision) => startTransition(async () => {
    setError(null);
    const result = await answerRentTax({ entryId, decision }).catch(() => ({ ok: false as const, code: "failed" as const }));
    if (!result.ok) setError(result.code);
  });
  return (
    <div className="mt-2">
      <div className="flex flex-wrap gap-2">
        <Button variant="soft" disabled={busy} onClick={() => answer("withheld")}>{t("rentTax.withhold", { tax })}</Button>
        {!exempt && <Button variant="ghost" disabled={busy} onClick={() => answer("exempt")}>{t("rentTax.answer.exempt")}</Button>}
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-bad">{t(error === "KX010" ? "rentTax.error.KX010" : errorMessageKey(error))}</p>}
    </div>
  );
}
