"use client";

// "Shto NUI" in step 1 of the VAT return (#236): saves the missing NUI to the supplier, so the check clears
// without leaving the page. Relative imports, so vitest can load this file (it has no "@/" alias).
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { saveSupplierNui } from "../../modules/partners/actions";
import { PARTNER_ERRORS } from "../../modules/partners/errors";
import { useT } from "../shell/i18n";
import type { MessageKey } from "../shell/messages";
import { Button, TextField } from "../ui";

export function SupplierNui({ entryId, partner }: { entryId: string; partner: string }) {
  const t = useT();
  const router = useRouter();
  const [error, setError] = useState<MessageKey | null>(null);
  const [pending, start] = useTransition();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nui = new FormData(event.currentTarget).get("nui");
    start(async () => {
      const result = await saveSupplierNui(entryId, nui).catch(() => ({ ok: false as const, code: "failed" as const }));
      setError(result.ok ? null : PARTNER_ERRORS[result.code]);
      if (result.ok) router.refresh();
    });
  }

  return (
    <form onSubmit={submit} noValidate className="mt-2 mb-2 flex flex-wrap items-start gap-2">
      <div className="w-full max-w-56">
        <TextField name="nui" inputMode="numeric" autoComplete="off" label={t("business.vat.nui.label", { partner })}
          error={error ? t(error) : undefined} onInput={() => setError(null)} />
      </div>
      <div className="mt-[26px]"><Button type="submit" disabled={pending}>{t(pending ? "partners.saving" : "business.vat.nui.add")}</Button></div>
    </form>
  );
}
