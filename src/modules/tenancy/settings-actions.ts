"use server";

import { revalidatePath } from "next/cache";
import { getBusinessSession, resolveCompany } from "./queries";
import { settingsChanges, type CompanyFields } from "./settings";
import { PASSWORD_MIN } from "./schema";
import { readMode } from "../../components/shell/server";

export type SettingsResult = "saved" | "invalid" | "locked" | "forbidden" | "failed";
export async function saveCompanySettings(companyId: string, form: FormData): Promise<SettingsResult> {
  try {
    const context = await resolveCompany();
    if (context.status!=="ready" || context.role!=="admin" || context.company.id!==companyId) return "forbidden";
    const [company, entries] = await Promise.all([
      context.db.from("companies").select("name,nui,vat_registered,business_kind,vat_number,address,legal_form,tax_regime").eq("id",companyId).single<CompanyFields>(),
      context.db.from("journal_entries").select("id").eq("company_id",companyId).limit(1),
    ]);
    if (company.error||entries.error||!company.data) return "failed";
    const parsed=settingsChanges(form,company.data,!!entries.data?.length);
    if(!parsed.ok)return parsed.code;
    const { data,error }=await context.db.from("companies").update(parsed.data).eq("id",companyId).select("id").maybeSingle();
    if(error||!data)return "failed";
    revalidatePath("/", "layout"); return "saved";
  } catch { return "failed"; }
}
export async function saveProfileSettings(form: FormData): Promise<SettingsResult> {
  try {
    const session=await getBusinessSession();
    const mode=await readMode();
    if(!session||!["business","firm"].includes(mode))return "forbidden";
    const full_name=String(form.get("name")??"").trim(),locale=form.get("locale");
    if(!full_name||full_name.length>200||(locale!=="sq"&&locale!=="en"))return "invalid";
    const {data,error}=await session.db.from("profiles").update({full_name,locale}).eq("id",session.user.id).select("id").maybeSingle();
    if(error||!data)return "failed";
    revalidatePath("/", "layout");return "saved";
  } catch { return "failed"; }
}
export async function changeSettingsPassword(form: FormData): Promise<SettingsResult> {
  try {
    const session=await getBusinessSession();
    const mode=await readMode();
    if(!session?.user.email||!["business","firm"].includes(mode))return "forbidden";
    const current=String(form.get("current")??""),password=String(form.get("password")??""),repeat=String(form.get("repeat")??"");
    if(!current||current.length>254||password.length<PASSWORD_MIN||new TextEncoder().encode(password).length>72||password!==repeat)return "invalid";
    const {error:authError}=await session.db.auth.signInWithPassword({email:session.user.email,password:current});
    if(authError)return "invalid";
    const {error}=await session.db.auth.updateUser({password});
    return error?"failed":"saved";
  } catch { return "failed"; }
}
