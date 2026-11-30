import { DocumentsScreen } from "@/components/business/documents";
import { pageMetadata } from "@/components/business/i18n";

export const generateMetadata = () => pageMetadata("nav.businessDocuments");

export default function BusinessDocumentsPage() {
  return <DocumentsScreen />;
}
