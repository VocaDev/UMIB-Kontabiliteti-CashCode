import { pageMetadata } from "@/components/business/i18n";
import { OwnerDocumentsScreen } from "@/components/ceo/documents";
import { PlaceholderPage } from "@/components/shell/placeholder-page";
import { readMode } from "@/components/shell/server";

export const generateMetadata = () => pageMetadata("nav.sendDocuments");

export default async function SendDocumentsPage() {
  return (await readMode()) === "owner" ? <OwnerDocumentsScreen /> : <PlaceholderPage titleKey="nav.sendDocuments" />;
}
