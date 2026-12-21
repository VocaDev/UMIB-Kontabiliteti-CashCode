import { pageMetadata } from "@/components/business/i18n";
import { OwnerSummaryScreen } from "@/components/ceo/summary";
import { PlaceholderPage } from "@/components/shell/placeholder-page";
import { readMode } from "@/components/shell/server";

export const generateMetadata = () => pageMetadata("nav.summary");

export default async function SummaryPage() {
  if ((await readMode()) !== "owner") return <PlaceholderPage titleKey="nav.summary" />;
  return <OwnerSummaryScreen />;
}
