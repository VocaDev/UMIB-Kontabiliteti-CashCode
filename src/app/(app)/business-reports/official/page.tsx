import { pageMetadata } from "@/components/business/i18n";
import { OfficialStatementsScreen } from "@/components/business/official-statements";

export const generateMetadata = () => pageMetadata("business.reports.official");

export default async function BusinessStatementsPage({ searchParams }: PageProps<"/business-reports/official">) {
  const { tab, pdf } = await searchParams;
  return <OfficialStatementsScreen reports="/business-reports" tab={typeof tab === "string" ? tab : undefined}
    pdf={typeof pdf === "string" ? pdf : undefined} />;
}
