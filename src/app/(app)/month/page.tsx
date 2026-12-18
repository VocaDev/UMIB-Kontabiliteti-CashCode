import { pageMetadata } from "@/components/business/i18n";
import { MonthScreen } from "@/components/business/month";

export const generateMetadata = () => pageMetadata("nav.month");

export default async function MonthPage({ searchParams }: PageProps<"/month">) {
  const { pdf } = await searchParams;
  return <MonthScreen pdf={typeof pdf === "string" ? pdf : undefined} />;
}
