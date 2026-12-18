import { ClientByMode } from "@/components/books/shared-url";
import { pageMetadata } from "@/components/business/i18n";
import { ClientVatScreen } from "@/components/firm/client-month";
import { VatScreen } from "@/components/firm/vat";

export const generateMetadata = () => pageMetadata("nav.vat");

export default function VatPage() {
  return (
    <ClientByMode titleKey="nav.vat" demo={(companyId) => <VatScreen companyId={companyId} />}>
      <ClientVatScreen />
    </ClientByMode>
  );
}
