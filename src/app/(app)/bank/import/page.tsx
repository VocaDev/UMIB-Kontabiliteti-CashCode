import { pageMetadata } from "@/components/business/i18n";
import { ClientBankPage } from "@/components/firm/bank";
import { BankImportScreen } from "@/components/io/import-screens";

export const generateMetadata = () => pageMetadata("io.title.bank_statement");

export default function ClientBankImportPage() {
  return <ClientBankPage titleKey="io.title.bank_statement" ownBusiness="/business-bank/import"><BankImportScreen backHref="/bank" /></ClientBankPage>;
}
