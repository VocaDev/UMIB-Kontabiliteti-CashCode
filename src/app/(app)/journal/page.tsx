import { JournalScreen, DemoJournalScreen } from "@/components/books/journal";
import { BooksByMode } from "@/components/books/shared-url";
import { pageMetadata } from "@/components/business/i18n";

export const generateMetadata = () => pageMetadata("nav.journal");

export default function JournalPage() {
  return (
    <BooksByMode titleKey="nav.journal" demo={(companyId) => <DemoJournalScreen companyId={companyId} />}>
      <JournalScreen />
    </BooksByMode>
  );
}
