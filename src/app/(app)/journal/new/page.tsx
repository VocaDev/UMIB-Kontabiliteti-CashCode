import { NewEntryScreen } from "@/components/books/new-entry";
import { BooksByMode } from "@/components/books/shared-url";
import { pageMetadata } from "@/components/business/i18n";

export const generateMetadata = () => pageMetadata("books.journal.new");

// The own business, or the open client in freelance mode.
export default function NewEntryPage() {
  return <BooksByMode titleKey="books.journal.new"><NewEntryScreen /></BooksByMode>;
}
