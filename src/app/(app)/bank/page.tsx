import { ForModes } from "@/components/books/shared-url";
import { pageMetadata } from "@/components/business/i18n";
import { BankScreen } from "@/components/firm/bank";

export const generateMetadata = () => pageMetadata("nav.bank");

export default function BankPage() {
  return (
    <ForModes modes={["firm"]} titleKey="nav.bank">
      {(companyId) => <BankScreen companyId={companyId} />}
    </ForModes>
  );
}
