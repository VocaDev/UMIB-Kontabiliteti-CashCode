import { ForModes, openRealClient } from "@/components/books/shared-url";
import { ReportsScreen as RealReportsScreen } from "@/components/business/reports";
import { RealBooksNote } from "@/components/firm/demo-note";
import { pageMetadata } from "@/components/business/i18n";
import { OwnerReportsScreen } from "@/components/ceo/reports";
import { ReportsScreen } from "@/components/firm/reports";
import { readMode } from "@/components/shell/server";

export const generateMetadata = () => pageMetadata("nav.reports");

export default async function ReportsPage({ searchParams }: PageProps<"/reports">) {
  if ((await readMode()) === "owner") {
    const { tab, account, pdf } = await searchParams;
    return <OwnerReportsScreen tab={typeof tab === "string" ? tab : undefined}
      accountCode={typeof account === "string" ? account : undefined} pdf={typeof pdf === "string" ? pdf : undefined} />;
  }
  // A real client (#226) gets the same reports as the own-business view; the demo shows only to a user with none.
  const client = (await readMode()) === "firm" ? await openRealClient() : null;
  if (client) {
    const { pdf } = await searchParams;
    return <><RealBooksNote company={client} /><RealReportsScreen official="/reports/official" pdf={typeof pdf === "string" ? pdf : undefined} /></>;
  }
  return (
    <ForModes modes={["firm"]} titleKey="nav.reports">
      {(companyId) => <ReportsScreen companyId={companyId} />}
    </ForModes>
  );
}
