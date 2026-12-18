import { AiUsageScreen } from "@/components/admin/ai-usage";
import { pageMetadata } from "@/components/business/i18n";
import { parseMonth, parsePage } from "@/modules/admin";

export const generateMetadata = () => pageMetadata("nav.aiUsage");

export default async function AiUsagePage({ searchParams }: PageProps<"/ai-usage">) {
  const params = await searchParams;
  return <AiUsageScreen month={parseMonth(params.month)} page={parsePage(params.page)} />;
}
