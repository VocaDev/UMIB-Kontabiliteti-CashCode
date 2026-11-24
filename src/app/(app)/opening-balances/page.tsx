import { pageMetadata } from "@/components/business/i18n";
import { OpeningScreen } from "@/components/business/opening";

export const generateMetadata = () => pageMetadata("opening.title");

export default function OpeningBalancesPage() {
  return <OpeningScreen />;
}
