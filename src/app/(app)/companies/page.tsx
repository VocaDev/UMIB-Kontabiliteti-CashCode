import { CompaniesScreen } from "@/components/admin/companies";
import { pageMetadata } from "@/components/business/i18n";
import { parsePage, parseSearch } from "@/modules/admin";

export const generateMetadata = () => pageMetadata("nav.companies");

export default async function CompaniesPage({ searchParams }: PageProps<"/companies">) {
  const params = await searchParams;
  return <CompaniesScreen search={parseSearch(params.q)} page={parsePage(params.page)} />;
}
