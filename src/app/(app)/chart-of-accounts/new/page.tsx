import { NewAccountScreen } from "@/components/books/new-account";
import { NoRealBooks } from "@/components/books/no-real-books";
import { BooksByMode } from "@/components/books/shared-url";
import { pageMetadata } from "@/components/business/i18n";

export const generateMetadata = () => pageMetadata("books.coa.new");

// The own business, or the open real client in freelance mode. The sample chart is not in the database.
export default function NewAccountPage() {
  return (
    <BooksByMode titleKey="books.coa.new" demo={() => <NoRealBooks titleKey="books.coa.new" />}>
      <NewAccountScreen />
    </BooksByMode>
  );
}
