import { pageMetadata } from "@/components/business/i18n";
import { VatCasesScreen } from "@/components/business/vat-cases";

// Takes over the placeholder at /vat-special-cases (#217).
export const generateMetadata = () => pageMetadata("nav.vatSpecialCases");

export default function VatSpecialCasesPage() {
  return <VatCasesScreen />;
}
