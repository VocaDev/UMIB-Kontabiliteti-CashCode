import { BankImportScreen } from "@/components/io/import-screens";
import { pageMetadata } from "@/components/business/i18n";

export const generateMetadata = () => pageMetadata("io.title.bank_statement");

export default function BankImportPage() {
  return <BankImportScreen />;
}
