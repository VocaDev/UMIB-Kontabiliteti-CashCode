import { openRealClient } from "@/components/books/shared-url";
import { pageMetadata } from "@/components/business/i18n";
import { OfficialStatementsScreen } from "@/components/business/official-statements";
import { RealBooksNote } from "@/components/firm/real-books-note";
import { readMode } from "@/components/shell/server";

export const generateMetadata = () => pageMetadata("business.reports.official");

// The CEO's company, or the accountant's open client: the same statements, read only.
export default async function StatementsPage({ searchParams }: PageProps<"/reports/official">) {
  const { tab, pdf } = await searchParams;
  const client = (await readMode()) === "firm" ? await openRealClient() : null;
  return <>
    {client && <RealBooksNote company={client} />}
    <OfficialStatementsScreen reports="/reports" tab={typeof tab === "string" ? tab : undefined} pdf={typeof pdf === "string" ? pdf : undefined} />
  </>;
}
