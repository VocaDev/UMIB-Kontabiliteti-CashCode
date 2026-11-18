import { ForModes } from "@/components/books/shared-url";
import { NewEntryScreen } from "@/components/books/new-entry";
import { pageMetadata } from "@/components/business/i18n";

export const generateMetadata = () => pageMetadata("books.journal.new");

// Only the accountant's open client with real books can post: the demo data is not in the database.
export default function NewEntryPage() {
  return (
    <ForModes modes={["firm"]} titleKey="books.journal.new" realBooks>
      {(_companyId, real) => <NewEntryScreen real={real} />}
    </ForModes>
  );
}
