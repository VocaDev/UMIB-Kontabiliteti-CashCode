import { pageMetadata } from "@/components/business/i18n";
import { ClientBankPage, ClientBankScreen } from "@/components/firm/bank";

export const generateMetadata = () => pageMetadata("nav.bank");

export default function BankPage() {
  return <ClientBankPage titleKey="nav.bank"><ClientBankScreen /></ClientBankPage>;
}
