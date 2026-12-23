import { redirect } from "next/navigation";
import { pageMetadata,serverT } from "@/components/business/i18n";
import { PageHeader } from "@/components/business/parts";
import { SettingsForms } from "@/components/business/settings-forms";
import { readMode } from "@/components/shell/server";
import { getBusinessSession,resolveCompany } from "@/modules/tenancy/queries";
import type { CompanyFields } from "@/modules/tenancy/settings";

export const generateMetadata=()=>pageMetadata("nav.settings");
export default async function SettingsPage(){
  const [mode,session,ctx,{t}]=await Promise.all([readMode(),getBusinessSession(),resolveCompany(),serverT()]);
  if(!session)redirect("/kycu");
  if(mode==="owner"||mode==="admin"||(mode==="business"&&ctx.status==="ready"&&ctx.role!=="admin"))redirect(mode==="admin"?"/users":mode==="owner"?"/summary":"/business-summary");
  const profile=await session.db.from("profiles").select("full_name,locale").eq("id",session.user.id).single<{full_name:string;locale:"sq"|"en"}>();
  if(profile.error)throw profile.error;
  let company:CompanyFields|null=null, locked=false,companyId="";
  if(ctx.status==="ready"&&ctx.role==="admin"){
    companyId=ctx.company.id;
    const [c,e]=await Promise.all([ctx.db.from("companies").select("name,nui,vat_registered,business_kind,vat_number,address,legal_form,tax_regime").eq("id",companyId).single<CompanyFields>(),
      ctx.db.from("journal_entries").select("id").eq("company_id",companyId).limit(1)]);
    if(c.error||e.error)throw c.error??e.error;
    company=c.data;locked=!!e.data?.length;
  }
  return <><PageHeader title={t("nav.settings")} /><SettingsForms company={company} companyId={companyId} locked={locked} profile={profile.data}/></>;
}
