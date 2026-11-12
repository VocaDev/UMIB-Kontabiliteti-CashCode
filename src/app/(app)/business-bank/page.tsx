import { BankScreen } from "@/components/business/bank";
import { pageMetadata } from "@/components/business/i18n";

export const generateMetadata = () => pageMetadata("nav.businessBank");

export default function BusinessBankPage() {
  return <BankScreen />;
}
