import { NewEntryScreen } from "@/components/books/new-entry";
import { BooksByMode } from "@/components/books/shared-url";
import { NoRealBooks } from "@/components/books/no-real-books";
import { pageMetadata } from "@/components/business/i18n";

export const generateMetadata = () => pageMetadata("books.journal.new");

// The own business, or the open real client in freelance mode. The demo data is not in the database, so it can't be posted to.
export default function NewEntryPage() {
  return (
    <BooksByMode titleKey="books.journal.new" demo={() => <NoRealBooks titleKey="books.journal.new" />}>
      <NewEntryScreen />
    </BooksByMode>
  );
}
