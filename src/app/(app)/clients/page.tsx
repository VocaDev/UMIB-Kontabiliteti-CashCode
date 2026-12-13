import { ForModes } from "@/components/books/shared-url";
import { pageMetadata } from "@/components/business/i18n";
import { ClientsScreen } from "@/components/firm/clients";
import { RealClientsScreen, readRealClients } from "@/components/firm/real-clients-screen";

export const generateMetadata = () => pageMetadata("nav.clients");

export default async function ClientsPage() {
  // With real clients (#226) the list is theirs; the sample clients show only to a user with none.
  const real = await readRealClients();
  if (real) return <RealClientsScreen clients={real} />;
  return (
    <ForModes modes={["firm"]} titleKey="nav.clients">
      <ClientsScreen />
    </ForModes>
  );
}
