"use client";

// "+ Furnitor i ri" under the supplier list of the plain form (#157, B15): a name and an optional NUI.
// The new supplier is picked at once, so an unpaid bill can be saved for a supplier the company didn't have.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { useState, useTransition } from "react";
import type { NewSupplierCode, NewSupplierResult } from "../../modules/ledger/supplier-actions";
import { useI18n } from "../shell/i18n";
import { Button, TextField } from "../ui";

export type AddSupplier = (input: { companyId: string; name: string; nui: string }) => Promise<NewSupplierResult>;

export function NewSupplier({ companyId, addSupplier, onAdded, kind = "supplier" }: {
  companyId: string; addSupplier: AddSupplier; onAdded: (partner: { id: string; name: string }) => void;
  /** "customer": the same fields as "+ Klient i ri" on "Lësho faturë" (B11). */
  kind?: "supplier" | "customer";
}) {
  const { t: translate } = useI18n();
  // The customer's texts sit next to the supplier's: ledger.customer.* instead of ledger.supplier.*.
  const t = (key: `ledger.supplier.${string}`) => translate((kind === "customer" ? key.replace("ledger.supplier.", "ledger.customer.") : key) as never);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [nui, setNui] = useState("");
  const [error, setError] = useState<NewSupplierCode | null>(null);
  const [busy, start] = useTransition();

  if (!open) {
    return <Button variant="ghost" onClick={() => setOpen(true)}>{t("ledger.supplier.add")}</Button>;
  }

  function save() {
    start(async () => {
      setError(null);
      const result = await addSupplier({ companyId, name, nui }).catch(() => ({ ok: false as const, code: "failed" as const }));
      if (!result.ok) return setError(result.code);
      onAdded(result.partner);
      setOpen(false);
      setName("");
      setNui("");
    });
  }

  // Not a <form>: it sits inside the plain form, and a nested form isn't valid HTML.
  return (
    <div className="flex flex-col gap-3 rounded-(--r) border border-rule p-3">
      <TextField label={t("ledger.supplier.name")} value={name} maxLength={500} onChange={(e) => setName(e.target.value)}
        error={error === "name" ? t("ledger.supplier.error.name") : undefined} />
      <TextField label={t("ledger.supplier.nui")} hint={t("ledger.supplier.nuiHint")} value={nui} inputMode="numeric" maxLength={11}
        onChange={(e) => setNui(e.target.value)}
        error={error === "nui" || error === "duplicateNui" ? t(`ledger.supplier.error.${error}`) : undefined} />
      {error && error !== "name" && error !== "nui" && error !== "duplicateNui" && (
        <p role="alert" className="text-sm text-bad">{t(`ledger.supplier.error.${error}`)}</p>
      )}
      <div className="flex gap-2">
        <Button variant="primary" disabled={busy || !name.trim()} onClick={save}>
          {t(busy ? "ledger.supplier.saving" : "ledger.supplier.save")}
        </Button>
        <Button variant="ghost" disabled={busy} onClick={() => { setOpen(false); setError(null); }}>{t("ledger.supplier.cancel")}</Button>
      </div>
    </div>
  );
}
