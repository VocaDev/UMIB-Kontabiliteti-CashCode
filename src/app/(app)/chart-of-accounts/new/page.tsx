import { NewAccountScreen } from "@/components/books/new-account";
import { BooksByMode } from "@/components/books/shared-url";
import { pageMetadata } from "@/components/business/i18n";

export const generateMetadata = () => pageMetadata("books.coa.new");

// The own business, or the open client in freelance mode.
export default function NewAccountPage() {
  return <BooksByMode titleKey="books.coa.new"><NewAccountScreen /></BooksByMode>;
}
