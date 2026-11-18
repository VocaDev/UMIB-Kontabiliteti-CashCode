import { ForModes } from "@/components/books/shared-url";
import { pageMetadata } from "@/components/business/i18n";
import { ClientsScreen } from "@/components/firm/clients";

export const generateMetadata = () => pageMetadata("nav.clients");

export default function ClientsPage() {
  return (
    <ForModes modes={["firm"]} titleKey="nav.clients">
      <ClientsScreen />
    </ForModes>
  );
}
