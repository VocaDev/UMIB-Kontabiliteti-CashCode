"use client";

// "Klient i ri", step 1 (#234): the company data, with "VAT-registered?". On success the new company is the
// open client and the page of the steps opens.
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type FormEvent } from "react";
import { useT } from "@/components/shell/i18n";
import type { MessageKey } from "@/components/shell/messages";
import { Button, SelectField, TextField } from "@/components/ui";
import { addClient, type AddClientResult } from "@/modules/tenancy/client-actions";
import { BUSINESS_KINDS } from "@/modules/tenancy";

export const CLIENT_SETUP_PATH = "/clients/setup";

export function NewClientForm() {
  const t = useT();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<AddClientResult>();
  const submitting = useRef(false);
  const fields = result?.ok === false && result.code === "invalid" ? result.fields : {};
  const text = (key?: MessageKey) => (key ? t(key) : undefined);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const input = new FormData(event.currentTarget);
    submitting.current = true;
    setResult(undefined);
    startTransition(async () => {
      try {
        const added = await addClient(input);
        setResult(added);
        if (added.ok) router.push(CLIENT_SETUP_PATH);
      } catch {
        setResult({ ok: false, code: "failed" });
      } finally {
        submitting.current = false;
      }
    });
  }

  const failed = result?.ok === false && result.code !== "invalid" ? result.code : null;
  return (
    <form onSubmit={submit} className="max-w-2xl">
      <fieldset disabled={pending} className="grid min-w-0 gap-3 sm:grid-cols-2">
        <TextField name="name" label={t("company.name")} error={text(fields.name)} required />
        <TextField name="nui" label={t("company.nui")} hint={t("company.nuiHint")} inputMode="numeric" maxLength={20}
          error={text(fields.nui)} required />
        <SelectField name="businessKind" label={t("company.kind")} defaultValue="" error={text(fields.businessKind)}
          options={[{ value: "", label: t("company.kindPick") },
            ...BUSINESS_KINDS.map((kind) => ({ value: kind, label: t(`company.kind.${kind}` as MessageKey) }))]} />
        <SelectField name="vatRegistered" label={t("company.vat")} defaultValue="" error={text(fields.vatRegistered)}
          options={[{ value: "", label: t("company.kindPick") }, { value: "yes", label: t("company.vat.yes") },
            { value: "no", label: t("company.vat.no") }]} />
        <div className="self-end sm:col-span-2">
          <Button type="submit" variant="primary">{t(pending ? "clientNew.saving" : "clientNew.save")}</Button>
        </div>
      </fieldset>
      {failed && <p role="alert" className="mt-2 text-sm text-bad">{t(failed === "signedOut" ? "data.signedOut" : "company.err.failed")}</p>}
    </form>
  );
}
