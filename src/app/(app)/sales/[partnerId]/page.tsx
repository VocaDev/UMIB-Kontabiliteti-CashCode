import type { Metadata } from "next";
import { serverT } from "@/components/business/i18n";
import { PartnerScreen } from "@/components/business/partner";
import { DEMO_COMPANY_ID, DEMO_PERIOD, getPartnerLedger } from "@/lib/demo";

export async function generateMetadata({ params }: PageProps<"/sales/[partnerId]">): Promise<Metadata> {
  const { partnerId } = await params;
  const { t } = await serverT();
  const ledger = await getPartnerLedger(DEMO_COMPANY_ID, decodeURIComponent(partnerId), DEMO_PERIOD);
  return { title: t("app.pageTitle", { page: ledger?.partner.name ?? t("nav.sales") }) };
}

export default async function PartnerPage({ params }: PageProps<"/sales/[partnerId]">) {
  const { partnerId } = await params;
  return <PartnerScreen partnerId={decodeURIComponent(partnerId)} />;
}
