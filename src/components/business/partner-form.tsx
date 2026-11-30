"use client";

import { useRef, useState, useTransition, type FormEvent } from "react";
import { useT } from "@/components/shell/i18n";
import { Button, SelectField, TextField } from "@/components/ui";
import { savePartner, type SavePartnerResult } from "@/modules/partners/actions";
import { PARTNER_KINDS, PARTNER_NAME_LIMIT, partnerKindKey, type PartnerFields } from "@/modules/partners/schema";

const ERROR = {
  name: "partners.error.name",
  nameTooLong: "partners.error.nameTooLong",
  nui: "company.err.badNui",
  kind: "partners.error.kind",
  signedOut: "data.signedOut",
  unauthorized: "ledger.error.KX006",
  duplicateNui: "partners.error.duplicateNui",
  notFound: "partners.error.notFound",
  failed: "partners.error.failed",
} as const;

export function PartnerForm({ companyId, partner }: { companyId: string; partner?: PartnerFields & { id: string } }) {
  const t = useT();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<SavePartnerResult>();
  const submitting = useRef(false);
  const error = result?.ok === false ? result.code : null;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const element = event.currentTarget;
    const input = new FormData(element);
    submitting.current = true;
    setResult(undefined);
    startTransition(async () => {
      try {
        const saved = await savePartner(companyId, partner?.id ?? null, input);
        setResult(saved);
        if (saved.ok && !partner) element.reset();
      } catch {
        setResult({ ok: false, code: "failed" });
      } finally {
        submitting.current = false;
      }
    });
  }

  return (
    <form onSubmit={submit} className="max-w-2xl">
      <fieldset disabled={pending} className="grid min-w-0 gap-3 sm:grid-cols-2">
        <TextField name="name" label={t("partners.name")} defaultValue={partner?.name}
          error={error === "name" || error === "nameTooLong" ? t(ERROR[error]) : undefined} maxLength={PARTNER_NAME_LIMIT} required />
        <TextField name="nui" label={t("partners.nui")} defaultValue={partner?.nui ?? ""}
          hint={t("company.nuiHint")} inputMode="numeric"
          error={error === "nui" || error === "duplicateNui" ? t(ERROR[error]) : undefined} />
        <SelectField name="kind" label={t("partners.kind")} defaultValue={partner?.kind ?? "customer"}
          options={PARTNER_KINDS.map((kind) => ({ value: kind, label: t(partnerKindKey(kind)) }))}
          error={error === "kind" ? t(ERROR.kind) : undefined} />
        <div className="self-end">
          <Button type="submit" variant="primary">{t(pending ? "partners.saving" : "partners.save")}</Button>
        </div>
      </fieldset>
      {result?.ok && <p role="status" className="mt-3 text-sm text-ink">{t("partners.saved")}</p>}
      {error && <p role="alert" className="mt-3 text-sm text-bad">{t(ERROR[error])}</p>}
    </form>
  );
}
