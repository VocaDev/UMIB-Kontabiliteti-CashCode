"use client";
import { useState,useTransition,type FormEvent,type ReactNode } from "react";
import { useI18n } from "../shell/i18n";
import { Button } from "../ui";
import { CONTROL } from "../ui/Field";
import { BUSINESS_KINDS } from "../../modules/tenancy/schema";
import { changeSettingsPassword,saveCompanySettings,saveProfileSettings,type SettingsResult } from "../../modules/tenancy/settings-actions";
import { ADDRESS_LIMIT,LEGAL_FORMS,TAX_REGIMES,type CompanyFields } from "../../modules/tenancy/settings";
const field=`${CONTROL} mt-1 block border-input text-sm font-normal [&[readonly]]:bg-head`;
/** The page has one filled button: the company's, or the profile's where there is no company. */
function Form({ action,children,password,main }: {action:(form:FormData)=>Promise<SettingsResult>;children:ReactNode;password?:boolean;main?:boolean}) {
  const {t}=useI18n();const [status,setStatus]=useState<SettingsResult|null>(null);const [busy,start]=useTransition();
  function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();const el=e.currentTarget,form=new FormData(el);
    start(async()=>{const result=await action(form);setStatus(result);if(result==="saved"&&password)el.reset();});}
  return <form className="grid max-w-md gap-3 [&>label]:text-[13px] [&>label]:font-medium [&>label]:text-ink-2" onSubmit={submit}>
    {children}<Button type="submit" className="justify-self-start" disabled={busy} variant={main?"primary":"soft"}>{t("settings.save")}</Button>
    {status&&<p role={status==="saved"?"status":"alert"}>{t(`settings.${status}`)}</p>}
  </form>;
}
export function SettingsForms({company,companyId,locked,profile}:{company:CompanyFields|null;companyId:string;locked:boolean;profile:{full_name:string;locale:"sq"|"en"}}){
  const {t,setLang}=useI18n();
  return <div className="space-y-(--gap-section)">
    {company&&<section><h2 className="mb-(--gap-head) text-[15px] font-semibold">{t("settings.company")}</h2>
      <Form main action={form=>saveCompanySettings(companyId,form)}>
        <label>{t("settings.companyName")}<input name="name" required maxLength={200} defaultValue={company.name} className={field}/></label>
        <label>NUI<input className={field} name="nui" defaultValue={company.nui??""} readOnly={locked}/></label>
        <label>{t("settings.kind")}<select className={field} name="kind" defaultValue={company.business_kind??""}>
          <option value="" disabled>–</option>{BUSINESS_KINDS.map(k=><option key={k} value={k}>{t(`company.kind.${k}`)}</option>)}
        </select></label>
        <label>{t("settings.vat")}<select className={field} name="vat" defaultValue={company.vat_registered?"yes":"no"} disabled={locked}><option value="yes">{t("settings.yes")}</option><option value="no">{t("settings.no")}</option></select></label>
        <label>{t("settings.vatNumber")}<input className={field} name="vatNumber" inputMode="numeric" defaultValue={company.vat_number??""}/></label>
        <label>{t("settings.address")}<input className={field} name="address" maxLength={ADDRESS_LIMIT} autoComplete="off" defaultValue={company.address??""}/></label>
        <p className="text-sm text-ink-2">{t("settings.onInvoice")}</p>
        <label>{t("settings.legalForm")}<select className={field} name="legalForm" defaultValue={company.legal_form??"company"}>
          {LEGAL_FORMS.map(value=><option key={value} value={value}>{t(`settings.legalForm.${value}`)}</option>)}
        </select></label>
        <label>{t("settings.taxRegime")}<select className={field} name="taxRegime" defaultValue={company.tax_regime??"real"}>
          {TAX_REGIMES.map(value=><option key={value} value={value}>{t(`settings.taxRegime.${value}`)}</option>)}
        </select></label>
        <p className="text-sm text-ink-2">{t("settings.taxRegimeHelp")}</p>
        {locked&&<p className="text-sm text-ink-2">{t("settings.locked")}</p>}
      </Form></section>}
    <section><h2 className="mb-(--gap-head) text-[15px] font-semibold">{t("settings.profile")}</h2>
      <Form main={!company} action={async form=>{const outcome=await saveProfileSettings(form);const locale=form.get("locale");if(outcome==="saved"&&(locale==="sq"||locale==="en"))setLang(locale);return outcome;}}>
        <label>{t("settings.name")}<input className={field} name="name" required maxLength={200} defaultValue={profile.full_name}/></label>
        <label>{t("settings.language")}<select className={field} name="locale" defaultValue={profile.locale}><option value="sq">Shqip</option><option value="en">English</option></select></label>
      </Form></section>
    <section><h2 className="mb-(--gap-head) text-[15px] font-semibold">{t("settings.password")}</h2>
      <Form action={changeSettingsPassword} password>
        <label>{t("settings.current")}<input className={field} name="current" type="password" autoComplete="current-password" required/></label>
        <label>{t("settings.newPassword")}<input className={field} name="password" type="password" autoComplete="new-password" minLength={8} required/></label>
        <label>{t("settings.repeat")}<input className={field} name="repeat" type="password" autoComplete="new-password" required/></label>
      </Form></section>
  </div>;
}
