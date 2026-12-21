import { pageMetadata } from "@/components/business/i18n";
import { ClientBankPage, ClientReconciliationScreen } from "@/components/firm/bank";

export const generateMetadata = () => pageMetadata("nav.reconciliation");

export default function ReconciliationPage() {
  return <ClientBankPage titleKey="nav.reconciliation"><ClientReconciliationScreen /></ClientBankPage>;
}
