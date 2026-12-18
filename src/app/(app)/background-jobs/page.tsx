import { JobsScreen } from "@/components/admin/jobs";
import { pageMetadata } from "@/components/business/i18n";
import { parsePage, parseStatus, parseType } from "@/modules/admin";

export const generateMetadata = () => pageMetadata("nav.backgroundJobs");

export default async function BackgroundJobsPage({ searchParams }: PageProps<"/background-jobs">) {
  const params = await searchParams;
  return <JobsScreen status={parseStatus(params.status)} type={parseType(params.type)} page={parsePage(params.page)} />;
}
