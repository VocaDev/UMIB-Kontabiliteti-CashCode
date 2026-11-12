import { JournalScreen } from "@/components/books/journal";
import { ForModes } from "@/components/books/shared-url";
import { pageMetadata } from "@/components/business/i18n";

export const generateMetadata = () => pageMetadata("nav.journal");

export default function JournalPage() {
  return (
    <ForModes modes={["business"]} titleKey="nav.journal">
      <JournalScreen />
    </ForModes>
  );
}
