import { openRealClient } from "@/components/books/shared-url";
import { pageMetadata } from "@/components/business/i18n";
import { YearEndScreen } from "@/components/business/year-end";
import { RealBooksNote } from "@/components/firm/real-books-note";
import { readMode } from "@/components/shell/server";

export const generateMetadata = () => pageMetadata("nav.yearEnd");

export default async function YearEndPage() {
  const firm = (await readMode()) === "firm";
  const client = firm ? await openRealClient() : null;
  return <>{client && <RealBooksNote company={client} />}<YearEndScreen firm={firm} /></>;
}
