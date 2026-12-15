import { ForModes } from "@/components/books/shared-url";
import { pageMetadata } from "@/components/business/i18n";
import { ClientSetup } from "@/components/firm/client-setup";

export const generateMetadata = () => pageMetadata("clientSetup.meta");

export default function ClientSetupPage() {
  return <ForModes modes={["firm"]} titleKey="clientSetup.meta"><ClientSetup /></ForModes>;
}
