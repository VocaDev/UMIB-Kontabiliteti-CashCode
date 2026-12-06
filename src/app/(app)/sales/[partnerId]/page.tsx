import { pageMetadata } from "@/components/business/i18n";
import { PartnerScreen } from "@/components/business/partner";

export const generateMetadata = () => pageMetadata("nav.sales");

export default async function PartnerPage({ params, searchParams }: PageProps<"/sales/[partnerId]">) {
  const { pdf } = await searchParams;
  return <PartnerScreen partnerId={(await params).partnerId} pdf={typeof pdf === "string" ? pdf : undefined} />;
}
