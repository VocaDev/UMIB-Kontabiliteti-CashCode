"use client";

// The one question of the stock count (#392): what is left, at the purchase price. The cost of what was sold shows while
// typing; the database computes it again when it is posted.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { useState, useTransition } from "react";
import { formatMoney, fromCents, toCents } from "../../lib/money";
import { errorMessageKey, type LedgerErrorCode } from "../../modules/ledger/errors";
import { postStockCount } from "../../modules/ledger/stock-actions";
import { useT } from "../shell/i18n";
import { Button } from "../ui/Button";
import { MoneyField } from "../ui/MoneyField";

/** The cost of what was sold, in cents. null: nothing typed yet. "more": more is left than the books have. */
export function soldFrom(book: string, left: string | null): bigint | "more" | null {
  if (left === null || left === "") return null;
  try {
    const sold = toCents(book) - toCents(left);
    return sold < BigInt(0) ? "more" : sold;
  } catch {
    return null;
  }
}

export function StockCountForm({ periodId, book, date }: { periodId: string; book: string; date: string }) {
  const t = useT();
  const [left, setLeft] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();
  const [error, setError] = useState<LedgerErrorCode | null>(null);
  const sold = soldFrom(book, left);
  const blocked = sold === null ? t("stock.blocked.empty") : sold === "more" ? t("stock.more", { book: formatMoney(book) }) : undefined;

  return (
    <form className="mt-3 flex max-w-md flex-col gap-3" noValidate onSubmit={(event) => {
      event.preventDefault();
      if (busy || blocked) return;
      startTransition(async () => {
        setError(null);
        const result = await postStockCount({ periodId, counted: left }).catch(() => ({ ok: false as const, code: "failed" as const }));
        if (!result.ok) setError(result.code);
      });
    }}>
      <MoneyField label={t("stock.question", { date })} hint={t("stock.hint")} value={left} onChange={setLeft} labels={{
        invalid: t("opening.money.invalid"),
        question: (value) => t("opening.money.question", { amount: value }),
        yes: t("opening.money.yes"),
        no: t("opening.money.no"),
      }} />
      {typeof sold === "bigint" && <p role="status" className="text-sm font-medium">{t("stock.preview", { sold: formatMoney(fromCents(sold)) })}</p>}
      <div><Button type="submit" variant="soft" disabled={busy} disabledReason={busy ? undefined : blocked}>{t("stock.submit")}</Button></div>
      {error && <p role="alert" className="text-sm text-bad">{t(error === "KX007" || error === "KX010" ? "stock.error.changed" : errorMessageKey(error))}</p>}
    </form>
  );
}
