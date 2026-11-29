import { pageMetadata } from "@/components/business/i18n";
import { ReportsScreen } from "@/components/business/reports";

export const generateMetadata = () => pageMetadata("nav.reports");

export default async function BusinessReportsPage({ searchParams }: PageProps<"/business-reports">) {
  const { pdf } = await searchParams;
  return <ReportsScreen pdf={typeof pdf === "string" ? pdf : undefined} />;
}
