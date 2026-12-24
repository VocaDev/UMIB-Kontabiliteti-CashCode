"use client";

import { useT } from "@/components/shell/i18n";
import type { MessageKey } from "@/components/shell/messages";
import { BUSINESS_KINDS, parseCompany, startMonths } from "@/modules/tenancy";
import { createCompany } from "@/modules/tenancy/actions";
import { AuthField, AuthHeading, FormAlert, SubmitButton, useAuthForm } from "../auth-ui";

const CONTROL = "h-11 w-full rounded-(--r) border bg-field px-3.5 text-base text-ink";

function ErrorText({ id, error }: { id: string; error?: MessageKey }) {
  const t = useT();
  return error ? <p id={id} className="text-[13px] text-bad">{t(error)}</p> : null;
}

export function CompanyForm({ today }: { today: string }) {
  const t = useT();
  const { state, form, pending, fields, clear } = useAuthForm(createCompany, parseCompany);
  const vat = state.values?.vatRegistered;

  return (
    <>
      <AuthHeading title={t("company.new.title")} lede={t("company.new.lede")} />
      <form {...form} className="flex flex-col gap-5">
        <AuthField
          label={t("company.name")}
          name="name"
          autoComplete="organization"
          defaultValue={state.values?.name}
          error={fields.name}
          onEdit={() => clear("name")}
          required
          autoFocus
        />
        <AuthField
          label={t("company.nui")}
          name="nui"
          inputMode="numeric"
          autoComplete="off"
          maxLength={20}
          hint={t("company.nuiHint")}
          defaultValue={state.values?.nui}
          error={fields.nui}
          onEdit={() => clear("nui")}
          required
        />

        <div className="flex flex-col gap-1.5">
          <label htmlFor="company-kind" className="text-[13px] font-medium text-ink-2">
            {t("company.kind")}
          </label>
          <select
            id="company-kind"
            name="businessKind"
            defaultValue={state.values?.businessKind ?? ""}
            aria-invalid={fields.businessKind ? true : undefined}
            aria-describedby={fields.businessKind ? "company-kind-err" : undefined}
            className={`${CONTROL} ${fields.businessKind ? "border-bad" : "border-input"}`}
            onChange={() => clear("businessKind")}
            required
          >
            <option value="">{t("company.kindPick")}</option>
            {BUSINESS_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {t(`company.kind.${kind}`)}
              </option>
            ))}
          </select>
          <ErrorText id="company-kind-err" error={fields.businessKind} />
        </div>

        <fieldset aria-describedby={fields.vatRegistered ? "company-vat-err" : undefined}>
          <legend className="mb-1.5 text-[13px] font-medium text-ink-2">{t("company.vat")}</legend>
          <div className="grid grid-cols-2 gap-2">
            {(["yes", "no"] as const).map((value) => (
              <label
                key={value}
                className={`flex min-h-11 cursor-pointer items-center gap-2.5 rounded-(--r) border bg-field px-3.5 text-[15px] text-ink hover:bg-hover has-checked:border-primary has-checked:shadow-[inset_0_0_0_1px_var(--primary)] has-focus-visible:outline-2 has-focus-visible:outline-(--focus) ${
                  fields.vatRegistered ? "border-bad" : "border-input"
                }`}
              >
                <input
                  type="radio"
                  name="vatRegistered"
                  value={value}
                  defaultChecked={vat === value}
                  onChange={() => clear("vatRegistered")}
                  className="h-4 w-4 accent-(--primary)"
                />
                {t(`company.vat.${value}`)}
              </label>
            ))}
          </div>
          <ErrorText id="company-vat-err" error={fields.vatRegistered} />
        </fieldset>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="company-start" className="text-[13px] font-medium text-ink-2">{t("company.start")}</label>
          <select id="company-start" name="startMonth" defaultValue={state.values?.startMonth || startMonths(today)[0]}
            aria-describedby="company-start-hint" className={`${CONTROL} border-input`}>
            {startMonths(today).map((month) => (
              <option key={month} value={month}>{t(`month.${Number(month.slice(5))}` as MessageKey)} {month.slice(0, 4)}</option>
            ))}
          </select>
          <p id="company-start-hint" className="text-[13px] text-ink-3">{t("company.startHint")}</p>
        </div>

        <FormAlert error={state.error} />
        <SubmitButton pending={pending} label={t("company.new.submit")} pendingLabel={t("company.new.submitting")} />
      </form>
    </>
  );
}
