import { pageMetadata } from "@/components/business/i18n";
import { OwnerSummaryScreen } from "@/components/ceo/summary";
import { PlaceholderPage } from "@/components/shell/placeholder-page";
import { readMode } from "@/components/shell/server";

export const generateMetadata = () => pageMetadata("nav.summary");

export default async function SummaryPage() {
  return (await readMode()) === "owner" ? <OwnerSummaryScreen /> : <PlaceholderPage titleKey="nav.summary" />;
}
