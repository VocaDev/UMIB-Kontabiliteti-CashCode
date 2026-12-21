import { redirect } from "next/navigation";
import { pageMetadata, serverT } from "@/components/business/i18n";
import { NoClients } from "@/components/firm/no-clients";
import { RealClientsScreen, readRealClients } from "@/components/firm/real-clients-screen";
import { HOME } from "@/components/shell/nav-config";
import { readMode } from "@/components/shell/server";

export const generateMetadata = () => pageMetadata("nav.clients");

export default async function ClientsPage() {
  const mode = await readMode();
  if (mode !== "firm") redirect(`/${HOME[mode]}`);
  const clients = await readRealClients();
  return clients ? <RealClientsScreen clients={clients} /> : <NoClients title={(await serverT()).t("nav.clients")} />;
}
